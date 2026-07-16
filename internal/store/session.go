package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"cmc/internal/config"

	"github.com/google/uuid"
)

// Session is the persisted row for a Claude Code session (§9.2, D7).
//
// PID/ProcessCreateTime type choice: PID is int32 (matches gopsutil's
// process.Pid type and the OS's native pid_t range on every supported
// platform). ProcessCreateTime is int64 unix-millisecond, matching
// gopsutil's process.Process.CreateTime() return type exactly — storing
// it in the same unit gopsutil hands back means D7's startup liveness
// check is a direct integer comparison against a freshly-queried live
// process's CreateTime(), no unit conversion or precision loss across a
// restart. Both are REQUIRED for D7 reconciliation: a persisted
// status=running session is only treated as still-alive if a live
// process exists with this exact (PID, ProcessCreateTime) pair — this
// guards against PID reuse after a restart.
type Session struct {
	ID                string
	Title             string
	FolderPath        string
	Repo              string
	Profile           string
	LaunchTime        time.Time
	PID               int32
	ProcessCreateTime int64
	Cwd               string
	Status            config.SessionStatus
	ContextCurrent    int
	ContextMax        int
	Branch            string
	NotificationState string
	// LastHeartbeat is the zero time.Time until the session's first
	// periodic heartbeat write (D7); nil in storage (SQL NULL) until then.
	LastHeartbeat time.Time
}

// SessionDAO is the sole owner of parameterized SQL for the sessions
// table (coding-standards.md Security musts — no string-built SQL
// outside this package).
type SessionDAO struct {
	db *sql.DB
}

// NewSessionDAO constructs a SessionDAO over an already-open, migrated DB
// (see Open).
func NewSessionDAO(db *sql.DB) *SessionDAO {
	return &SessionDAO{db: db}
}

// Create inserts a new session row. If s.ID is empty, a new UUID is
// generated and written back onto s.
func (d *SessionDAO) Create(ctx context.Context, s *Session) error {
	if s.ID == "" {
		s.ID = uuid.NewString()
	}
	if !s.Status.IsValid() {
		return fmt.Errorf("creating session %s: invalid status %q", s.ID, s.Status)
	}

	_, err := d.db.ExecContext(ctx, `
		INSERT INTO sessions (
			id, title, folder_path, repo, profile, launch_time,
			pid, process_create_time, cwd, status,
			context_current, context_max, branch,
			notification_state, last_heartbeat
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`,
		s.ID, s.Title, s.FolderPath, s.Repo, s.Profile, s.LaunchTime.UnixMilli(),
		s.PID, s.ProcessCreateTime, s.Cwd, string(s.Status),
		s.ContextCurrent, s.ContextMax, s.Branch,
		s.NotificationState, nullableMillis(s.LastHeartbeat),
	)
	if err != nil {
		return fmt.Errorf("creating session %s: %w", s.ID, err)
	}

	return nil
}

// Update overwrites every mutable column of an existing session row,
// matched by ID.
func (d *SessionDAO) Update(ctx context.Context, s *Session) error {
	if !s.Status.IsValid() {
		return fmt.Errorf("updating session %s: invalid status %q", s.ID, s.Status)
	}

	res, err := d.db.ExecContext(ctx, `
		UPDATE sessions SET
			title = ?, folder_path = ?, repo = ?, profile = ?, launch_time = ?,
			pid = ?, process_create_time = ?, cwd = ?, status = ?,
			context_current = ?, context_max = ?, branch = ?,
			notification_state = ?, last_heartbeat = ?
		WHERE id = ?
	`,
		s.Title, s.FolderPath, s.Repo, s.Profile, s.LaunchTime.UnixMilli(),
		s.PID, s.ProcessCreateTime, s.Cwd, string(s.Status),
		s.ContextCurrent, s.ContextMax, s.Branch,
		s.NotificationState, nullableMillis(s.LastHeartbeat),
		s.ID,
	)
	if err != nil {
		return fmt.Errorf("updating session %s: %w", s.ID, err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("checking update result for session %s: %w", s.ID, err)
	}
	if n == 0 {
		return fmt.Errorf("updating session %s: %w", s.ID, ErrNotFound)
	}

	return nil
}

// Get returns the session with the given ID, or ErrNotFound.
func (d *SessionDAO) Get(ctx context.Context, id string) (*Session, error) {
	row := d.db.QueryRowContext(ctx, sessionSelectCols+`FROM sessions WHERE id = ?`, id)

	s, err := scanSession(row)
	if err != nil {
		return nil, fmt.Errorf("getting session %s: %w", id, err)
	}

	return s, nil
}

// List returns every session, most-recently-launched first.
func (d *SessionDAO) List(ctx context.Context) ([]*Session, error) {
	rows, err := d.db.QueryContext(ctx, sessionSelectCols+`FROM sessions ORDER BY launch_time DESC`)
	if err != nil {
		return nil, fmt.Errorf("listing sessions: %w", err)
	}
	defer func() { _ = rows.Close() }()

	return scanSessions(rows)
}

// ListByStatus returns every session with the given status. Used by
// internal/reconcile (T8, D7) to find persisted status='running' sessions
// to liveness-check on startup.
func (d *SessionDAO) ListByStatus(ctx context.Context, status config.SessionStatus) ([]*Session, error) {
	rows, err := d.db.QueryContext(ctx,
		sessionSelectCols+`FROM sessions WHERE status = ? ORDER BY launch_time DESC`,
		string(status),
	)
	if err != nil {
		return nil, fmt.Errorf("listing sessions by status %q: %w", status, err)
	}
	defer func() { _ = rows.Close() }()

	return scanSessions(rows)
}

// Delete removes the session with the given ID. Deleting a non-existent
// ID is a no-op (idempotent), not an error.
func (d *SessionDAO) Delete(ctx context.Context, id string) error {
	if _, err := d.db.ExecContext(ctx, `DELETE FROM sessions WHERE id = ?`, id); err != nil {
		return fmt.Errorf("deleting session %s: %w", id, err)
	}
	return nil
}

const sessionSelectCols = `
	SELECT
		id, title, folder_path, repo, profile, launch_time,
		pid, process_create_time, cwd, status,
		context_current, context_max, branch,
		notification_state, last_heartbeat
	`

// rowScanner abstracts *sql.Row/*sql.Rows so scanSession works for both
// Get (single row) and List (multi-row) call sites.
type rowScanner interface {
	Scan(dest ...any) error
}

func scanSession(row rowScanner) (*Session, error) {
	var (
		s               Session
		launchMillis    int64
		status          string
		lastHeartbeatNS sql.NullInt64
	)

	if err := row.Scan(
		&s.ID, &s.Title, &s.FolderPath, &s.Repo, &s.Profile, &launchMillis,
		&s.PID, &s.ProcessCreateTime, &s.Cwd, &status,
		&s.ContextCurrent, &s.ContextMax, &s.Branch,
		&s.NotificationState, &lastHeartbeatNS,
	); err != nil {
		if err == sql.ErrNoRows {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("scanning session row: %w", err)
	}

	s.LaunchTime = time.UnixMilli(launchMillis)
	s.Status = config.SessionStatus(status)
	s.LastHeartbeat = timeFromNullableMillis(lastHeartbeatNS)

	return &s, nil
}

func scanSessions(rows *sql.Rows) ([]*Session, error) {
	sessions := make([]*Session, 0)
	for rows.Next() {
		s, err := scanSession(rows)
		if err != nil {
			return nil, err
		}
		sessions = append(sessions, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating session rows: %w", err)
	}
	return sessions, nil
}
