package store

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/google/uuid"
)

// Group is a persisted custom-group row (design.md §8.2) — only used for
// grouping_mode='custom'. Derived groupings (folder/repository/profile/
// branch/status) are COMPUTED client-side (D25) and never get a row here.
type Group struct {
	ID        string
	ViewID    string
	Name      string
	Position  int
	Collapsed bool
}

// GroupDAO is the sole owner of parameterized SQL for the groups and
// group_members tables (coding-standards.md Security musts). The two
// tables are owned by the same DAO, not split into a second type, because
// group_members is purely an attribute of a Group (its membership list) —
// splitting it would fragment one concern across two DAOs for no benefit.
type GroupDAO struct {
	db *sql.DB
}

// NewGroupDAO constructs a GroupDAO over an already-open, migrated DB.
func NewGroupDAO(db *sql.DB) *GroupDAO {
	return &GroupDAO{db: db}
}

// Create inserts a new group row. If g.ID is empty, a new UUID is
// generated and written back onto g.
func (d *GroupDAO) Create(ctx context.Context, g *Group) error {
	if g.ID == "" {
		g.ID = uuid.NewString()
	}
	if g.ViewID == "" {
		return fmt.Errorf("creating group %s: view_id is required", g.ID)
	}

	_, err := d.db.ExecContext(ctx, `
		INSERT INTO groups (id, view_id, name, position, collapsed)
		VALUES (?, ?, ?, ?, ?)
	`, g.ID, g.ViewID, g.Name, g.Position, boolToInt(g.Collapsed))
	if err != nil {
		return fmt.Errorf("creating group %s: %w", g.ID, err)
	}

	return nil
}

// Update overwrites Name/Collapsed of an existing group row, matched by
// ID. Position is owned exclusively by Reorder; ViewID never changes
// after creation (moving a group between Views isn't a supported
// operation — delete and recreate instead).
func (d *GroupDAO) Update(ctx context.Context, g *Group) error {
	res, err := d.db.ExecContext(ctx, `
		UPDATE groups SET name = ?, collapsed = ? WHERE id = ?
	`, g.Name, boolToInt(g.Collapsed), g.ID)
	if err != nil {
		return fmt.Errorf("updating group %s: %w", g.ID, err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("checking update result for group %s: %w", g.ID, err)
	}
	if n == 0 {
		return fmt.Errorf("updating group %s: %w", g.ID, ErrNotFound)
	}

	return nil
}

// Get returns the group with the given ID, or ErrNotFound.
func (d *GroupDAO) Get(ctx context.Context, id string) (*Group, error) {
	row := d.db.QueryRowContext(ctx, groupSelectCols+`FROM groups WHERE id = ?`, id)

	g, err := scanGroup(row)
	if err != nil {
		return nil, fmt.Errorf("getting group %s: %w", id, err)
	}

	return g, nil
}

// ListByView returns every custom group belonging to viewID, ordered by
// position ascending.
func (d *GroupDAO) ListByView(ctx context.Context, viewID string) ([]*Group, error) {
	rows, err := d.db.QueryContext(ctx, groupSelectCols+`FROM groups WHERE view_id = ? ORDER BY position ASC`, viewID)
	if err != nil {
		return nil, fmt.Errorf("listing groups for view %s: %w", viewID, err)
	}
	defer func() { _ = rows.Close() }()

	groups := make([]*Group, 0)
	for rows.Next() {
		g, err := scanGroup(rows)
		if err != nil {
			return nil, fmt.Errorf("listing groups for view %s: %w", viewID, err)
		}
		groups = append(groups, g)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating group rows for view %s: %w", viewID, err)
	}

	return groups, nil
}

// Delete removes the group with the given ID. Deleting a non-existent ID
// is a no-op, not an error. Its group_members rows cascade-delete (FK ON
// DELETE CASCADE) — a session with no membership row anywhere in a View
// IS "Ungrouped" by definition (design.md §8.2), so no separate move-out
// step is needed here; this never touches sessions themselves.
func (d *GroupDAO) Delete(ctx context.Context, id string) error {
	if _, err := d.db.ExecContext(ctx, `DELETE FROM groups WHERE id = ?`, id); err != nil {
		return fmt.Errorf("deleting group %s: %w", id, err)
	}
	return nil
}

// Reorder sets each of viewID's groups' position to its index in ids, in
// a single transaction. Scoped to viewID (via the WHERE clause) so a
// caller can never accidentally reposition a group belonging to a
// different View.
func (d *GroupDAO) Reorder(ctx context.Context, viewID string, ids []string) error {
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("reordering groups for view %s: %w", viewID, err)
	}

	for i, id := range ids {
		if _, err := tx.ExecContext(ctx,
			`UPDATE groups SET position = ? WHERE id = ? AND view_id = ?`, i, id, viewID,
		); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("reordering groups for view %s: setting position for %s: %w", viewID, id, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("reordering groups for view %s: %w", viewID, err)
	}

	return nil
}

// AddMember assigns sessionKey to group groupID. Idempotent: assigning an
// already-a-member session is a no-op, not an error.
func (d *GroupDAO) AddMember(ctx context.Context, groupID, sessionKey string) error {
	_, err := d.db.ExecContext(ctx, `
		INSERT INTO group_members (group_id, session_key) VALUES (?, ?)
		ON CONFLICT(group_id, session_key) DO NOTHING
	`, groupID, sessionKey)
	if err != nil {
		return fmt.Errorf("adding member %s to group %s: %w", sessionKey, groupID, err)
	}
	return nil
}

// RemoveMember removes sessionKey from group groupID. Idempotent.
func (d *GroupDAO) RemoveMember(ctx context.Context, groupID, sessionKey string) error {
	if _, err := d.db.ExecContext(ctx,
		`DELETE FROM group_members WHERE group_id = ? AND session_key = ?`, groupID, sessionKey,
	); err != nil {
		return fmt.Errorf("removing member %s from group %s: %w", sessionKey, groupID, err)
	}
	return nil
}

// ListMembers returns every session_key belonging to groupID.
func (d *GroupDAO) ListMembers(ctx context.Context, groupID string) ([]string, error) {
	rows, err := d.db.QueryContext(ctx, `SELECT session_key FROM group_members WHERE group_id = ?`, groupID)
	if err != nil {
		return nil, fmt.Errorf("listing members for group %s: %w", groupID, err)
	}
	defer func() { _ = rows.Close() }()

	keys := make([]string, 0)
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, fmt.Errorf("scanning group_members row: %w", err)
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating group_members rows for group %s: %w", groupID, err)
	}

	return keys, nil
}

// MoveMember moves sessionKey to group toGroupID, first removing it from
// any other custom group within the SAME view (design.md §8.2: "a card
// belongs to exactly one custom group at a time"). toGroupID == "" means
// "move to Ungrouped" (§8.2) — no membership row at all represents
// Ungrouped, so nothing is inserted in that case. Scoped to viewID so a
// session's custom-group membership in one View never interferes with its
// independent membership in another View (§9.3 — Views are independent
// lenses over one shared session set, not an ownership relationship).
func (d *GroupDAO) MoveMember(ctx context.Context, viewID, sessionKey, toGroupID string) error {
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("moving member %s: %w", sessionKey, err)
	}

	if _, err := tx.ExecContext(ctx, `
		DELETE FROM group_members
		WHERE session_key = ? AND group_id IN (SELECT id FROM groups WHERE view_id = ?)
	`, sessionKey, viewID); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("moving member %s: clearing prior membership: %w", sessionKey, err)
	}

	if toGroupID != "" {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO group_members (group_id, session_key) VALUES (?, ?)
			ON CONFLICT(group_id, session_key) DO NOTHING
		`, toGroupID, sessionKey); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("moving member %s to group %s: %w", sessionKey, toGroupID, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("moving member %s: %w", sessionKey, err)
	}

	return nil
}

const groupSelectCols = `SELECT id, view_id, name, position, collapsed `

func scanGroup(row rowScanner) (*Group, error) {
	var (
		g         Group
		collapsed int
	)

	if err := row.Scan(&g.ID, &g.ViewID, &g.Name, &g.Position, &collapsed); err != nil {
		if err == sql.ErrNoRows {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("scanning group row: %w", err)
	}

	g.Collapsed = collapsed != 0

	return &g, nil
}

// boolToInt converts a Go bool to the 0/1 INTEGER SQLite convention
// already used elsewhere in this package's schema.
func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}
