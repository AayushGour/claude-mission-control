package store

import (
	"context"
	"database/sql"
	"fmt"

	"cmc/internal/config"

	"github.com/google/uuid"
)

// View is the persisted row for a Phase 2 View (§9.3/D25): each View owns
// its own grouping mode, sort mode, filters, and layout independently of
// every other View. See internal/config.DefaultViewID/DefaultViewName for
// the single View seeded on first run
// (migrations/0002_views_groups.sql).
type View struct {
	ID           string
	Name         string
	Position     int
	GroupingMode config.GroupingMode
	SortMode     config.SortMode
	// FiltersJSON/LayoutJSON are opaque JSON blobs — store never
	// interprets them (same "schemaless blob" convention as app_state,
	// D12 point 3). LayoutJSON is the react-grid-layout commit-on-drag-end
	// blob (D24) — written once per drag/resize gesture end, never a
	// per-frame write.
	FiltersJSON string
	LayoutJSON  string
}

// ViewDAO is the sole owner of parameterized SQL for the views table
// (coding-standards.md Security musts — no string-built SQL outside this
// package). Grouping/sorting/filtering COMPUTATION is explicitly out of
// scope here (D25) — this DAO only persists a View's configuration.
type ViewDAO struct {
	db *sql.DB
}

// NewViewDAO constructs a ViewDAO over an already-open, migrated DB (see
// Open).
func NewViewDAO(db *sql.DB) *ViewDAO {
	return &ViewDAO{db: db}
}

// Create inserts a new view row. If v.ID is empty, a new UUID is
// generated and written back onto v. GroupingMode/SortMode default to
// Folder/Recent (design.md §7.2 "Defaults") when left unset, and
// FiltersJSON/LayoutJSON default to empty-JSON when left unset.
func (d *ViewDAO) Create(ctx context.Context, v *View) error {
	if v.ID == "" {
		v.ID = uuid.NewString()
	}
	if v.GroupingMode == "" {
		v.GroupingMode = config.GroupingModeFolder
	}
	if v.SortMode == "" {
		v.SortMode = config.SortModeRecent
	}
	if !v.GroupingMode.IsValid() {
		return fmt.Errorf("creating view %s: invalid grouping_mode %q", v.ID, v.GroupingMode)
	}
	if !v.SortMode.IsValid() {
		return fmt.Errorf("creating view %s: invalid sort_mode %q", v.ID, v.SortMode)
	}
	if v.FiltersJSON == "" {
		v.FiltersJSON = "{}"
	}
	if v.LayoutJSON == "" {
		v.LayoutJSON = "[]"
	}

	_, err := d.db.ExecContext(ctx, `
		INSERT INTO views (id, name, position, grouping_mode, sort_mode, filters_json, layout_json)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`, v.ID, v.Name, v.Position, string(v.GroupingMode), string(v.SortMode), v.FiltersJSON, v.LayoutJSON)
	if err != nil {
		return fmt.Errorf("creating view %s: %w", v.ID, err)
	}

	return nil
}

// Update overwrites every mutable column of an existing view row except
// Position, matched by ID. Position is owned exclusively by Reorder, same
// split as every other position-having table in this package.
func (d *ViewDAO) Update(ctx context.Context, v *View) error {
	if !v.GroupingMode.IsValid() {
		return fmt.Errorf("updating view %s: invalid grouping_mode %q", v.ID, v.GroupingMode)
	}
	if !v.SortMode.IsValid() {
		return fmt.Errorf("updating view %s: invalid sort_mode %q", v.ID, v.SortMode)
	}

	res, err := d.db.ExecContext(ctx, `
		UPDATE views SET
			name = ?, grouping_mode = ?, sort_mode = ?, filters_json = ?, layout_json = ?
		WHERE id = ?
	`, v.Name, string(v.GroupingMode), string(v.SortMode), v.FiltersJSON, v.LayoutJSON, v.ID)
	if err != nil {
		return fmt.Errorf("updating view %s: %w", v.ID, err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("checking update result for view %s: %w", v.ID, err)
	}
	if n == 0 {
		return fmt.Errorf("updating view %s: %w", v.ID, ErrNotFound)
	}

	return nil
}

// Get returns the view with the given ID, or ErrNotFound.
func (d *ViewDAO) Get(ctx context.Context, id string) (*View, error) {
	row := d.db.QueryRowContext(ctx, viewSelectCols+`FROM views WHERE id = ?`, id)

	v, err := scanView(row)
	if err != nil {
		return nil, fmt.Errorf("getting view %s: %w", id, err)
	}

	return v, nil
}

// List returns every view, ordered by position ascending (matches design
// .md §7.1's sidebar list order).
func (d *ViewDAO) List(ctx context.Context) ([]*View, error) {
	rows, err := d.db.QueryContext(ctx, viewSelectCols+`FROM views ORDER BY position ASC`)
	if err != nil {
		return nil, fmt.Errorf("listing views: %w", err)
	}
	defer func() { _ = rows.Close() }()

	views := make([]*View, 0)
	for rows.Next() {
		v, err := scanView(rows)
		if err != nil {
			return nil, fmt.Errorf("listing views: %w", err)
		}
		views = append(views, v)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating view rows: %w", err)
	}

	return views, nil
}

// Delete removes the view with the given ID. Deleting a non-existent ID
// is a no-op (idempotent), not an error. Cascades (FK ON DELETE CASCADE)
// to the view's own groups and group_members ONLY — this DAO has no code
// path that touches sessions or history, satisfying design.md §7.5's
// "Sessions in this View keep running, and their History is kept — only
// this View's layout and groups are removed" (§9.4/§9.6 business rules).
func (d *ViewDAO) Delete(ctx context.Context, id string) error {
	if _, err := d.db.ExecContext(ctx, `DELETE FROM views WHERE id = ?`, id); err != nil {
		return fmt.Errorf("deleting view %s: %w", id, err)
	}
	return nil
}

// Reorder sets each named view's position to its index in ids, in a
// single transaction (all-or-nothing — a partial reorder would leave two
// views claiming the same position). IDs not present in ids are left
// untouched.
func (d *ViewDAO) Reorder(ctx context.Context, ids []string) error {
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("reordering views: %w", err)
	}

	for i, id := range ids {
		if _, err := tx.ExecContext(ctx, `UPDATE views SET position = ? WHERE id = ?`, i, id); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("reordering views: setting position for %s: %w", id, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("reordering views: %w", err)
	}

	return nil
}

const viewSelectCols = `
	SELECT id, name, position, grouping_mode, sort_mode, filters_json, layout_json
	`

func scanView(row rowScanner) (*View, error) {
	var (
		v            View
		groupingMode string
		sortMode     string
	)

	if err := row.Scan(
		&v.ID, &v.Name, &v.Position, &groupingMode, &sortMode, &v.FiltersJSON, &v.LayoutJSON,
	); err != nil {
		if err == sql.ErrNoRows {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("scanning view row: %w", err)
	}

	v.GroupingMode = config.GroupingMode(groupingMode)
	v.SortMode = config.SortMode(sortMode)

	return &v, nil
}
