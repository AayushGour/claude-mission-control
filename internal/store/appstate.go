package store

import (
	"context"
	"database/sql"
	"fmt"
)

// AppStateDAO is a simple key-value DAO over the app_state table (window
// state, recent projects, preferences — §14). It's deliberately generic
// (get/set/delete by string key) rather than dedicated columns, so later
// phases can add new persisted state without a breaking schema migration
// (see migrations/0001_init.sql). Known Phase 1 keys live in
// internal/config's AppStateKey* constants — this DAO never hardcodes a
// key itself.
type AppStateDAO struct {
	db *sql.DB
}

// NewAppStateDAO constructs an AppStateDAO over an already-open, migrated
// DB.
func NewAppStateDAO(db *sql.DB) *AppStateDAO {
	return &AppStateDAO{db: db}
}

// Get returns the value stored for key, or ErrNotFound if it has never
// been set.
func (d *AppStateDAO) Get(ctx context.Context, key string) (string, error) {
	var value string
	err := d.db.QueryRowContext(ctx, `SELECT value FROM app_state WHERE key = ?`, key).Scan(&value)
	if err == sql.ErrNoRows {
		return "", fmt.Errorf("getting app_state key %q: %w", key, ErrNotFound)
	}
	if err != nil {
		return "", fmt.Errorf("getting app_state key %q: %w", key, err)
	}
	return value, nil
}

// Set upserts the value for key.
func (d *AppStateDAO) Set(ctx context.Context, key, value string) error {
	_, err := d.db.ExecContext(ctx, `
		INSERT INTO app_state (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value
	`, key, value)
	if err != nil {
		return fmt.Errorf("setting app_state key %q: %w", key, err)
	}
	return nil
}

// GetAll returns every stored key-value pair (e.g. for restoring full
// workspace state on startup).
func (d *AppStateDAO) GetAll(ctx context.Context) (map[string]string, error) {
	rows, err := d.db.QueryContext(ctx, `SELECT key, value FROM app_state`)
	if err != nil {
		return nil, fmt.Errorf("listing app_state: %w", err)
	}
	defer func() { _ = rows.Close() }()

	result := make(map[string]string)
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return nil, fmt.Errorf("scanning app_state row: %w", err)
		}
		result[key] = value
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating app_state rows: %w", err)
	}

	return result, nil
}

// Delete removes key. Deleting a non-existent key is a no-op, not an
// error.
func (d *AppStateDAO) Delete(ctx context.Context, key string) error {
	if _, err := d.db.ExecContext(ctx, `DELETE FROM app_state WHERE key = ?`, key); err != nil {
		return fmt.Errorf("deleting app_state key %q: %w", key, err)
	}
	return nil
}
