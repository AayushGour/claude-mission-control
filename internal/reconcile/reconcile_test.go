package reconcile

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// --- fakes: the injected liveness + event boundaries, no real OS process,
// no real Wails runtime (coding-standards.md Test framework: "reconcile
// logic must have tests that don't depend on a real claude binary" — and,
// here, not on a real OS process either). Mirrors internal/session's own
// fakePtyFactory/fakeEmitter pattern. ---

// fakeChecker is a fake livenessChecker. pids maps a PID to a
// (createTime, alive) pair; a PID absent from the map behaves as "not
// alive" (matches gopsutilChecker's behavior for a PID that doesn't
// exist).
type fakeChecker struct {
	mu   sync.Mutex
	pids map[int32]checkResult
}

type checkResult struct {
	createTime int64
	alive      bool
}

func newFakeChecker() *fakeChecker {
	return &fakeChecker{pids: make(map[int32]checkResult)}
}

func (f *fakeChecker) set(pid int32, createTime int64, alive bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.pids[pid] = checkResult{createTime: createTime, alive: alive}
}

func (f *fakeChecker) Check(pid int32) (int64, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	r, ok := f.pids[pid]
	if !ok {
		return 0, false
	}
	return r.createTime, r.alive
}

// fakeEmitter is a fake eventEmitter — required because the real
// runtime.EventsEmit calls log.Fatalf/os.Exit against a non-Wails
// context (see emitter.go's doc comment), which would kill the test
// binary outright, not just fail an assertion.
type fakeEmitter struct {
	mu     sync.Mutex
	events []emittedEvent
}

type emittedEvent struct {
	name string
	data []interface{}
}

func (f *fakeEmitter) Emit(_ context.Context, name string, data ...interface{}) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.events = append(f.events, emittedEvent{name: name, data: data})
}

func (f *fakeEmitter) snapshot() []emittedEvent {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]emittedEvent, len(f.events))
	copy(out, f.events)
	return out
}

func (f *fakeEmitter) countByName(name string) int {
	n := 0
	for _, e := range f.snapshot() {
		if e.name == name {
			n++
		}
	}
	return n
}

// --- test setup helpers ---

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func newTestReconciler(t *testing.T) (*Reconciler, *store.SessionDAO, *fakeChecker, *fakeEmitter) {
	t.Helper()
	dao := store.NewSessionDAO(openTestDB(t))
	checker := newFakeChecker()
	emitter := &fakeEmitter{}
	return newReconciler(dao, checker, emitter), dao, checker, emitter
}

// runningSession builds+persists a status=running session row with the
// given PID/process_create_time/last_heartbeat, mirroring what
// internal/session.Launch would have persisted before a crash.
func runningSession(t *testing.T, dao *store.SessionDAO, pid int32, createTime int64, lastHeartbeat time.Time) *store.Session {
	t.Helper()
	s := &store.Session{
		Title:             "Untitled session — myrepo",
		FolderPath:        "/tmp/myrepo",
		Profile:           "default",
		LaunchTime:        lastHeartbeat.Add(-time.Hour),
		PID:               pid,
		ProcessCreateTime: createTime,
		Cwd:               "/tmp/myrepo",
		Status:            config.StatusRunning,
		LastHeartbeat:     lastHeartbeat,
	}
	require.NoError(t, dao.Create(context.Background(), s))
	return s
}

// --- Run: alive + matching create-time -> orphaned (badge, no kill) ---

func TestRun_AliveMatchingCreateTime_MarksOrphanedNotCrashed(t *testing.T) {
	r, dao, checker, emitter := newTestReconciler(t)
	ctx := context.Background()

	hb := time.Now().Add(-time.Minute)
	s := runningSession(t, dao, 4242, 1_700_000_000_000, hb)
	checker.set(4242, 1_700_000_000_000, true)

	res, err := r.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 1, Crashed: 0}, res)

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusJustLaunched, got.Status)
	// Never touches last_heartbeat for the orphan path.
	require.WithinDuration(t, hb, got.LastHeartbeat, time.Millisecond)

	require.Equal(t, 1, emitter.countByName(config.EventSessionDiscovered))
	require.Equal(t, 0, emitter.countByName(config.EventSessionEnded))
	require.Equal(t, 0, emitter.countByName(config.EventSessionChanged))
}

// --- Run: dead PID -> crashed ---

func TestRun_DeadPID_MarksCrashed(t *testing.T) {
	r, dao, _, emitter := newTestReconciler(t)
	ctx := context.Background()

	hb := time.Now().Add(-5 * time.Minute)
	s := runningSession(t, dao, 5150, 1_700_000_000_000, hb)
	// No checker.set call: PID 5150 is absent from the fake's map, i.e.
	// "not alive" — matches gopsutilChecker's real behavior for a PID
	// that no longer exists.

	res, err := r.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 0, Crashed: 1}, res)

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusCrashed, got.Status)
	// last_heartbeat is preserved as the approximate end time (D7) — not
	// overwritten to "now".
	require.WithinDuration(t, hb, got.LastHeartbeat, time.Millisecond)

	require.Equal(t, 1, emitter.countByName(config.EventSessionChanged))
	require.Equal(t, 1, emitter.countByName(config.EventSessionEnded))
	require.Equal(t, 0, emitter.countByName(config.EventSessionDiscovered))
}

// --- Run: alive but PID reused (create-time mismatch) -> crashed, not
// falsely treated as alive ---

func TestRun_AlivePIDReused_MarksCrashedNotOrphaned(t *testing.T) {
	r, dao, checker, emitter := newTestReconciler(t)
	ctx := context.Background()

	hb := time.Now().Add(-2 * time.Minute)
	s := runningSession(t, dao, 9001, 1_700_000_000_000, hb)
	// A live process now holds PID 9001, but its create-time is
	// different — an unrelated process reused the PID after the original
	// session's process died.
	checker.set(9001, 1_800_000_000_000, true)

	res, err := r.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 0, Crashed: 1}, res)

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusCrashed, got.Status)

	require.Equal(t, 1, emitter.countByName(config.EventSessionChanged))
	require.Equal(t, 1, emitter.countByName(config.EventSessionEnded))
	require.Equal(t, 0, emitter.countByName(config.EventSessionDiscovered))
}

// --- Run: only status=running rows are examined ---

func TestRun_IgnoresNonRunningSessions(t *testing.T) {
	r, dao, _, emitter := newTestReconciler(t)
	ctx := context.Background()

	finished := &store.Session{
		Title:      "already finished",
		FolderPath: "/tmp/other",
		LaunchTime: time.Now().Add(-time.Hour),
		Status:     config.StatusFinished,
	}
	require.NoError(t, dao.Create(ctx, finished))

	res, err := r.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{}, res)
	require.Empty(t, emitter.snapshot())
}

// --- Run: multiple sessions, one failing to reconcile doesn't block the
// rest of the pass ---

func TestRun_MultipleSessions_MixedOutcomes(t *testing.T) {
	r, dao, checker, emitter := newTestReconciler(t)
	ctx := context.Background()

	now := time.Now()
	orphan := runningSession(t, dao, 111, 1_000, now)
	checker.set(111, 1_000, true)

	dead := runningSession(t, dao, 222, 2_000, now)
	_ = dead // absent from checker -> dead

	_ = runningSession(t, dao, 333, 3_000, now) // reused PID -> crashed
	checker.set(333, 9_999, true)

	res, err := r.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 1, Crashed: 2}, res)

	got, err := dao.Get(ctx, orphan.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusJustLaunched, got.Status)

	require.Equal(t, 1, emitter.countByName(config.EventSessionDiscovered))
	require.Equal(t, 2, emitter.countByName(config.EventSessionEnded))
}

// --- Run: no running sessions is a no-op, not an error ---

func TestRun_NoRunningSessions_ReturnsEmptyResult(t *testing.T) {
	r, _, _, emitter := newTestReconciler(t)

	res, err := r.Run(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)
	require.Empty(t, emitter.snapshot())
}

// --- RunInBackground: runs asynchronously and doesn't panic the process
// even if Run itself would (defensive — Run doesn't panic today, but the
// goroutine's recover is required by coding-standards.md regardless). ---

func TestRunInBackground_CompletesAndReconciles(t *testing.T) {
	r, dao, checker, emitter := newTestReconciler(t)
	ctx := context.Background()

	s := runningSession(t, dao, 777, 5_000, time.Now())
	checker.set(777, 5_000, true)

	r.RunInBackground(ctx)

	require.Eventually(t, func() bool {
		return emitter.countByName(config.EventSessionDiscovered) == 1
	}, 2*time.Second, time.Millisecond, "background reconciliation did not complete")

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusJustLaunched, got.Status)
}

// --- MarkEnded: the manual "mark as ended" backend capability for
// orphaned sessions (D7) ---

func TestMarkEnded_TransitionsOrphanToFinished(t *testing.T) {
	r, dao, _, emitter := newTestReconciler(t)
	ctx := context.Background()

	s := &store.Session{
		Title:      "orphaned session",
		FolderPath: "/tmp/myrepo",
		LaunchTime: time.Now().Add(-time.Hour),
		Status:     config.StatusJustLaunched,
	}
	require.NoError(t, dao.Create(ctx, s))

	err := r.MarkEnded(ctx, s.ID)
	require.NoError(t, err)

	got, err := dao.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusFinished, got.Status)

	require.Equal(t, 1, emitter.countByName(config.EventSessionChanged))
	require.Equal(t, 1, emitter.countByName(config.EventSessionEnded))
}

func TestMarkEnded_UnknownID_ReturnsError(t *testing.T) {
	r, _, _, _ := newTestReconciler(t)
	err := r.MarkEnded(context.Background(), "does-not-exist")
	require.Error(t, err)
}
