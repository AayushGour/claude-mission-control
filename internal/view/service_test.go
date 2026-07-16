package view

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"testing"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// fakeEmitter records every emitted event so tests can assert
// config.EventViewChanged/EventGroupChanged actually fire on mutation,
// without touching the real Wails runtime (mirrors internal/update's own
// test fake for the same eventEmitter-boundary reason, D14).
type fakeEmitter struct {
	mu     sync.Mutex
	events []emittedEvent
}

type emittedEvent struct {
	name string
	data interface{}
}

func (f *fakeEmitter) Emit(_ context.Context, eventName string, data ...interface{}) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var d interface{}
	if len(data) > 0 {
		d = data[0]
	}
	f.events = append(f.events, emittedEvent{name: eventName, data: d})
}

func (f *fakeEmitter) names() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	names := make([]string, len(f.events))
	for i, e := range f.events {
		names[i] = e.name
	}
	return names
}

// last returns the most recently emitted event. Callers only invoke this
// after at least one mutation, so an empty-slice index panic would itself
// fail the test loudly rather than silently — acceptable for a test-only
// helper.
func (f *fakeEmitter) last() emittedEvent {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.events[len(f.events)-1]
}

// openTestDB opens a fresh, isolated in-memory SQLite DB per test — same
// pattern as internal/store's own openTestDB (store_test.go), duplicated
// here rather than exported cross-package since store_test.go's helper is
// unexported to its _test package.
func openTestDB(t *testing.T) *sql.DB {
	t.Helper()

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	return db
}

// newTestService constructs a ViewService over a fresh in-memory DB (which
// already has the seeded default View from migrations/0002_views_groups.sql,
// D26) plus a fakeEmitter, and returns both DAOs directly for
// test-side assertions/fixtures (e.g. creating a Session row to prove
// Delete doesn't touch it).
func newTestService(t *testing.T) (*ViewService, *fakeEmitter, *store.SessionDAO) {
	t.Helper()

	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	sessionDAO := store.NewSessionDAO(db)

	emitter := &fakeEmitter{}
	svc := newViewService(viewDAO, groupDAO, emitter)

	return svc, emitter, sessionDAO
}

func TestList_IncludesSeededDefaultView(t *testing.T) {
	svc, _, _ := newTestService(t)

	views, err := svc.List()
	require.NoError(t, err)
	require.Len(t, views, 1)
	require.Equal(t, config.DefaultViewID, views[0].ID)
	require.Equal(t, config.DefaultViewName, views[0].Name)
	require.Equal(t, config.GroupingModeFolder, views[0].GroupingMode)
	require.Equal(t, config.SortModeRecent, views[0].SortMode)
	require.Empty(t, views[0].Groups)
}

func TestCreate_AppendsAtEndAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	dto, err := svc.Create("Backend")
	require.NoError(t, err)
	require.NotEmpty(t, dto.ID)
	require.Equal(t, "Backend", dto.Name)
	require.Equal(t, 1, dto.Position) // after the one seeded default view
	require.Equal(t, config.GroupingModeFolder, dto.GroupingMode)
	require.Empty(t, dto.Groups)

	views, err := svc.List()
	require.NoError(t, err)
	require.Len(t, views, 2)

	require.Contains(t, emitter.names(), config.EventViewChanged)
	last := emitter.last()
	require.Equal(t, config.EventViewChanged, last.name)
	payload, ok := last.data.(ViewChangedDTO)
	require.True(t, ok)
	require.Equal(t, []string{dto.ID}, payload.IDs)
}

func TestRename_UpdatesNameAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	err := svc.Rename(config.DefaultViewID, "Renamed")
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, "Renamed", views[0].Name)
	require.Contains(t, emitter.names(), config.EventViewChanged)
}

func TestRename_NotFound(t *testing.T) {
	svc, _, _ := newTestService(t)

	err := svc.Rename("does-not-exist", "x")
	require.Error(t, err)
}

func TestDelete_RemovesViewAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	created, err := svc.Create("Temp")
	require.NoError(t, err)

	err = svc.Delete(created.ID)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Len(t, views, 1) // only the seeded default remains
	require.Equal(t, config.DefaultViewID, views[0].ID)

	last := emitter.last()
	require.Equal(t, config.EventViewChanged, last.name)
}

// TestDelete_DoesNotTouchSessions is the load-bearing guarantee called out
// explicitly in task-board.md T27 (§9.4/§9.6): deleting a View must never
// touch a Session row or kill the underlying process. This proves it at
// the ViewService layer (not just the DAO layer T24 already covered) by
// creating a real Session row, deleting an unrelated View, and asserting
// the session is completely untouched afterward.
func TestDelete_DoesNotTouchSessions(t *testing.T) {
	svc, _, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{
		Title:      "keep me",
		FolderPath: "/tmp/keep-me",
		Status:     config.StatusRunning,
		PID:        4242,
	}
	require.NoError(t, sessionDAO.Create(ctx, session))

	created, err := svc.Create("Doomed View")
	require.NoError(t, err)

	require.NoError(t, svc.Delete(created.ID))

	got, err := sessionDAO.Get(ctx, session.ID)
	require.NoError(t, err)
	require.Equal(t, session.Title, got.Title)
	require.Equal(t, session.FolderPath, got.FolderPath)
	require.Equal(t, config.StatusRunning, got.Status)
	require.Equal(t, session.PID, got.PID)
}

// TestDelete_CascadesGroupsAndMembersOnly proves the View-delete cascade
// stops exactly at that View's own groups/group_members (D26 point 6) —
// deleting one View's group leaves an unrelated View's groups and a
// session's real store row alone.
func TestDelete_CascadesGroupsAndMembersOnly(t *testing.T) {
	svc, _, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{
		Title:      "unaffected",
		FolderPath: "/tmp/unaffected",
		Status:     config.StatusRunning,
	}
	require.NoError(t, sessionDAO.Create(ctx, session))

	doomed, err := svc.Create("Doomed")
	require.NoError(t, err)
	group, err := svc.CreateGroup(doomed.ID, "g1")
	require.NoError(t, err)
	require.NoError(t, svc.MoveToGroup(doomed.ID, session.FolderPath, group.ID))

	survivor, err := svc.Create("Survivor")
	require.NoError(t, err)
	survivorGroup, err := svc.CreateGroup(survivor.ID, "g2")
	require.NoError(t, err)
	require.NoError(t, svc.MoveToGroup(survivor.ID, session.FolderPath, survivorGroup.ID))

	require.NoError(t, svc.Delete(doomed.ID))

	views, err := svc.List()
	require.NoError(t, err)
	// seeded default + survivor
	require.Len(t, views, 2)

	for _, v := range views {
		if v.ID == survivor.ID {
			require.Len(t, v.Groups, 1)
			require.Equal(t, survivorGroup.ID, v.Groups[0].ID)
			require.Equal(t, []string{session.FolderPath}, v.Groups[0].Members)
		}
	}

	got, err := sessionDAO.Get(ctx, session.ID)
	require.NoError(t, err)
	require.Equal(t, session.Title, got.Title)
}

func TestReorder_SetsPositionsAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	v2, err := svc.Create("Second")
	require.NoError(t, err)
	v3, err := svc.Create("Third")
	require.NoError(t, err)

	err = svc.Reorder([]string{v3.ID, v2.ID, config.DefaultViewID})
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, v3.ID, views[0].ID)
	require.Equal(t, v2.ID, views[1].ID)
	require.Equal(t, config.DefaultViewID, views[2].ID)

	last := emitter.last()
	require.Equal(t, config.EventViewChanged, last.name)
	payload, ok := last.data.(ViewChangedDTO)
	require.True(t, ok)
	require.Equal(t, []string{v3.ID, v2.ID, config.DefaultViewID}, payload.IDs)
}

func TestUpdateLayout_PersistsOpaqueBlobAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	blob := `[{"i":"session-1","x":0,"y":0,"w":2,"h":2}]`
	err := svc.UpdateLayout(config.DefaultViewID, blob)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, blob, views[0].LayoutJSON)

	last := emitter.last()
	require.Equal(t, config.EventViewChanged, last.name)
}

func TestUpdateGrouping_PersistsModeAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	err := svc.UpdateGrouping(config.DefaultViewID, config.GroupingModeBranch)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, config.GroupingModeBranch, views[0].GroupingMode)
	require.Contains(t, emitter.names(), config.EventViewChanged)
}

func TestUpdateGrouping_RejectsInvalidMode(t *testing.T) {
	svc, _, _ := newTestService(t)

	err := svc.UpdateGrouping(config.DefaultViewID, config.GroupingMode("bogus"))
	require.Error(t, err)
}

func TestUpdateSort_PersistsModeAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	err := svc.UpdateSort(config.DefaultViewID, config.SortModeName)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, config.SortModeName, views[0].SortMode)
	require.Contains(t, emitter.names(), config.EventViewChanged)
}

func TestUpdateFilters_PersistsOpaqueBlobAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	blob := `{"status":["needs-input"]}`
	err := svc.UpdateFilters(config.DefaultViewID, blob)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, blob, views[0].FiltersJSON)
	require.Contains(t, emitter.names(), config.EventViewChanged)
}

func TestCreateGroup_AppendsAndEmitsGroupChanged(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	g1, err := svc.CreateGroup(config.DefaultViewID, "Group 1")
	require.NoError(t, err)
	require.Equal(t, 0, g1.Position)
	require.Empty(t, g1.Members)

	g2, err := svc.CreateGroup(config.DefaultViewID, "Group 2")
	require.NoError(t, err)
	require.Equal(t, 1, g2.Position)

	views, err := svc.List()
	require.NoError(t, err)
	require.Len(t, views[0].Groups, 2)

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
	payload, ok := last.data.(GroupChangedDTO)
	require.True(t, ok)
	require.Equal(t, config.DefaultViewID, payload.ViewID)
	require.Equal(t, []string{g2.ID}, payload.IDs)
}

func TestRenameGroup_UpdatesNameAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	g, err := svc.CreateGroup(config.DefaultViewID, "Old Name")
	require.NoError(t, err)

	err = svc.RenameGroup(g.ID, "New Name")
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, "New Name", views[0].Groups[0].Name)

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
	payload, ok := last.data.(GroupChangedDTO)
	require.True(t, ok)
	require.Equal(t, config.DefaultViewID, payload.ViewID)
}

func TestDeleteGroup_RemovesGroupAndMembersOnly(t *testing.T) {
	svc, emitter, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{Title: "s", FolderPath: "/tmp/s", Status: config.StatusRunning}
	require.NoError(t, sessionDAO.Create(ctx, session))

	g, err := svc.CreateGroup(config.DefaultViewID, "G")
	require.NoError(t, err)
	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, g.ID))

	err = svc.DeleteGroup(g.ID)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.Empty(t, views[0].Groups)

	// The session itself is untouched — it just becomes Ungrouped.
	got, err := sessionDAO.Get(ctx, session.ID)
	require.NoError(t, err)
	require.Equal(t, session.Title, got.Title)

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
}

func TestSetGroupCollapsed_PersistsAndEmits(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	g, err := svc.CreateGroup(config.DefaultViewID, "G")
	require.NoError(t, err)
	require.False(t, g.Collapsed)

	err = svc.SetGroupCollapsed(g.ID, true)
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)
	require.True(t, views[0].Groups[0].Collapsed)

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
	payload, ok := last.data.(GroupChangedDTO)
	require.True(t, ok)
	require.Equal(t, config.DefaultViewID, payload.ViewID)
	require.Equal(t, []string{g.ID}, payload.IDs)

	// Toggling back to false persists too, not just true.
	require.NoError(t, svc.SetGroupCollapsed(g.ID, false))
	views, err = svc.List()
	require.NoError(t, err)
	require.False(t, views[0].Groups[0].Collapsed)
}

func TestSetGroupCollapsed_UnknownID(t *testing.T) {
	svc, _, _ := newTestService(t)

	err := svc.SetGroupCollapsed("does-not-exist", true)
	require.Error(t, err)
}

func TestReorderGroups_ScopedToView(t *testing.T) {
	svc, emitter, _ := newTestService(t)

	other, err := svc.Create("Other View")
	require.NoError(t, err)

	a, err := svc.CreateGroup(config.DefaultViewID, "A")
	require.NoError(t, err)
	b, err := svc.CreateGroup(config.DefaultViewID, "B")
	require.NoError(t, err)
	otherGroup, err := svc.CreateGroup(other.ID, "Other")
	require.NoError(t, err)

	err = svc.ReorderGroups(config.DefaultViewID, []string{b.ID, a.ID})
	require.NoError(t, err)

	views, err := svc.List()
	require.NoError(t, err)

	var defaultView, otherView ViewDTO
	for _, v := range views {
		switch v.ID {
		case config.DefaultViewID:
			defaultView = v
		case other.ID:
			otherView = v
		}
	}
	require.Equal(t, b.ID, defaultView.Groups[0].ID)
	require.Equal(t, a.ID, defaultView.Groups[1].ID)
	require.Len(t, otherView.Groups, 1)
	require.Equal(t, otherGroup.ID, otherView.Groups[0].ID)
	require.Equal(t, 0, otherView.Groups[0].Position) // untouched by the default-view reorder

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
	payload, ok := last.data.(GroupChangedDTO)
	require.True(t, ok)
	require.Equal(t, config.DefaultViewID, payload.ViewID)
}

func TestMoveToGroup_ClearsPriorMembershipWithinSameView(t *testing.T) {
	svc, emitter, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{Title: "s", FolderPath: "/tmp/s", Status: config.StatusRunning}
	require.NoError(t, sessionDAO.Create(ctx, session))

	g1, err := svc.CreateGroup(config.DefaultViewID, "G1")
	require.NoError(t, err)
	g2, err := svc.CreateGroup(config.DefaultViewID, "G2")
	require.NoError(t, err)

	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, g1.ID))
	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, g2.ID))

	views, err := svc.List()
	require.NoError(t, err)

	var got1, got2 []string
	for _, g := range views[0].Groups {
		if g.ID == g1.ID {
			got1 = g.Members
		}
		if g.ID == g2.ID {
			got2 = g.Members
		}
	}
	require.Empty(t, got1)
	require.Equal(t, []string{session.FolderPath}, got2)

	last := emitter.last()
	require.Equal(t, config.EventGroupChanged, last.name)
}

func TestMoveToGroup_EmptyDestinationMovesToUngrouped(t *testing.T) {
	svc, _, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{Title: "s", FolderPath: "/tmp/s", Status: config.StatusRunning}
	require.NoError(t, sessionDAO.Create(ctx, session))

	g, err := svc.CreateGroup(config.DefaultViewID, "G")
	require.NoError(t, err)
	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, g.ID))
	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, ""))

	views, err := svc.List()
	require.NoError(t, err)
	require.Empty(t, views[0].Groups[0].Members)
}

func TestMoveToGroup_ScopedToView_SameSessionIndependentInEachView(t *testing.T) {
	svc, _, sessionDAO := newTestService(t)
	ctx := context.Background()

	session := &store.Session{Title: "s", FolderPath: "/tmp/s", Status: config.StatusRunning}
	require.NoError(t, sessionDAO.Create(ctx, session))

	other, err := svc.Create("Other View")
	require.NoError(t, err)

	gDefault, err := svc.CreateGroup(config.DefaultViewID, "GD")
	require.NoError(t, err)
	gOther, err := svc.CreateGroup(other.ID, "GO")
	require.NoError(t, err)

	require.NoError(t, svc.MoveToGroup(config.DefaultViewID, session.FolderPath, gDefault.ID))
	require.NoError(t, svc.MoveToGroup(other.ID, session.FolderPath, gOther.ID))

	views, err := svc.List()
	require.NoError(t, err)

	for _, v := range views {
		if v.ID == config.DefaultViewID {
			require.Equal(t, []string{session.FolderPath}, v.Groups[0].Members)
		}
		if v.ID == other.ID {
			require.Equal(t, []string{session.FolderPath}, v.Groups[0].Members)
		}
	}
}

// --- T36 tester addition ---
//
// TestMoveToGroup_ScopedToView_SameSessionIndependentInEachView (above)
// already proves custom-group MEMBERSHIP doesn't leak between Views. But
// story 9's AC is broader than membership alone: "Views own their own
// groups, layout, filters, and sorting independently of other Views." No
// existing test set DIFFERENT layout/grouping/sort/filters on two Views
// simultaneously and asserted neither bled into the other — this closes
// that gap in the same in-memory-DB, same-process style as this file's
// other tests (the cross-restart angle is covered separately by
// restart_integration_test.go).
func TestViews_LayoutGroupingSortFiltersFullyIndependentAcrossViews(t *testing.T) {
	svc, _, _ := newTestService(t)

	other, err := svc.Create("Frontend")
	require.NoError(t, err)

	const defaultLayout = `[{"i":"session-a","x":0,"y":0,"w":1,"h":1}]`
	const otherLayout = `[{"i":"session-b","x":3,"y":3,"w":2,"h":2}]`
	const defaultFilters = `{"status":["running"]}`
	const otherFilters = `{"profile":["personal"]}`

	require.NoError(t, svc.UpdateLayout(config.DefaultViewID, defaultLayout))
	require.NoError(t, svc.UpdateLayout(other.ID, otherLayout))
	require.NoError(t, svc.UpdateGrouping(config.DefaultViewID, config.GroupingModeStatus))
	require.NoError(t, svc.UpdateGrouping(other.ID, config.GroupingModeProfile))
	require.NoError(t, svc.UpdateSort(config.DefaultViewID, config.SortModeName))
	require.NoError(t, svc.UpdateSort(other.ID, config.SortModeDuration))
	require.NoError(t, svc.UpdateFilters(config.DefaultViewID, defaultFilters))
	require.NoError(t, svc.UpdateFilters(other.ID, otherFilters))

	views, err := svc.List()
	require.NoError(t, err)
	require.Len(t, views, 2)

	var defaultView, otherView ViewDTO
	for _, v := range views {
		switch v.ID {
		case config.DefaultViewID:
			defaultView = v
		case other.ID:
			otherView = v
		}
	}

	require.Equal(t, defaultLayout, defaultView.LayoutJSON)
	require.Equal(t, otherLayout, otherView.LayoutJSON)
	require.NotEqual(t, defaultView.LayoutJSON, otherView.LayoutJSON)

	require.Equal(t, config.GroupingModeStatus, defaultView.GroupingMode)
	require.Equal(t, config.GroupingModeProfile, otherView.GroupingMode)

	require.Equal(t, config.SortModeName, defaultView.SortMode)
	require.Equal(t, config.SortModeDuration, otherView.SortMode)

	require.Equal(t, defaultFilters, defaultView.FiltersJSON)
	require.Equal(t, otherFilters, otherView.FiltersJSON)

	// Custom groups follow the same rule: a group created in one View must
	// never appear in the other's Groups list.
	g, err := svc.CreateGroup(other.ID, "Only in Frontend")
	require.NoError(t, err)

	views, err = svc.List()
	require.NoError(t, err)
	for _, v := range views {
		if v.ID == config.DefaultViewID {
			require.Empty(t, v.Groups, "a group created in the OTHER View must not appear here")
		}
		if v.ID == other.ID {
			require.Len(t, v.Groups, 1)
			require.Equal(t, g.ID, v.Groups[0].ID)
		}
	}
}
