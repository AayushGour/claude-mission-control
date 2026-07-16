package view

import (
	"testing"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// --- T36 tester (story 8/9 AC) integration test ---
//
// task-board.md T36 flagged a real gap: every existing persistence test in
// this package (service_test.go) opens ONE in-memory SQLite DB
// (openTestDB/newTestService) and both writes and reads through the SAME
// *sql.DB handle for the test's whole lifetime. That proves the DAO/service
// round-trips correctly, but it does NOT prove the thing story 8's AC
// actually promises: "Layouts persist per View across restarts." An
// in-memory DB that's never closed can't fail that assertion even if the
// persistence path were subtly broken (e.g. a write that only ever reached
// a connection-local cache).
//
// This file closes that gap, mirroring the exact pattern
// internal/reconcile/restart_integration_test.go (T17) already established
// for session persistence: open a real, file-backed (not :memory:) SQLite
// DB, mutate View/Group state through a real ViewService instance (the
// "first app instance"), close that DB handle entirely (simulating CMC
// exiting), then open a BRAND NEW *sql.DB/DAO/ViewService trio over the
// SAME on-disk file (the "restart") and assert every piece of state design
// .md §7.6 lists as "what persists per View" actually survived: grouping
// mode, sort mode, filters blob, layout blob, and a custom group's
// name/collapsed state.
//
// Uses the same unexported newViewService(..., emit) constructor
// service_test.go's own newTestService uses (not the exported
// NewViewService, which wires the real Wails event emitter) — for the same
// reason T17's restart test avoids SessionService's real constructor: the
// real Wails emitter os.Exit()s outside a live Wails runtime. A fakeEmitter
// is not itself under test here; only persistence is.
func TestRestartIntegration_ViewLayoutGroupingSortFiltersAndGroupsSurviveRestart(t *testing.T) {
	dbPath := t.TempDir() + "/cmc.db"

	// --- "First app instance" ---
	db1, err := store.Open(dbPath)
	require.NoError(t, err)

	viewDAO1 := store.NewViewDAO(db1)
	groupDAO1 := store.NewGroupDAO(db1)
	svc1 := newViewService(viewDAO1, groupDAO1, &fakeEmitter{})

	v, err := svc1.Create("Backend")
	require.NoError(t, err)

	const layoutBlob = `[{"i":"session-1","x":0,"y":0,"w":2,"h":2,"pinned":true}]`
	const filtersBlob = `{"status":["running","needs_input"],"profile":["work"]}`

	require.NoError(t, svc1.UpdateLayout(v.ID, layoutBlob))
	require.NoError(t, svc1.UpdateGrouping(v.ID, config.GroupingModeCustom))
	require.NoError(t, svc1.UpdateSort(v.ID, config.SortModeDuration))
	require.NoError(t, svc1.UpdateFilters(v.ID, filtersBlob))

	g, err := svc1.CreateGroup(v.ID, "API servers")
	require.NoError(t, err)
	require.NoError(t, svc1.SetGroupCollapsed(g.ID, true))

	// Reorder the Views too (position is part of §7.1's persisted sidebar
	// order) — put "Backend" first, ahead of the seeded default View.
	require.NoError(t, svc1.Reorder([]string{v.ID, config.DefaultViewID}))

	// Simulate CMC exiting: close the first DB handle entirely.
	require.NoError(t, db1.Close())

	// --- "Restart": brand new DB handle + DAOs + ViewService over the SAME
	// on-disk file, exactly as a freshly-started CMC process would
	// construct at startup (internal/app.App.New). ---
	db2, err := store.Open(dbPath)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db2.Close() })

	viewDAO2 := store.NewViewDAO(db2)
	groupDAO2 := store.NewGroupDAO(db2)
	svc2 := newViewService(viewDAO2, groupDAO2, &fakeEmitter{})

	views, err := svc2.List()
	require.NoError(t, err)
	require.Len(t, views, 2, "both the seeded default View and the created Backend View must survive a restart")

	require.Equal(t, v.ID, views[0].ID, "View order (position) must survive a restart")
	require.Equal(t, config.DefaultViewID, views[1].ID)

	backend := views[0]
	require.Equal(t, "Backend", backend.Name)
	require.Equal(t, layoutBlob, backend.LayoutJSON, "layout must survive a restart (story 8 AC)")
	require.Equal(t, config.GroupingModeCustom, backend.GroupingMode, "grouping mode must survive a restart (story 9 AC)")
	require.Equal(t, config.SortModeDuration, backend.SortMode, "sort mode must survive a restart (story 9 AC)")
	require.Equal(t, filtersBlob, backend.FiltersJSON, "filters must survive a restart (story 9 AC)")

	require.Len(t, backend.Groups, 1, "the custom group must survive a restart")
	require.Equal(t, "API servers", backend.Groups[0].Name)
	require.True(t, backend.Groups[0].Collapsed, "group collapse state must survive a restart (§6.4)")

	// The OTHER (default) View must be entirely untouched by any of the
	// above — restart-persistence proving the write landed is not enough
	// on its own if it also silently touched an unrelated View.
	defaultView := views[1]
	require.Equal(t, config.DefaultViewName, defaultView.Name)
	require.Equal(t, config.GroupingModeFolder, defaultView.GroupingMode)
	require.Equal(t, config.SortModeRecent, defaultView.SortMode)
	require.Equal(t, "[]", defaultView.LayoutJSON)
	require.Empty(t, defaultView.Groups)
}
