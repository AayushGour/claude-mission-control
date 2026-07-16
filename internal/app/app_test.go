package app

import (
	"context"
	"database/sql"
	"fmt"
	"testing"

	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// openTestDB opens a fresh, isolated in-memory SQLite DB per test (same
// pattern as internal/store/store_test.go's openTestDB) — no shared state
// between tests.
func openTestDB(t *testing.T) *sql.DB {
	t.Helper()

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	return db
}

// newTestApp builds a minimal *App wired only with the AppState DAO (and a
// live ctx) — everything these tests exercise (GetWorkspaceSplit/
// SetWorkspaceSplit) only touches that field, so the other services are
// deliberately left nil rather than standing up the full New() dependency
// graph (which needs a real filesystem/session wiring outside this test's
// concern).
func newTestApp(t *testing.T) *App {
	t.Helper()
	db := openTestDB(t)
	return &App{
		db:       db,
		ctx:      context.Background(),
		AppState: store.NewAppStateDAO(db),
	}
}

func TestGetWorkspaceSplit_NeverSet_ReturnsEmpty(t *testing.T) {
	a := newTestApp(t)

	got, err := a.GetWorkspaceSplit("sess-1")

	require.NoError(t, err)
	require.Equal(t, "", got)
}

func TestSetWorkspaceSplit_ThenGet_ReturnsPerSessionOverride(t *testing.T) {
	a := newTestApp(t)

	require.NoError(t, a.SetWorkspaceSplit("sess-1", `{"explorer":200,"terminal":150}`))

	got, err := a.GetWorkspaceSplit("sess-1")
	require.NoError(t, err)
	require.JSONEq(t, `{"explorer":200,"terminal":150}`, got)
}

func TestGetWorkspaceSplit_FallsBackToGlobalDefault(t *testing.T) {
	a := newTestApp(t)

	// sess-1 sets its own split, which (per D25 point 5) also becomes the
	// new global default.
	require.NoError(t, a.SetWorkspaceSplit("sess-1", `{"explorer":300,"terminal":180}`))

	// sess-2 has never set its own split — it should inherit the global
	// default sess-1's write produced, not an empty value.
	got, err := a.GetWorkspaceSplit("sess-2")
	require.NoError(t, err)
	require.JSONEq(t, `{"explorer":300,"terminal":180}`, got)
}

func TestSetWorkspaceSplit_PerSessionOverridesDoNotLeakBetweenSessions(t *testing.T) {
	a := newTestApp(t)

	require.NoError(t, a.SetWorkspaceSplit("sess-1", `{"explorer":300,"terminal":180}`))
	require.NoError(t, a.SetWorkspaceSplit("sess-2", `{"explorer":220,"terminal":100}`))

	got1, err := a.GetWorkspaceSplit("sess-1")
	require.NoError(t, err)
	require.JSONEq(t, `{"explorer":300,"terminal":180}`, got1)

	got2, err := a.GetWorkspaceSplit("sess-2")
	require.NoError(t, err)
	require.JSONEq(t, `{"explorer":220,"terminal":100}`, got2)

	// sess-3 never set its own override — falls back to the LATEST global
	// default, which is now sess-2's write (last-writer-wins, matches
	// design.md §5.2e "the user's last-used ratio becomes the default").
	got3, err := a.GetWorkspaceSplit("sess-3")
	require.NoError(t, err)
	require.JSONEq(t, `{"explorer":220,"terminal":100}`, got3)
}
