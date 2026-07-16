package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// Profile is the persisted row for a discovered Claude profile (§10.11).
// ConfigPath (CLAUDE_CONFIG_DIR, D8) is the natural key — a profile is
// uniquely identified by which config directory it points at.
type Profile struct {
	ConfigPath string
	Name       string
	AuthStatus string
	// UsageLimits is an opaque JSON blob (exact shape is a Phase 3 detail
	// per project-context Assumption #3/§10.11 — not yet specified);
	// store persists it verbatim without interpreting it.
	UsageLimits string
	// ResetTime is the zero time.Time (stored as SQL NULL) until a usage
	// fetch has actually populated it.
	ResetTime time.Time
}

// ProfileDAO is the sole owner of parameterized SQL for the profiles
// table (coding-standards.md Security musts).
type ProfileDAO struct {
	db *sql.DB
}

// NewProfileDAO constructs a ProfileDAO over an already-open, migrated DB.
func NewProfileDAO(db *sql.DB) *ProfileDAO {
	return &ProfileDAO{db: db}
}

// Create inserts a new profile row.
func (d *ProfileDAO) Create(ctx context.Context, p *Profile) error {
	if p.ConfigPath == "" {
		return fmt.Errorf("creating profile: config_path is required")
	}

	_, err := d.db.ExecContext(ctx, `
		INSERT INTO profiles (config_path, name, auth_status, usage_limits, reset_time)
		VALUES (?, ?, ?, ?, ?)
	`, p.ConfigPath, p.Name, p.AuthStatus, p.UsageLimits, nullableMillis(p.ResetTime))
	if err != nil {
		return fmt.Errorf("creating profile %s: %w", p.ConfigPath, err)
	}

	return nil
}

// Update overwrites every mutable column of an existing profile row,
// matched by ConfigPath.
func (d *ProfileDAO) Update(ctx context.Context, p *Profile) error {
	res, err := d.db.ExecContext(ctx, `
		UPDATE profiles SET name = ?, auth_status = ?, usage_limits = ?, reset_time = ?
		WHERE config_path = ?
	`, p.Name, p.AuthStatus, p.UsageLimits, nullableMillis(p.ResetTime), p.ConfigPath)
	if err != nil {
		return fmt.Errorf("updating profile %s: %w", p.ConfigPath, err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("checking update result for profile %s: %w", p.ConfigPath, err)
	}
	if n == 0 {
		return fmt.Errorf("updating profile %s: %w", p.ConfigPath, ErrNotFound)
	}

	return nil
}

// Get returns the profile with the given config path, or ErrNotFound.
func (d *ProfileDAO) Get(ctx context.Context, configPath string) (*Profile, error) {
	row := d.db.QueryRowContext(ctx, profileSelectCols+`FROM profiles WHERE config_path = ?`, configPath)

	p, err := scanProfile(row)
	if err != nil {
		return nil, fmt.Errorf("getting profile %s: %w", configPath, err)
	}

	return p, nil
}

// List returns every profile, ordered by name.
func (d *ProfileDAO) List(ctx context.Context) ([]*Profile, error) {
	rows, err := d.db.QueryContext(ctx, profileSelectCols+`FROM profiles ORDER BY name`)
	if err != nil {
		return nil, fmt.Errorf("listing profiles: %w", err)
	}
	defer func() { _ = rows.Close() }()

	profiles := make([]*Profile, 0)
	for rows.Next() {
		p, err := scanProfile(rows)
		if err != nil {
			return nil, fmt.Errorf("listing profiles: %w", err)
		}
		profiles = append(profiles, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating profile rows: %w", err)
	}

	return profiles, nil
}

// Delete removes the profile with the given config path. Deleting a
// non-existent config path is a no-op, not an error.
func (d *ProfileDAO) Delete(ctx context.Context, configPath string) error {
	if _, err := d.db.ExecContext(ctx, `DELETE FROM profiles WHERE config_path = ?`, configPath); err != nil {
		return fmt.Errorf("deleting profile %s: %w", configPath, err)
	}
	return nil
}

const profileSelectCols = `SELECT config_path, name, auth_status, usage_limits, reset_time `

func scanProfile(row rowScanner) (*Profile, error) {
	var (
		p             Profile
		resetTimeNull sql.NullInt64
	)

	if err := row.Scan(&p.ConfigPath, &p.Name, &p.AuthStatus, &p.UsageLimits, &resetTimeNull); err != nil {
		if err == sql.ErrNoRows {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("scanning profile row: %w", err)
	}

	p.ResetTime = timeFromNullableMillis(resetTimeNull)

	return &p, nil
}
