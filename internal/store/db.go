package store

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"strings"
	"time"

	// Pure-Go SQLite driver (D2 — do NOT use mattn/go-sqlite3, which
	// requires cgo). Registers itself under the "sqlite" driver name.
	_ "modernc.org/sqlite"
)

// ErrNotFound is returned by DAO Get/Update calls when the requested row
// does not exist.
var ErrNotFound = errors.New("store: not found")

//go:embed migrations/*.sql
var migrationsFS embed.FS

// migrationsDir is the embedded directory migrations are read from.
const migrationsDir = "migrations"

// Open opens (creating if necessary) the SQLite database at dbPath and
// applies any pending migrations. dbPath may also be ":memory:" or a
// "file::memory:?cache=shared" DSN for tests.
//
// Callers are responsible for calling db.Close() when done (internal/app's
// shutdown hook, or a test's t.Cleanup).
func Open(dbPath string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("opening sqlite db %q: %w", dbPath, err)
	}

	// The pure-Go modernc.org/sqlite driver does not support concurrent
	// writers on a single file; a single pooled connection avoids
	// "database is locked" errors under CMC's low-QPS desktop workload
	// without needing an external connection-pool/locking strategy.
	db.SetMaxOpenConns(1)

	if _, err := db.Exec("PRAGMA foreign_keys = ON"); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("enabling foreign_keys on %q: %w", dbPath, err)
	}

	// WAL isn't supported on in-memory databases; ignore that specific
	// failure mode rather than making tests fail on it, but surface any
	// other error.
	if _, err := db.Exec("PRAGMA journal_mode = WAL"); err != nil && !strings.Contains(dbPath, ":memory:") {
		_ = db.Close()
		return nil, fmt.Errorf("setting journal_mode=WAL on %q: %w", dbPath, err)
	}

	if err := migrate(db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("migrating db %q: %w", dbPath, err)
	}

	return db, nil
}

// migrate applies every embedded *.sql migration under migrations/ that
// isn't yet recorded in schema_migrations, in filename-sorted order.
// Migration files are named "NNNN_description.sql" so lexical sort ==
// intended apply order. Each migration runs inside its own transaction
// together with recording its own schema_migrations row, so a failed
// migration never leaves a partially-applied file marked as applied.
func migrate(db *sql.DB) error {
	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version    TEXT PRIMARY KEY,
			applied_at INTEGER NOT NULL
		)
	`); err != nil {
		return fmt.Errorf("creating schema_migrations table: %w", err)
	}

	entries, err := fs.ReadDir(migrationsFS, migrationsDir)
	if err != nil {
		return fmt.Errorf("reading embedded migrations dir: %w", err)
	}

	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".sql") {
			continue
		}
		names = append(names, e.Name())
	}
	sort.Strings(names)

	for _, name := range names {
		applied, err := isMigrationApplied(db, name)
		if err != nil {
			return err
		}
		if applied {
			continue
		}

		if err := applyMigration(db, name); err != nil {
			return err
		}
	}

	return nil
}

func isMigrationApplied(db *sql.DB, name string) (bool, error) {
	var count int
	if err := db.QueryRow(`SELECT COUNT(1) FROM schema_migrations WHERE version = ?`, name).Scan(&count); err != nil {
		return false, fmt.Errorf("checking migration status for %s: %w", name, err)
	}
	return count > 0, nil
}

func applyMigration(db *sql.DB, name string) error {
	contents, err := migrationsFS.ReadFile(migrationsDir + "/" + name)
	if err != nil {
		return fmt.Errorf("reading migration %s: %w", name, err)
	}

	tx, err := db.Begin()
	if err != nil {
		return fmt.Errorf("beginning transaction for migration %s: %w", name, err)
	}

	if _, err := tx.Exec(string(contents)); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("applying migration %s: %w", name, err)
	}

	if _, err := tx.Exec(
		`INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
		name, time.Now().UnixMilli(),
	); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("recording migration %s: %w", name, err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("committing migration %s: %w", name, err)
	}

	return nil
}

// nullableMillis converts a time.Time to a nullable unix-millisecond
// column value. The zero time.Time is stored as SQL NULL ("never set"),
// distinct from a real, very-old timestamp.
func nullableMillis(t time.Time) sql.NullInt64 {
	if t.IsZero() {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: t.UnixMilli(), Valid: true}
}

// timeFromNullableMillis is the inverse of nullableMillis.
func timeFromNullableMillis(n sql.NullInt64) time.Time {
	if !n.Valid {
		return time.Time{}
	}
	return time.UnixMilli(n.Int64)
}
