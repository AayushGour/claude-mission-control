package session

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// testTimeout bounds every channel/poll wait in this file so a regression
// that deadlocks a background goroutine fails the test instead of hanging
// CI forever (mirrors internal/pty's pty_test.go convention).
const testTimeout = 2 * time.Second

// --- fakes: the injected exec + event boundaries, no real process, no
// real Wails runtime ---

type resizeCall struct{ cols, rows int }

// fakeProc is a fake ptyProcess. Tests push "output" onto readable output
// channel via Output() directly (it's just a plain channel), and either
// call Close() (mirroring an explicit SessionService.Close) or
// simulateExit (mirroring the child process dying on its own).
type fakeProc struct {
	mu sync.Mutex

	output   chan []byte
	done     chan struct{}
	doneOnce sync.Once

	writes   [][]byte
	writeErr error

	resizes   []resizeCall
	resizeErr error

	waitErr error

	closeCalls int
	closeErr   error

	pid int32
}

func newFakeProc(pid int32) *fakeProc {
	return &fakeProc{
		output: make(chan []byte, 16),
		done:   make(chan struct{}),
		pid:    pid,
	}
}

func (f *fakeProc) Output() <-chan []byte { return f.output }

func (f *fakeProc) Write(data []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.writeErr != nil {
		return 0, f.writeErr
	}
	f.writes = append(f.writes, append([]byte(nil), data...))
	return len(data), nil
}

func (f *fakeProc) Resize(cols, rows int) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.resizes = append(f.resizes, resizeCall{cols, rows})
	return f.resizeErr
}

func (f *fakeProc) Done() <-chan struct{} { return f.done }

func (f *fakeProc) Err() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.waitErr
}

func (f *fakeProc) Close() error {
	f.mu.Lock()
	f.closeCalls++
	err := f.closeErr
	f.mu.Unlock()
	f.doneOnce.Do(func() {
		close(f.output)
		close(f.done)
	})
	return err
}

func (f *fakeProc) Pid() int32 { return f.pid }

// simulateExit mimics the child process exiting on its own, without
// SessionService.Close ever being called.
func (f *fakeProc) simulateExit(waitErr error) {
	f.mu.Lock()
	f.waitErr = waitErr
	f.mu.Unlock()
	f.doneOnce.Do(func() {
		close(f.output)
		close(f.done)
	})
}

func (f *fakeProc) pushOutput(t *testing.T, chunk string) {
	t.Helper()
	select {
	case f.output <- []byte(chunk):
	case <-time.After(testTimeout):
		t.Fatal("timed out pushing fake output")
	}
}

// fakePtyFactory is a fake ptyFactory. Returns a preconfigured proc/error,
// never touching a real process or the real OS process table.
type fakePtyFactory struct {
	mu sync.Mutex

	proc   ptyProcess
	newErr error
	gotDir string

	createTime int64
}

func (f *fakePtyFactory) New(dir string) (ptyProcess, error) {
	f.mu.Lock()
	f.gotDir = dir
	f.mu.Unlock()
	if f.newErr != nil {
		return nil, f.newErr
	}
	return f.proc, nil
}

func (f *fakePtyFactory) ProcessCreateTime(int32) int64 { return f.createTime }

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

// waitForCount polls (bounded by testTimeout) until at least n events
// named `name` have been recorded.
func (f *fakeEmitter) waitForCount(t *testing.T, name string, n int) {
	t.Helper()
	deadline := time.Now().Add(testTimeout)
	for time.Now().Before(deadline) {
		if f.countByName(name) >= n {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for %d %q event(s), got %d", n, name, f.countByName(name))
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

// newTestService builds a SessionService with fast (millisecond-scale)
// timing knobs so idle/heartbeat behavior can be asserted without
// multi-second real-time waits.
func newTestService(t *testing.T) (*SessionService, *store.SessionDAO, *fakePtyFactory, *fakeEmitter) {
	t.Helper()
	dao := store.NewSessionDAO(openTestDB(t))
	factory := &fakePtyFactory{}
	emitter := &fakeEmitter{}

	svc := newSessionService(dao, factory, emitter)
	svc.heartbeatInterval = 15 * time.Millisecond
	svc.needsInputIdleThreshold = 40 * time.Millisecond
	svc.idleCheckInterval = 5 * time.Millisecond

	return svc, dao, factory, emitter
}

// closeAndWait closes a session and blocks (bounded by testTimeout) until
// its finalize goroutine has actually finished, so a test's t.Cleanup
// doesn't race the DB being closed by a *later*-registered cleanup (e.g.
// openTestDB's) while finalize's async dao.Update is still in flight.
func closeAndWait(t *testing.T, svc *SessionService, emitter *fakeEmitter, ctx context.Context, id string) {
	t.Helper()
	before := emitter.countByName(config.EventSessionEnded)
	_ = svc.Close(id)
	emitter.waitForCount(t, config.EventSessionEnded, before+1)
}

// --- Launch ---

func TestLaunch_CreatesRunningSessionAndRegistersIt(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(4242)
	factory.proc = proc
	factory.createTime = 1_700_000_000_000

	dir := t.TempDir()
	dto, err := svc.Launch(dir, "personal")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	require.NotEmpty(t, dto.ID)
	require.Equal(t, string(config.StatusRunning), dto.Status)
	require.Equal(t, dir, dto.FolderPath)
	require.Contains(t, dto.Title, "Untitled session")
	require.Equal(t, dir, factory.gotDir)

	// Registry (List) reflects it immediately.
	list, err := svc.List()
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, dto, list[0])

	// Persisted row carries the D7 reconciliation fields.
	got, err := dao.Get(ctx, dto.ID)
	require.NoError(t, err)
	require.Equal(t, int32(4242), got.PID)
	require.Equal(t, int64(1_700_000_000_000), got.ProcessCreateTime)
	require.Equal(t, dir, got.Cwd)
	require.Equal(t, config.StatusRunning, got.Status)
	require.False(t, got.LastHeartbeat.IsZero())
}

func TestLaunch_RejectsMissingFolder(t *testing.T) {
	svc, _, _, _ := newTestService(t)

	_, err := svc.Launch("", "default")
	require.Error(t, err)
}

func TestLaunch_RejectsNonExistentFolder(t *testing.T) {
	svc, _, _, _ := newTestService(t)

	_, err := svc.Launch("/definitely/does/not/exist/cmc-test", "default")
	require.Error(t, err)
}

func TestLaunch_RejectsFileNotDirectory(t *testing.T) {
	svc, _, _, _ := newTestService(t)

	file := t.TempDir() + "/not-a-dir.txt"
	require.NoError(t, os.WriteFile(file, []byte("x"), 0o600))

	_, err := svc.Launch(file, "default")
	require.Error(t, err)
}

func TestLaunch_PropagatesPtyStartError(t *testing.T) {
	svc, dao, factory, _ := newTestService(t)
	ctx := context.Background()
	factory.newErr = errors.New("boom")

	_, err := svc.Launch(t.TempDir(), "default")
	require.Error(t, err)

	all, err := dao.List(ctx)
	require.NoError(t, err)
	require.Empty(t, all, "a failed launch must not persist a session row")
}

func TestLaunch_ClosesPtyIfPersistFails(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewSessionDAO(db)
	proc := newFakeProc(1)
	factory := &fakePtyFactory{proc: proc}
	emitter := &fakeEmitter{}
	svc := newSessionService(dao, factory, emitter)

	// Force a persistence failure by closing the underlying DB connection
	// out from under the DAO before Launch runs (SessionDAO has no
	// exported way to force an error otherwise).
	require.NoError(t, db.Close())

	_, err := svc.Launch(t.TempDir(), "default")
	require.Error(t, err)
	require.Equal(t, 1, proc.closeCalls, "the spawned pty must be torn down if persisting the session fails")
}

// --- List ---

func TestList_OrdersMostRecentlyLaunchedFirst(t *testing.T) {
	svc, _, factory, emitter := newTestService(t)
	ctx := context.Background()

	factory.proc = newFakeProc(1)
	older, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, older.ID) })

	time.Sleep(2 * time.Millisecond)

	factory.proc = newFakeProc(2)
	newer, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, newer.ID) })

	list, err := svc.List()
	require.NoError(t, err)
	require.Len(t, list, 2)
	require.Equal(t, newer.ID, list[0].ID)
	require.Equal(t, older.ID, list[1].ID)
}

// --- Write / Resize ---

func TestWrite_ForwardsToProc(t *testing.T) {
	svc, _, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc
	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	require.NoError(t, svc.Write(dto.ID, "ls -la\n"))

	proc.mu.Lock()
	defer proc.mu.Unlock()
	require.Len(t, proc.writes, 1)
	require.Equal(t, "ls -la\n", string(proc.writes[0]))
}

func TestWrite_UnknownSessionReturnsError(t *testing.T) {
	svc, _, _, _ := newTestService(t)
	require.Error(t, svc.Write("does-not-exist", "x"))
}

func TestResize_ForwardsToProc(t *testing.T) {
	svc, _, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc
	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	require.NoError(t, svc.Resize(dto.ID, 120, 40))

	proc.mu.Lock()
	defer proc.mu.Unlock()
	require.Equal(t, []resizeCall{{cols: 120, rows: 40}}, proc.resizes)
}

func TestResize_UnknownSessionReturnsError(t *testing.T) {
	svc, _, _, _ := newTestService(t)
	require.Error(t, svc.Resize("does-not-exist", 80, 24))
}

// --- lifecycle: finished / crashed / close ---

func TestClose_MarksFinishedNotCrashed(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	// Simulate what killing a process via Close typically looks like:
	// Wait() returns a non-nil "killed" error even though this was
	// intentional, not a crash.
	proc.waitErr = errors.New("signal: killed")
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)

	require.NoError(t, svc.Close(dto.ID))

	emitter.waitForCount(t, config.EventSessionEnded, 1)

	got, err := dao.Get(ctx, dto.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusFinished, got.Status, "an explicit Close must never be reported as crashed")

	list, err := svc.List()
	require.NoError(t, err)
	require.Len(t, list, 1, "a finalized session must persist in the live list (design.md: dimmed until user removes), not vanish")
	require.Equal(t, string(config.StatusFinished), list[0].Status)
}

func TestSession_ExitWithoutClose_MarksCrashed(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)

	proc.simulateExit(errors.New("exit status 1"))

	emitter.waitForCount(t, config.EventSessionEnded, 1)

	got, err := dao.Get(ctx, dto.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusCrashed, got.Status)
}

func TestSession_ExitCleanWithoutClose_MarksFinished(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)

	proc.simulateExit(nil)

	emitter.waitForCount(t, config.EventSessionEnded, 1)

	got, err := dao.Get(ctx, dto.ID)
	require.NoError(t, err)
	require.Equal(t, config.StatusFinished, got.Status)
}

func TestClose_UnknownSessionReturnsError(t *testing.T) {
	svc, _, _, _ := newTestService(t)
	require.Error(t, svc.Close("does-not-exist"))
}

// --- lifecycle: needs-input idle heuristic ---

func TestIdleWatch_TransitionsToNeedsInputAfterThreshold(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	// No output at all after launch; the idle watcher should flip it to
	// needs-input once svc.needsInputIdleThreshold elapses.
	require.Eventually(t, func() bool {
		got, err := dao.Get(ctx, dto.ID)
		return err == nil && got.Status == config.StatusNeedsInput
	}, testTimeout, time.Millisecond)

	require.GreaterOrEqual(t, emitter.countByName(config.EventSessionChanged), 1)
}

func TestIdleWatch_ResumesRunningOnNewOutput(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	// Wait for it to go idle first.
	require.Eventually(t, func() bool {
		got, err := dao.Get(ctx, dto.ID)
		return err == nil && got.Status == config.StatusNeedsInput
	}, testTimeout, time.Millisecond)

	// New output should immediately resume "running".
	proc.pushOutput(t, "hello\n")

	require.Eventually(t, func() bool {
		got, err := dao.Get(ctx, dto.ID)
		return err == nil && got.Status == config.StatusRunning
	}, testTimeout, time.Millisecond)
}

func TestForwardOutput_EmitsPTYDataEvent(t *testing.T) {
	svc, _, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	proc.pushOutput(t, "hello world")

	wantEvent := config.PTYDataEvent(dto.ID)
	require.Eventually(t, func() bool {
		return emitter.countByName(wantEvent) >= 1
	}, testTimeout, time.Millisecond)

	for _, e := range emitter.snapshot() {
		if e.name == wantEvent {
			require.Equal(t, []interface{}{"hello world"}, e.data)
			return
		}
	}
	t.Fatal("expected pty:data event not found")
}

// --- lifecycle: heartbeat ---

func TestHeartbeat_WrittenPeriodicallyWhileRunning(t *testing.T) {
	svc, dao, factory, emitter := newTestService(t)
	ctx := context.Background()

	proc := newFakeProc(1)
	factory.proc = proc

	dto, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dto.ID) })

	initial, err := dao.Get(ctx, dto.ID)
	require.NoError(t, err)

	require.Eventually(t, func() bool {
		got, err := dao.Get(ctx, dto.ID)
		return err == nil && got.LastHeartbeat.After(initial.LastHeartbeat)
	}, testTimeout, time.Millisecond, "last_heartbeat must be refreshed periodically while running")
}

// --- registry: concurrency ---

func TestRegistry_ConcurrentAddGetRemove(t *testing.T) {
	r := newRegistry()
	const n = 50

	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			data := store.Session{ID: fmt.Sprintf("s-%d", i), Status: config.StatusRunning}
			e := newSessionEntry(data, newFakeProc(int32(i)))
			r.add(e)
			_, _ = r.get(e.id)
			_ = r.list()
			r.remove(e.id)
		}(i)
	}
	wg.Wait()

	require.Empty(t, r.list())
}
