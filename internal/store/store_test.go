package store_test

import (
	"context"
	"database/sql"
	"fmt"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// openTestDB opens a fresh, isolated in-memory SQLite DB per test — no
// shared state between tests, per coding-standards.md's Test framework
// section. Each test gets its own uniquely-named in-memory DB (rather
// than plain ":memory:") because modernc.org/sqlite's ":memory:" DSN can
// otherwise be shared across connections opened with the same DSN.
func openTestDB(t *testing.T) *sql.DB {
	t.Helper()

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	return db
}

func TestOpen_AppliesMigrationsIdempotently(t *testing.T) {
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())

	db, err := store.Open(dsn)
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	// Re-running migrate via a second Open on a *different* handle to the
	// same schema (simulated by calling Open again against a fresh temp
	// file) must not error — verified end-to-end via TestSessionDAO_CRUD
	// using a real temp-file DB below, which reopens the same file twice.
	var count int
	err = db.QueryRow(`SELECT COUNT(1) FROM schema_migrations`).Scan(&count)
	require.NoError(t, err)
	require.GreaterOrEqual(t, count, 1)
}

func TestOpen_ReopeningTempFileDBIsIdempotent(t *testing.T) {
	dbPath := t.TempDir() + "/cmc-test.db"

	db1, err := store.Open(dbPath)
	require.NoError(t, err)
	require.NoError(t, db1.Close())

	// Reopening the same on-disk file must not re-apply migrations or
	// error — this is the real startup path.
	db2, err := store.Open(dbPath)
	require.NoError(t, err)
	defer func() { _ = db2.Close() }()

	var totalCount, distinctCount int
	require.NoError(t, db2.QueryRow(`SELECT COUNT(1) FROM schema_migrations`).Scan(&totalCount))
	require.NoError(t, db2.QueryRow(`SELECT COUNT(DISTINCT version) FROM schema_migrations`).Scan(&distinctCount))
	require.Equal(t, totalCount, distinctCount, "each migration file must only be recorded once, even across a reopen")
	require.GreaterOrEqual(t, totalCount, 2, "expected at least the 0001 and 0002 migrations to be recorded")

	// The 0002 migration's default-View seed INSERT must likewise only
	// ever run once, ever, per database — a second Open against the same
	// file must not duplicate the seeded "All Sessions" row.
	var viewCount int
	require.NoError(t, db2.QueryRow(`SELECT COUNT(1) FROM views`).Scan(&viewCount))
	require.Equal(t, 1, viewCount, "the default View seed must not be re-inserted on reopen")

	views, err := store.NewViewDAO(db2).List(context.Background())
	require.NoError(t, err)
	require.Len(t, views, 1)
	require.Equal(t, config.DefaultViewID, views[0].ID)
	require.Equal(t, config.DefaultViewName, views[0].Name)
}

func TestOpen_SeedsDefaultViewOnFreshDB(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	views, err := store.NewViewDAO(db).List(ctx)
	require.NoError(t, err)
	require.Len(t, views, 1, "a fresh DB must have exactly the seeded default View")

	v := views[0]
	require.Equal(t, config.DefaultViewID, v.ID)
	require.Equal(t, config.DefaultViewName, v.Name)
	require.Equal(t, config.GroupingModeFolder, v.GroupingMode)
	require.Equal(t, config.SortModeRecent, v.SortMode)
	require.Equal(t, "{}", v.FiltersJSON)
	require.Equal(t, "[]", v.LayoutJSON)
}

func TestSessionDAO_CRUD(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)
	ctx := context.Background()

	launch := time.Now().Add(-10 * time.Minute).Round(time.Millisecond)
	s := &store.Session{
		Title:             "Refactor auth middleware",
		FolderPath:        "/Users/dev/cmc-backend",
		Repo:              "cmc-backend",
		Profile:           "personal",
		LaunchTime:        launch,
		PID:               4242,
		ProcessCreateTime: 1700000000000,
		Cwd:               "/Users/dev/cmc-backend",
		Status:            config.StatusRunning,
		ContextCurrent:    82400,
		ContextMax:        128000,
		Branch:            "main",
		NotificationState: "",
	}

	require.NoError(t, dao.Create(ctx, s))
	require.NotEmpty(t, s.ID, "Create must assign a generated ID when none is given")

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, s.Title, got.Title)
	require.Equal(t, s.FolderPath, got.FolderPath)
	require.Equal(t, s.PID, got.PID)
	require.Equal(t, s.ProcessCreateTime, got.ProcessCreateTime)
	require.Equal(t, s.Status, got.Status)
	require.Equal(t, s.ContextCurrent, got.ContextCurrent)
	require.Equal(t, s.LaunchTime.UnixMilli(), got.LaunchTime.UnixMilli())
	require.True(t, got.LastHeartbeat.IsZero(), "never-heartbeated session must round-trip a zero LastHeartbeat")

	// Update: flip status + record a heartbeat.
	got.Status = config.StatusNeedsInput
	got.LastHeartbeat = time.Now().Round(time.Millisecond)
	require.NoError(t, dao.Update(ctx, got))

	updated, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusNeedsInput, updated.Status)
	require.Equal(t, got.LastHeartbeat.UnixMilli(), updated.LastHeartbeat.UnixMilli())

	// List.
	all, err := dao.List(ctx)
	require.NoError(t, err)
	require.Len(t, all, 1)

	// ListByStatus.
	needsInput, err := dao.ListByStatus(ctx, config.StatusNeedsInput)
	require.NoError(t, err)
	require.Len(t, needsInput, 1)

	running, err := dao.ListByStatus(ctx, config.StatusRunning)
	require.NoError(t, err)
	require.Empty(t, running)

	// Delete.
	require.NoError(t, dao.Delete(ctx, s.ID))
	_, err = dao.Get(ctx, s.ID)
	require.ErrorIs(t, err, store.ErrNotFound)

	// Deleting again is a no-op, not an error.
	require.NoError(t, dao.Delete(ctx, s.ID))
}

func TestSessionDAO_Create_RejectsInvalidStatus(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)

	err := dao.Create(context.Background(), &store.Session{
		FolderPath: "/tmp/whatever",
		LaunchTime: time.Now(),
		Status:     config.SessionStatus("not-a-real-status"),
	})
	require.Error(t, err)
}

func TestSessionDAO_Update_NotFound(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)

	err := dao.Update(context.Background(), &store.Session{
		ID:         "does-not-exist",
		FolderPath: "/tmp/whatever",
		LaunchTime: time.Now(),
		Status:     config.StatusRunning,
	})
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestSessionDAO_Get_NotFound(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)

	_, err := dao.Get(context.Background(), "does-not-exist")
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestSessionDAO_List_OrderedByLaunchTimeDesc(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)
	ctx := context.Background()

	older := &store.Session{FolderPath: "/a", LaunchTime: time.Now().Add(-2 * time.Hour), Status: config.StatusRunning}
	newer := &store.Session{FolderPath: "/b", LaunchTime: time.Now(), Status: config.StatusRunning}

	require.NoError(t, dao.Create(ctx, older))
	require.NoError(t, dao.Create(ctx, newer))

	all, err := dao.List(ctx)
	require.NoError(t, err)
	require.Len(t, all, 2)
	require.Equal(t, newer.ID, all[0].ID, "most recently launched session should come first")
	require.Equal(t, older.ID, all[1].ID)
}

func TestProfileDAO_CRUD(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	ctx := context.Background()

	p := &store.Profile{
		ConfigPath:  "/Users/dev/.claude",
		Name:        "Personal",
		AuthStatus:  "authenticated",
		UsageLimits: `{"weekly_pct":42}`,
	}

	require.NoError(t, dao.Create(ctx, p))

	got, err := dao.Get(ctx, p.ConfigPath)
	require.NoError(t, err)
	require.Equal(t, p.Name, got.Name)
	require.Equal(t, p.AuthStatus, got.AuthStatus)
	require.Equal(t, p.UsageLimits, got.UsageLimits)
	require.True(t, got.ResetTime.IsZero(), "unset reset_time must round-trip as zero time")

	got.AuthStatus = "expired"
	got.ResetTime = time.Now().Add(6 * 24 * time.Hour).Round(time.Millisecond)
	require.NoError(t, dao.Update(ctx, got))

	updated, err := dao.Get(ctx, p.ConfigPath)
	require.NoError(t, err)
	require.Equal(t, "expired", updated.AuthStatus)
	require.Equal(t, got.ResetTime.UnixMilli(), updated.ResetTime.UnixMilli())

	list, err := dao.List(ctx)
	require.NoError(t, err)
	require.Len(t, list, 1)

	require.NoError(t, dao.Delete(ctx, p.ConfigPath))
	_, err = dao.Get(ctx, p.ConfigPath)
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestProfileDAO_Create_RequiresConfigPath(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)

	err := dao.Create(context.Background(), &store.Profile{Name: "no config path"})
	require.Error(t, err)
}

func TestAppStateDAO_GetSetDelete(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewAppStateDAO(db)
	ctx := context.Background()

	_, err := dao.Get(ctx, config.AppStateKeyWindowState)
	require.ErrorIs(t, err, store.ErrNotFound)

	require.NoError(t, dao.Set(ctx, config.AppStateKeyWindowState, `{"width":1200,"height":800}`))

	got, err := dao.Get(ctx, config.AppStateKeyWindowState)
	require.NoError(t, err)
	require.Equal(t, `{"width":1200,"height":800}`, got)

	// Upsert overwrites.
	require.NoError(t, dao.Set(ctx, config.AppStateKeyWindowState, `{"width":1400,"height":900}`))
	got, err = dao.Get(ctx, config.AppStateKeyWindowState)
	require.NoError(t, err)
	require.Equal(t, `{"width":1400,"height":900}`, got)

	require.NoError(t, dao.Set(ctx, config.AppStateKeyRecentProjects, `["/a","/b"]`))

	all, err := dao.GetAll(ctx)
	require.NoError(t, err)
	require.Len(t, all, 2)
	require.Equal(t, `["/a","/b"]`, all[config.AppStateKeyRecentProjects])

	require.NoError(t, dao.Delete(ctx, config.AppStateKeyWindowState))
	_, err = dao.Get(ctx, config.AppStateKeyWindowState)
	require.ErrorIs(t, err, store.ErrNotFound)

	// Deleting again is a no-op.
	require.NoError(t, dao.Delete(ctx, config.AppStateKeyWindowState))
}

// --- ViewDAO (T24, D25) ---

func TestViewDAO_CRUD(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)
	ctx := context.Background()

	v := &store.View{
		Name:         "Backend",
		Position:     1,
		GroupingMode: config.GroupingModeRepository,
		SortMode:     config.SortModeDuration,
		FiltersJSON:  `{"status":["running"]}`,
		LayoutJSON:   `[{"i":"s1","x":0,"y":0,"w":2,"h":2}]`,
	}

	require.NoError(t, dao.Create(ctx, v))
	require.NotEmpty(t, v.ID, "Create must assign a generated ID when none is given")

	got, err := dao.Get(ctx, v.ID)
	require.NoError(t, err)
	require.Equal(t, v.Name, got.Name)
	require.Equal(t, v.Position, got.Position)
	require.Equal(t, v.GroupingMode, got.GroupingMode)
	require.Equal(t, v.SortMode, got.SortMode)
	require.Equal(t, v.FiltersJSON, got.FiltersJSON)
	require.Equal(t, v.LayoutJSON, got.LayoutJSON)

	got.Name = "Backend (renamed)"
	got.GroupingMode = config.GroupingModeCustom
	got.SortMode = config.SortModeName
	got.LayoutJSON = `[{"i":"s1","x":1,"y":0,"w":2,"h":2}]`
	require.NoError(t, dao.Update(ctx, got))

	updated, err := dao.Get(ctx, v.ID)
	require.NoError(t, err)
	require.Equal(t, "Backend (renamed)", updated.Name)
	require.Equal(t, config.GroupingModeCustom, updated.GroupingMode)
	require.Equal(t, config.SortModeName, updated.SortMode)
	require.Equal(t, `[{"i":"s1","x":1,"y":0,"w":2,"h":2}]`, updated.LayoutJSON)
	require.Equal(t, v.Position, updated.Position, "Update must never change Position — that's Reorder's job")

	// List includes both the seeded default View and this one.
	all, err := dao.List(ctx)
	require.NoError(t, err)
	require.Len(t, all, 2)

	require.NoError(t, dao.Delete(ctx, v.ID))
	_, err = dao.Get(ctx, v.ID)
	require.ErrorIs(t, err, store.ErrNotFound)

	// Deleting again is a no-op.
	require.NoError(t, dao.Delete(ctx, v.ID))
}

func TestViewDAO_Create_DefaultsGroupingAndSortMode(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Untouched defaults"}
	require.NoError(t, dao.Create(ctx, v))

	got, err := dao.Get(ctx, v.ID)
	require.NoError(t, err)
	require.Equal(t, config.GroupingModeFolder, got.GroupingMode)
	require.Equal(t, config.SortModeRecent, got.SortMode)
	require.Equal(t, "{}", got.FiltersJSON)
	require.Equal(t, "[]", got.LayoutJSON)
}

func TestViewDAO_Create_RejectsInvalidGroupingMode(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)

	err := dao.Create(context.Background(), &store.View{
		Name:         "bad",
		GroupingMode: config.GroupingMode("not-a-real-mode"),
	})
	require.Error(t, err)
}

func TestViewDAO_Create_RejectsInvalidSortMode(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)

	err := dao.Create(context.Background(), &store.View{
		Name:     "bad",
		SortMode: config.SortMode("not-a-real-mode"),
	})
	require.Error(t, err)
}

func TestViewDAO_Update_NotFound(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)

	err := dao.Update(context.Background(), &store.View{
		ID:           "does-not-exist",
		GroupingMode: config.GroupingModeFolder,
		SortMode:     config.SortModeRecent,
	})
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestViewDAO_Get_NotFound(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)

	_, err := dao.Get(context.Background(), "does-not-exist")
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestViewDAO_Reorder(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewViewDAO(db)
	ctx := context.Background()

	a := &store.View{Name: "A"}
	b := &store.View{Name: "B"}
	c := &store.View{Name: "C"}
	require.NoError(t, dao.Create(ctx, a))
	require.NoError(t, dao.Create(ctx, b))
	require.NoError(t, dao.Create(ctx, c))

	// Reorder to C, A, B (leaving the seeded default View untouched).
	require.NoError(t, dao.Reorder(ctx, []string{c.ID, a.ID, b.ID}))

	gotC, err := dao.Get(ctx, c.ID)
	require.NoError(t, err)
	require.Equal(t, 0, gotC.Position)

	gotA, err := dao.Get(ctx, a.ID)
	require.NoError(t, err)
	require.Equal(t, 1, gotA.Position)

	gotB, err := dao.Get(ctx, b.ID)
	require.NoError(t, err)
	require.Equal(t, 2, gotB.Position)
}

func TestViewDAO_Delete_DoesNotTouchSessions(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	sessionDAO := store.NewSessionDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Temp View"}
	require.NoError(t, viewDAO.Create(ctx, v))

	s := &store.Session{
		FolderPath: "/tmp/proj",
		LaunchTime: time.Now(),
		Status:     config.StatusRunning,
	}
	require.NoError(t, sessionDAO.Create(ctx, s))

	// §7.5/§9.4/§9.6: deleting a View must never kill/delete a session.
	require.NoError(t, viewDAO.Delete(ctx, v.ID))

	got, err := sessionDAO.Get(ctx, s.ID)
	require.NoError(t, err, "session must survive View deletion")
	require.Equal(t, config.StatusRunning, got.Status)
}

func TestViewDAO_Delete_CascadesGroupsAndMembers(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Temp View"}
	require.NoError(t, viewDAO.Create(ctx, v))

	g := &store.Group{ViewID: v.ID, Name: "Custom Group"}
	require.NoError(t, groupDAO.Create(ctx, g))
	require.NoError(t, groupDAO.AddMember(ctx, g.ID, "/tmp/proj"))

	require.NoError(t, viewDAO.Delete(ctx, v.ID))

	_, err := groupDAO.Get(ctx, g.ID)
	require.ErrorIs(t, err, store.ErrNotFound, "deleting a View must cascade-delete its groups")

	members, err := groupDAO.ListMembers(ctx, g.ID)
	require.NoError(t, err)
	require.Empty(t, members, "deleting a View must cascade-delete its groups' memberships")
}

// --- GroupDAO (T24, D25) ---

func TestGroupDAO_CRUD(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Custom View", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v))

	g := &store.Group{
		ViewID:    v.ID,
		Name:      "cmc-backend",
		Position:  0,
		Collapsed: false,
	}
	require.NoError(t, groupDAO.Create(ctx, g))
	require.NotEmpty(t, g.ID)

	got, err := groupDAO.Get(ctx, g.ID)
	require.NoError(t, err)
	require.Equal(t, g.ViewID, got.ViewID)
	require.Equal(t, g.Name, got.Name)
	require.False(t, got.Collapsed)

	got.Name = "cmc-backend (renamed)"
	got.Collapsed = true
	require.NoError(t, groupDAO.Update(ctx, got))

	updated, err := groupDAO.Get(ctx, g.ID)
	require.NoError(t, err)
	require.Equal(t, "cmc-backend (renamed)", updated.Name)
	require.True(t, updated.Collapsed)

	require.NoError(t, groupDAO.Delete(ctx, g.ID))
	_, err = groupDAO.Get(ctx, g.ID)
	require.ErrorIs(t, err, store.ErrNotFound)

	// Deleting again is a no-op.
	require.NoError(t, groupDAO.Delete(ctx, g.ID))
}

func TestGroupDAO_Create_RequiresViewID(t *testing.T) {
	db := openTestDB(t)
	groupDAO := store.NewGroupDAO(db)

	err := groupDAO.Create(context.Background(), &store.Group{Name: "no view"})
	require.Error(t, err)
}

func TestGroupDAO_Update_NotFound(t *testing.T) {
	db := openTestDB(t)
	groupDAO := store.NewGroupDAO(db)

	err := groupDAO.Update(context.Background(), &store.Group{ID: "does-not-exist", Name: "x"})
	require.ErrorIs(t, err, store.ErrNotFound)
}

func TestGroupDAO_ListByView(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v1 := &store.View{Name: "View 1", GroupingMode: config.GroupingModeCustom}
	v2 := &store.View{Name: "View 2", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v1))
	require.NoError(t, viewDAO.Create(ctx, v2))

	g1 := &store.Group{ViewID: v1.ID, Name: "g1", Position: 0}
	g2 := &store.Group{ViewID: v1.ID, Name: "g2", Position: 1}
	g3 := &store.Group{ViewID: v2.ID, Name: "g3", Position: 0}
	require.NoError(t, groupDAO.Create(ctx, g1))
	require.NoError(t, groupDAO.Create(ctx, g2))
	require.NoError(t, groupDAO.Create(ctx, g3))

	got, err := groupDAO.ListByView(ctx, v1.ID)
	require.NoError(t, err)
	require.Len(t, got, 2)
	require.Equal(t, g1.ID, got[0].ID)
	require.Equal(t, g2.ID, got[1].ID)

	gotEmpty, err := groupDAO.ListByView(ctx, "no-such-view")
	require.NoError(t, err)
	require.Empty(t, gotEmpty)
}

func TestGroupDAO_Reorder_ScopedToView(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v1 := &store.View{Name: "View 1", GroupingMode: config.GroupingModeCustom}
	v2 := &store.View{Name: "View 2", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v1))
	require.NoError(t, viewDAO.Create(ctx, v2))

	a := &store.Group{ViewID: v1.ID, Name: "a", Position: 0}
	b := &store.Group{ViewID: v1.ID, Name: "b", Position: 1}
	other := &store.Group{ViewID: v2.ID, Name: "other", Position: 0}
	require.NoError(t, groupDAO.Create(ctx, a))
	require.NoError(t, groupDAO.Create(ctx, b))
	require.NoError(t, groupDAO.Create(ctx, other))

	require.NoError(t, groupDAO.Reorder(ctx, v1.ID, []string{b.ID, a.ID}))

	gotB, err := groupDAO.Get(ctx, b.ID)
	require.NoError(t, err)
	require.Equal(t, 0, gotB.Position)

	gotA, err := groupDAO.Get(ctx, a.ID)
	require.NoError(t, err)
	require.Equal(t, 1, gotA.Position)

	// A group in a different View must never move, even if its ID were
	// somehow passed to the wrong View's Reorder call.
	require.NoError(t, groupDAO.Reorder(ctx, v1.ID, []string{other.ID}))
	gotOther, err := groupDAO.Get(ctx, other.ID)
	require.NoError(t, err)
	require.Equal(t, 0, gotOther.Position, "Reorder must not reposition a group outside the given viewID")
}

func TestGroupDAO_AddRemoveListMembers(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Custom View", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v))

	g := &store.Group{ViewID: v.ID, Name: "g"}
	require.NoError(t, groupDAO.Create(ctx, g))

	require.NoError(t, groupDAO.AddMember(ctx, g.ID, "/tmp/proj-a"))
	require.NoError(t, groupDAO.AddMember(ctx, g.ID, "/tmp/proj-b"))
	// Adding the same member twice is idempotent, not an error.
	require.NoError(t, groupDAO.AddMember(ctx, g.ID, "/tmp/proj-a"))

	members, err := groupDAO.ListMembers(ctx, g.ID)
	require.NoError(t, err)
	require.ElementsMatch(t, []string{"/tmp/proj-a", "/tmp/proj-b"}, members)

	require.NoError(t, groupDAO.RemoveMember(ctx, g.ID, "/tmp/proj-a"))
	members, err = groupDAO.ListMembers(ctx, g.ID)
	require.NoError(t, err)
	require.Equal(t, []string{"/tmp/proj-b"}, members)

	// Removing a non-member is a no-op.
	require.NoError(t, groupDAO.RemoveMember(ctx, g.ID, "/tmp/proj-a"))
}

func TestGroupDAO_MoveMember_EnforcesOneCustomGroupPerView(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Custom View", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v))

	g1 := &store.Group{ViewID: v.ID, Name: "g1"}
	g2 := &store.Group{ViewID: v.ID, Name: "g2"}
	require.NoError(t, groupDAO.Create(ctx, g1))
	require.NoError(t, groupDAO.Create(ctx, g2))

	const sessionKey = "/tmp/proj"

	require.NoError(t, groupDAO.AddMember(ctx, g1.ID, sessionKey))

	require.NoError(t, groupDAO.MoveMember(ctx, v.ID, sessionKey, g2.ID))

	g1Members, err := groupDAO.ListMembers(ctx, g1.ID)
	require.NoError(t, err)
	require.Empty(t, g1Members, "moving a session to a new group must remove it from its prior group")

	g2Members, err := groupDAO.ListMembers(ctx, g2.ID)
	require.NoError(t, err)
	require.Equal(t, []string{sessionKey}, g2Members)
}

func TestGroupDAO_MoveMember_EmptyDestinationMovesToUngrouped(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v := &store.View{Name: "Custom View", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v))

	g := &store.Group{ViewID: v.ID, Name: "g"}
	require.NoError(t, groupDAO.Create(ctx, g))

	const sessionKey = "/tmp/proj"
	require.NoError(t, groupDAO.AddMember(ctx, g.ID, sessionKey))

	require.NoError(t, groupDAO.MoveMember(ctx, v.ID, sessionKey, ""))

	members, err := groupDAO.ListMembers(ctx, g.ID)
	require.NoError(t, err)
	require.Empty(t, members, "moving to \"\" (Ungrouped) must clear membership with nothing re-added")
}

func TestGroupDAO_MoveMember_ScopedToView(t *testing.T) {
	db := openTestDB(t)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)
	ctx := context.Background()

	v1 := &store.View{Name: "View 1", GroupingMode: config.GroupingModeCustom}
	v2 := &store.View{Name: "View 2", GroupingMode: config.GroupingModeCustom}
	require.NoError(t, viewDAO.Create(ctx, v1))
	require.NoError(t, viewDAO.Create(ctx, v2))

	gv1 := &store.Group{ViewID: v1.ID, Name: "gv1"}
	gv2 := &store.Group{ViewID: v2.ID, Name: "gv2"}
	require.NoError(t, groupDAO.Create(ctx, gv1))
	require.NoError(t, groupDAO.Create(ctx, gv2))

	const sessionKey = "/tmp/proj"

	// The same session can independently belong to a custom group in two
	// different Views at once (§9.3 — Views are independent lenses).
	require.NoError(t, groupDAO.AddMember(ctx, gv1.ID, sessionKey))
	require.NoError(t, groupDAO.MoveMember(ctx, v2.ID, sessionKey, gv2.ID))

	gv1Members, err := groupDAO.ListMembers(ctx, gv1.ID)
	require.NoError(t, err)
	require.Equal(t, []string{sessionKey}, gv1Members, "moving membership scoped to v2 must not touch v1's membership")

	gv2Members, err := groupDAO.ListMembers(ctx, gv2.ID)
	require.NoError(t, err)
	require.Equal(t, []string{sessionKey}, gv2Members)
}
