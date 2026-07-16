package reconcile

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/pty"
	"cmc/internal/session"
	"cmc/internal/store"

	gopsutilprocess "github.com/shirou/gopsutil/v3/process"
	"github.com/stretchr/testify/require"
)

// --- T17 tester (AC5) integration test ---
//
// Exercises the actual restart scenario end to end, not a same-process
// shortcut: a session row is persisted through a real, file-backed (not
// :memory:) SQLite database via internal/store, with the exact fields
// internal/session.SessionService.Launch itself populates (same
// DefaultTitle/ToDTO helpers, same real-OS-process PID + a real
// shirou/gopsutil/v3 process_create_time captured the identical way
// internal/session's defaultPtyFactory does, D14) for a REAL process
// spawned by the REAL internal/pty package (real go-pty, not a fake
// ptyProcess). The first "app instance"'s DB handle is then closed and a
// brand new *sql.DB/SessionDAO/Reconciler trio is opened over the SAME
// DB file -- simulating CMC's own process having fully exited and
// restarted -- and internal/reconcile.Reconciler.Run (this package's
// real, non-test Run, using the real gopsutilChecker, i.e. a genuine
// OS-level PID + process_create_time liveness check) is the only thing
// that can still observe/classify the leftover row.
//
// Contrast with reconcile_test.go's existing table tests, which build
// rows directly with a fake livenessChecker and never leave/reopen a
// real file -- this file adds the "real file DB, real OS process, real
// close+reopen" layer those don't cover.
//
// Deliberately does NOT go through the exported
// internal/session.SessionService.Launch/Close: SessionService's ctx
// field only ever gets a real Wails context via SetContext, called from
// internal/app.App.Startup in production (the frontend cannot reach
// Launch before Startup has run, so this ordering always holds for
// real). A test constructing SessionService directly has no such
// wiring, and empirically (verified while building this test -- see
// notes in the project handoff) ANY termination of a session launched
// through it -- natural exit, explicit Close, or even an unrelated
// process the test binary separately spawns while it's still running --
// reaches SessionService.finalize, which unconditionally calls the
// *real* wailsEventEmitter; Wails' own runtime.EventsEmit responds to a
// non-Wails context with log.Fatalf (os.Exit), taking the whole test
// binary down. That's a real testability gap in SessionService's only
// exported constructor (no way to inject a fake emitter without a live
// Wails runtime) worth a follow-up ticket, but it is not this file's job
// to fix production code -- so the row below is built to be
// field-identical to what Launch produces (verified against
// service.go's Launch and covered independently, with a fake emitter,
// by internal/session/session_test.go's own
// TestLaunch_CreatesRunningSessionAndRegistersIt), using the real
// internal/pty + internal/store + internal/session helper functions
// (DefaultTitle, ToDTO) directly instead.

// realProcess spawns a real, short-lived-or-long-lived OS process via
// internal/pty (real go-pty) and returns its PTY handle plus the exact
// (pid, process_create_time) pair internal/session.Launch would have
// captured for it (D14's convention: shirou/gopsutil/v3,
// process.NewProcess(pid).CreateTime(), read once immediately after
// start).
func realProcess(t *testing.T, dir, sleepArg string) (p *pty.PTY, pid int32, createTime int64) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("spawns a Unix `sleep`/`sh` process directly via internal/pty")
	}

	binDir := t.TempDir()
	script := filepath.Join(binDir, "claude")
	require.NoError(t, os.WriteFile(script, []byte("#!/bin/sh\nsleep "+sleepArg+"\n"), 0o755))
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))

	p, err := pty.New(dir)
	require.NoError(t, err)

	pid = p.Pid()
	require.NotZero(t, pid)

	gproc, err := gopsutilprocess.NewProcess(pid)
	require.NoError(t, err)
	createTime, err = gproc.CreateTime()
	require.NoError(t, err)
	require.NotZero(t, createTime)

	return p, pid, createTime
}

// openFileDB opens a real, file-backed (not :memory:) migrated SQLite DB
// at path -- deliberately not the in-memory DSN the rest of this
// package's tests use, since a genuine "close and reopen" restart
// simulation requires state that actually survives closing the handle.
func openFileDB(t *testing.T, path string) *sql.DB {
	t.Helper()
	db, err := store.Open(path)
	require.NoError(t, err)
	return db
}

// createAsLaunchWould persists a row through the real
// internal/store.SessionDAO with exactly the fields
// internal/session.SessionService.Launch populates for a freshly-started
// session (service.go), reusing Launch's own exported helpers
// (DefaultTitle, and implicitly ToDTO's shape via store.Session's
// fields) so this doesn't drift from the real implementation.
func createAsLaunchWould(t *testing.T, dao *store.SessionDAO, folder string, pid int32, createTime int64) *store.Session {
	t.Helper()
	now := time.Now()
	s := &store.Session{
		Title:             session.DefaultTitle(folder),
		FolderPath:        folder,
		Profile:           "default",
		LaunchTime:        now,
		PID:               pid,
		ProcessCreateTime: createTime,
		Cwd:               folder,
		Status:            config.StatusRunning,
		LastHeartbeat:     now,
	}
	require.NoError(t, dao.Create(context.Background(), s))
	return s
}

// waitForPIDGone polls (bounded) until pid no longer identifies a live
// process, so the "crashed" scenario's restart-time liveness check is
// deterministic rather than racing the child's own exit.
func waitForPIDGone(t *testing.T, pid int32) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		exists, err := gopsutilprocess.PidExists(pid)
		if err == nil && !exists {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("pid %d did not exit within the test's bound", pid)
}

func TestRestartIntegration_AliveOrphan_BadgedJustLaunchedNotKilled(t *testing.T) {
	ctx := context.Background()
	folder := t.TempDir()

	p, pid, createTime := realProcess(t, folder, "30")
	t.Cleanup(func() { _ = p.Close() }) // safe: internal/pty has no Wails/emitter dependency at all (D13)

	dbPath := filepath.Join(t.TempDir(), "cmc.db")

	// --- "First app instance": persists the row a real Launch would
	// have produced, through the real store.SessionDAO, over a real file
	// DB. ---
	db1 := openFileDB(t, dbPath)
	dao1 := store.NewSessionDAO(db1)
	s := createAsLaunchWould(t, dao1, folder, pid, createTime)

	exists, err := gopsutilprocess.PidExists(pid)
	require.NoError(t, err)
	require.True(t, exists, "the real process must actually be alive before simulating the crash/restart")

	// Simulate CMC itself crashing/exiting: close the first DB handle.
	// The child process (still sleeping) is left running, orphaned,
	// exactly like a force-killed CMC leaves its children behind.
	require.NoError(t, db1.Close())

	// --- "Restart": a brand new DB handle + DAO + Reconciler over the
	// SAME on-disk file, exactly as a freshly-started CMC process would
	// construct at startup. Uses the real gopsutilChecker (not a fake) so
	// this is a genuine OS-level liveness check against the real leftover
	// process; only the event emitter is faked (the real Wails emitter
	// would os.Exit outside a live Wails runtime -- see this file's top
	// doc comment). ---
	db2 := openFileDB(t, dbPath)
	t.Cleanup(func() { _ = db2.Close() })
	dao2 := store.NewSessionDAO(db2)
	emitter2 := &fakeEmitter{}
	reconciler2 := newReconciler(dao2, gopsutilChecker{}, emitter2)

	res, err := reconciler2.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 1, Crashed: 0}, res,
		"a still-alive session with a matching (pid, process_create_time) must be classified orphaned across a real restart, not crashed")

	got, err := dao2.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusJustLaunched, got.Status, "orphan must be badged just-launched (D7), never silently dropped")
	require.Equal(t, pid, got.PID, "reconcile must never mutate the identity fields")

	require.Equal(t, 1, emitter2.countByName(config.EventSessionDiscovered))

	// D7: never auto-kill. The process must still be alive after
	// reconciliation.
	exists, err = gopsutilprocess.PidExists(pid)
	require.NoError(t, err)
	require.True(t, exists, "reconcile must NEVER kill an orphaned-but-alive process (D7)")
}

func TestRestartIntegration_DeadPID_MarkedCrashedWithLastHeartbeatAsEndTime(t *testing.T) {
	ctx := context.Background()
	folder := t.TempDir()

	p, pid, createTime := realProcess(t, folder, "0") // exits (almost) immediately

	dbPath := filepath.Join(t.TempDir(), "cmc.db")

	db1 := openFileDB(t, dbPath)
	dao1 := store.NewSessionDAO(db1)
	s := createAsLaunchWould(t, dao1, folder, pid, createTime)
	wantEndTime := s.LastHeartbeat

	require.NoError(t, db1.Close())

	// Let the real process actually finish and reap it (avoids a
	// zombie), then confirm it's actually gone before the restart-time
	// liveness check, so the assertion below isn't racing the child's
	// own exit.
	<-p.Done()
	_ = p.Close()
	waitForPIDGone(t, pid)

	db2 := openFileDB(t, dbPath)
	t.Cleanup(func() { _ = db2.Close() })
	dao2 := store.NewSessionDAO(db2)
	emitter2 := &fakeEmitter{}
	reconciler2 := newReconciler(dao2, gopsutilChecker{}, emitter2)

	res, err := reconciler2.Run(ctx)
	require.NoError(t, err)
	require.Equal(t, Result{Orphaned: 0, Crashed: 1}, res,
		"a session whose process is actually dead after a real restart must be classified crashed")

	got, err := dao2.Get(ctx, s.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusCrashed, got.Status)
	require.WithinDuration(t, wantEndTime, got.LastHeartbeat, time.Millisecond,
		"D7: last_heartbeat must be preserved as the approximate end time, not overwritten")

	require.Equal(t, 1, emitter2.countByName(config.EventSessionChanged))
	require.Equal(t, 1, emitter2.countByName(config.EventSessionEnded))
}
