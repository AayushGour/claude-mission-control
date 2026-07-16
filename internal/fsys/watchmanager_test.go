package fsys

import (
	"context"
	"sync"
	"testing"
	"time"

	"cmc/internal/config"

	"github.com/fsnotify/fsnotify"
	"github.com/stretchr/testify/require"
)

// fakeWatcher is an in-memory fsWatcher — no test in this file touches a
// real inotify/kqueue/ReadDirectoryChangesW handle (T26 point 9).
type fakeWatcher struct {
	mu      sync.Mutex
	added   []string
	removed []string
	addErr  map[string]error

	events chan fsnotify.Event
	errs   chan error
	closed bool
}

func newFakeWatcher() *fakeWatcher {
	return &fakeWatcher{
		addErr: make(map[string]error),
		events: make(chan fsnotify.Event, 64),
		errs:   make(chan error, 8),
	}
}

func (f *fakeWatcher) Add(path string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err, ok := f.addErr[path]; ok {
		return err
	}
	f.added = append(f.added, path)
	return nil
}

func (f *fakeWatcher) Remove(path string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.removed = append(f.removed, path)
	return nil
}

func (f *fakeWatcher) Close() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.closed {
		f.closed = true
		close(f.events)
		close(f.errs)
	}
	return nil
}

func (f *fakeWatcher) Events() <-chan fsnotify.Event { return f.events }
func (f *fakeWatcher) Errors() <-chan error          { return f.errs }

func (f *fakeWatcher) removedPaths() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.removed...)
}

func (f *fakeWatcher) addedPaths() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.added...)
}

// fakeEmitter records every Emit call — mirrors internal/session's,
// internal/discovery's, internal/reconcile's, internal/update's own fake
// eventEmitter test pattern.
type fakeEmitter struct {
	mu    sync.Mutex
	calls []emittedEvent
}

type emittedEvent struct {
	name string
	data []interface{}
}

func (f *fakeEmitter) Emit(_ context.Context, name string, data ...interface{}) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, emittedEvent{name: name, data: data})
}

func (f *fakeEmitter) snapshot() []emittedEvent {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]emittedEvent(nil), f.calls...)
}

// waitFor polls cond every 5ms until it returns true or timeout elapses,
// failing the test on timeout. Used instead of a single fixed sleep so
// these debounce-timing tests aren't flaky under a slow CI machine while
// still failing fast on a genuine bug.
func waitFor(t *testing.T, timeout time.Duration, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	if !cond() {
		t.Fatalf("condition not met within %s", timeout)
	}
}

func TestWatchManager_Watch_AddsToUnderlyingWatcher(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	watching, err := m.watch("/repo/src", []string{"s1"})

	require.NoError(t, err)
	require.True(t, watching)
	require.Equal(t, []string{"/repo/src"}, w.addedPaths())
}

func TestWatchManager_Watch_SameDirTwice_MergesOwnersWithoutReAdding(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1"})
	require.NoError(t, err)
	_, err = m.watch("/repo/src", []string{"s2"})
	require.NoError(t, err)

	require.Equal(t, []string{"/repo/src"}, w.addedPaths(), "second watch of the same dir must not re-Add")

	entry := m.watches["/repo/src"]
	require.Len(t, entry.owners, 2)
}

func TestWatchManager_Watch_PropagatesUnderlyingAddError(t *testing.T) {
	w := newFakeWatcher()
	w.addErr["/repo/src"] = context.DeadlineExceeded
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	watching, err := m.watch("/repo/src", []string{"s1"})

	require.Error(t, err)
	require.False(t, watching)
	_, tracked := m.watches["/repo/src"]
	require.False(t, tracked, "a failed Add must not be tracked as watched")
}

func TestWatchManager_CapEviction_RemovesLeastRecentlyExpanded(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	m := newWatchManager(w, emit, 2, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/a", []string{"owner-a"})
	require.NoError(t, err)
	_, err = m.watch("/b", []string{"owner-b"})
	require.NoError(t, err)
	// Cap is 2 and both slots are full; watching a third directory must
	// evict the least-recently-EXPANDED one — "/a", since it was watched
	// first and never touched again.
	_, err = m.watch("/c", []string{"owner-c"})
	require.NoError(t, err)

	require.Equal(t, []string{"/a"}, w.removedPaths())
	_, aStillTracked := m.watches["/a"]
	require.False(t, aStillTracked)
	require.Len(t, m.watches, 2)

	calls := emit.snapshot()
	require.Len(t, calls, 1)
	require.Equal(t, config.FsysChangedEvent("owner-a"), calls[0].name)
	dto, ok := calls[0].data[0].(FsysChangeDTO)
	require.True(t, ok)
	require.Equal(t, "/a", dto.Folder)
	require.True(t, dto.Paused)
}

func TestWatchManager_CapEviction_TouchingKeepsADirAlive(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 2, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/a", []string{"owner-a"})
	require.NoError(t, err)
	_, err = m.watch("/b", []string{"owner-b"})
	require.NoError(t, err)
	// Re-expanding "/a" touches it to the most-recently-expanded end, so
	// the NEXT eviction must take "/b" instead.
	_, err = m.watch("/a", []string{"owner-a"})
	require.NoError(t, err)
	_, err = m.watch("/c", []string{"owner-c"})
	require.NoError(t, err)

	require.Equal(t, []string{"/b"}, w.removedPaths())
	_, aTracked := m.watches["/a"]
	require.True(t, aTracked)
}

func TestWatchManager_Unwatch_RemovesOnlyWhenNoOwnersRemain(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1", "s2"})
	require.NoError(t, err)

	m.unwatch("/repo/src", []string{"s1"})
	require.Empty(t, w.removedPaths(), "must stay watched while s2 still owns it")

	m.unwatch("/repo/src", []string{"s2"})
	require.Equal(t, []string{"/repo/src"}, w.removedPaths())
	_, tracked := m.watches["/repo/src"]
	require.False(t, tracked)
}

func TestWatchManager_Unwatch_UnknownDirIsNoOp(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	require.NotPanics(t, func() { m.unwatch("/never/watched", []string{"s1"}) })
	require.Empty(t, w.removedPaths())
}

func TestWatchManager_Debounce_CoalescesBurstIntoOneEmit(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	m := newWatchManager(w, emit, 10, 30*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1"})
	require.NoError(t, err)

	// Simulate the classic "one save = several raw fsnotify events" case.
	for i := 0; i < 5; i++ {
		w.events <- fsnotify.Event{Name: "/repo/src/main.go", Op: fsnotify.Write}
	}

	waitFor(t, time.Second, func() bool { return len(emit.snapshot()) >= 1 })
	// Give any (bug-induced) extra emits a chance to land before asserting
	// there was exactly one.
	time.Sleep(60 * time.Millisecond)

	calls := emit.snapshot()
	require.Len(t, calls, 1, "5 raw events within the debounce window must coalesce into 1 emit")
	require.Equal(t, config.FsysChangedEvent("s1"), calls[0].name)
	dto := calls[0].data[0].(FsysChangeDTO)
	require.Equal(t, "/repo/src", dto.Folder)
	require.False(t, dto.Paused)
}

func TestWatchManager_Debounce_EventForUnwatchedDirIsIgnored(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	m := newWatchManager(w, emit, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	// No watch() call for /nobody/cares — the event must be dropped, not
	// crash or emit to an empty owner set.
	w.events <- fsnotify.Event{Name: "/nobody/cares/file.txt", Op: fsnotify.Write}

	time.Sleep(80 * time.Millisecond)
	require.Empty(t, emit.snapshot())
}

func TestWatchManager_EchoSuppression_SelfWriteDoesNotEmit(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	m := newWatchManager(w, emit, 10, 20*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1"})
	require.NoError(t, err)

	m.recordSelfWrite("/repo/src/main.go")
	w.events <- fsnotify.Event{Name: "/repo/src/main.go", Op: fsnotify.Write}

	// Give the debounce window + a margin to fire, then assert nothing
	// was emitted — the editor's own save must not look like an external
	// change (D25 point 1).
	time.Sleep(80 * time.Millisecond)
	require.Empty(t, emit.snapshot())
}

func TestWatchManager_EchoSuppression_ExpiresAfterWindow(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	echoWindow := 30 * time.Millisecond
	m := newWatchManager(w, emit, 10, 20*time.Millisecond, echoWindow)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1"})
	require.NoError(t, err)

	m.recordSelfWrite("/repo/src/main.go")
	time.Sleep(echoWindow + 20*time.Millisecond) // let the suppression window expire
	w.events <- fsnotify.Event{Name: "/repo/src/main.go", Op: fsnotify.Write}

	waitFor(t, time.Second, func() bool { return len(emit.snapshot()) >= 1 })
	require.Len(t, emit.snapshot(), 1)
}

func TestWatchManager_EchoSuppression_MixedBatchStillEmitsForRealChange(t *testing.T) {
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	m := newWatchManager(w, emit, 10, 30*time.Millisecond, time.Second)
	defer func() { _ = m.close() }()

	_, err := m.watch("/repo/src", []string{"s1"})
	require.NoError(t, err)

	m.recordSelfWrite("/repo/src/self.go")
	w.events <- fsnotify.Event{Name: "/repo/src/self.go", Op: fsnotify.Write}
	w.events <- fsnotify.Event{Name: "/repo/src/external.go", Op: fsnotify.Write}

	waitFor(t, time.Second, func() bool { return len(emit.snapshot()) >= 1 })
	time.Sleep(60 * time.Millisecond)

	calls := emit.snapshot()
	require.Len(t, calls, 1, "a batch containing at least one real external change must still emit")
}

func TestWatchManager_Close_StopsDispatchLoop(t *testing.T) {
	w := newFakeWatcher()
	m := newWatchManager(w, &fakeEmitter{}, 10, 20*time.Millisecond, time.Second)

	done := make(chan struct{})
	go func() {
		_ = m.close()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("close() did not return — dispatch loop likely stuck")
	}
}
