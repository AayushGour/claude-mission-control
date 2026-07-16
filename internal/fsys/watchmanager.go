package fsys

import (
	"container/list"
	"context"
	"log"
	"path/filepath"
	"sync"
	"time"

	"cmc/internal/config"

	"github.com/fsnotify/fsnotify"
)

// watchManager owns the single shared fsWatcher (D23) plus everything
// that makes it safe/bounded/quiet to use from the frontend: a
// watch-cap with LRU eviction, per-directory debounce/coalescing, and
// echo-suppression of CMC's own writes. FileTreeService.Watch/Unwatch/
// WriteFile delegate here; nothing outside this file ever touches the
// underlying fsWatcher directly.
type watchManager struct {
	cap            int
	debounceWindow time.Duration
	echoWindow     time.Duration

	w    fsWatcher
	emit eventEmitter

	mu       sync.Mutex
	watches  map[string]*watchEntry   // absolute dir -> entry
	lruOrder *list.List               // front = least-recently-expanded, back = most-recent
	lruElem  map[string]*list.Element // absolute dir -> its lruOrder element
	pending  map[string]*pendingBatch // absolute dir -> in-flight debounce batch

	recentWritesMu sync.Mutex
	recentWrites   map[string]time.Time // absolute path -> last self-write time (echo-suppression)

	ctxMu sync.RWMutex
	ctx   context.Context

	stopOnce sync.Once
	stopCh   chan struct{}
	doneCh   chan struct{}
}

// watchEntry is one actively-watched directory.
type watchEntry struct {
	// owners is the set of session IDs a change to this directory should
	// be reported to (config.FsysChangedEvent per owner) — see
	// pathvalidate.go's resolveOwners doc comment for why this is derived
	// from live sessions rather than threaded through as an explicit
	// parameter.
	owners map[string]struct{}
}

// pendingBatch accumulates the absolute paths fsnotify reported for one
// directory since the last emitted fsys:changed event, debounced by
// config.FsysDebounceWindow (D23).
type pendingBatch struct {
	paths map[string]struct{}
	timer *time.Timer
}

// newWatchManager constructs a watchManager over an already-constructed
// fsWatcher (production: one real *fsnotify.Watcher, shared app-wide per
// D23; tests: a fake). cap/debounceWindow/echoWindow default to
// config.MaxWatchedDirs/FsysDebounceWindow/FsysEchoSuppressWindow in
// production; tests shrink them to exercise cap-eviction/debounce
// behavior without needing 2000 directories or real wall-clock waits
// (mirrors internal/session's injectable timing-knob pattern).
func newWatchManager(w fsWatcher, emit eventEmitter, capacity int, debounceWindow, echoWindow time.Duration) *watchManager {
	m := &watchManager{
		cap:            capacity,
		debounceWindow: debounceWindow,
		echoWindow:     echoWindow,
		w:              w,
		emit:           emit,
		watches:        make(map[string]*watchEntry),
		lruOrder:       list.New(),
		lruElem:        make(map[string]*list.Element),
		pending:        make(map[string]*pendingBatch),
		recentWrites:   make(map[string]time.Time),
		ctx:            context.Background(),
		stopCh:         make(chan struct{}),
		doneCh:         make(chan struct{}),
	}
	go m.run()
	return m
}

func (m *watchManager) setContext(ctx context.Context) {
	m.ctxMu.Lock()
	m.ctx = ctx
	m.ctxMu.Unlock()
}

func (m *watchManager) getContext() context.Context {
	m.ctxMu.RLock()
	defer m.ctxMu.RUnlock()
	return m.ctx
}

// watch registers dir as actively watched on behalf of owners (a live
// session ID set, see resolveOwners), lazily (T26 point 2: only called
// when the frontend calls FileTreeService.Watch, i.e. the user expanded
// dir — never an eager walk). If dir is already watched, its owners are
// merged in and it's touched to the most-recently-expanded end of the LRU
// (never evicted next). If the watch-cap (m.cap) is reached, the
// least-recently-expanded OTHER directory is evicted first (its fsWatcher
// registration removed, its owners notified via a Paused fsys:changed
// event) to make room — dir itself is always the one actually watched by
// the time this returns successfully, per WatchStateDTO's doc comment.
func (m *watchManager) watch(dir string, owners []string) (watching bool, err error) {
	m.mu.Lock()

	if entry, ok := m.watches[dir]; ok {
		for _, id := range owners {
			entry.owners[id] = struct{}{}
		}
		m.touch(dir)
		m.mu.Unlock()
		return true, nil
	}

	var evictedDir string
	var evictedOwners []string
	if len(m.watches) >= m.cap {
		evictedDir, evictedOwners = m.evictLRULocked()
	}

	if err := m.w.Add(dir); err != nil {
		m.mu.Unlock()
		return false, err
	}

	entry := &watchEntry{owners: make(map[string]struct{}, len(owners))}
	for _, id := range owners {
		entry.owners[id] = struct{}{}
	}
	m.watches[dir] = entry
	m.lruElem[dir] = m.lruOrder.PushBack(dir)

	m.mu.Unlock()

	// Notify the evicted directory's owners AFTER releasing m.mu — Emit
	// must never happen while holding the lock that guards the whole
	// watch-cap bookkeeping (a slow/blocking emitter must not stall every
	// other Watch/Unwatch/fsnotify-dispatch call).
	if evictedDir != "" {
		ctx := m.getContext()
		for _, id := range evictedOwners {
			m.emit.Emit(ctx, config.FsysChangedEvent(id), FsysChangeDTO{Folder: evictedDir, Paused: true})
		}
	}

	return true, nil
}

// unwatch removes owners' interest in dir. Once no session owns it
// anymore, the fsWatcher registration is actually removed and any pending
// debounce batch for dir is discarded. Unwatching an already-unwatched or
// unknown directory is a no-op, not an error (mirrors store DAOs' Delete
// idempotency convention).
func (m *watchManager) unwatch(dir string, owners []string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	entry, ok := m.watches[dir]
	if !ok {
		return
	}

	for _, id := range owners {
		delete(entry.owners, id)
	}

	if len(entry.owners) > 0 {
		return
	}

	m.removeWatchLocked(dir)
}

// evictLRULocked removes the single least-recently-expanded watched
// directory (the front of lruOrder) to make room for a new one, and
// returns that directory + its owner session IDs so the caller can notify
// them with a Paused FsysChangeDTO (D23's "live-updates-paused beyond N"
// degrade) AFTER releasing m.mu — callers must hold m.mu while calling
// this, but must emit outside the critical section (see watch()).
func (m *watchManager) evictLRULocked() (evictedDir string, owners []string) {
	front := m.lruOrder.Front()
	if front == nil {
		return "", nil
	}
	evicted := front.Value.(string)
	entry := m.watches[evicted]

	owners = make([]string, 0, len(entry.owners))
	for id := range entry.owners {
		owners = append(owners, id)
	}

	m.removeWatchLocked(evicted)

	return evicted, owners
}

// removeWatchLocked tears down dir's fsWatcher registration, LRU entry,
// map entry, and any pending debounce batch. Callers must hold m.mu.
func (m *watchManager) removeWatchLocked(dir string) {
	if err := m.w.Remove(dir); err != nil {
		// Best-effort: the directory may have already been deleted out
		// from under the watch (e.g. `rm -rf`), which is exactly the
		// "folder became inaccessible" case design.md §5.2a already
		// expects the Explorer to handle gracefully — log and continue,
		// never treat this as fatal to the eviction/unwatch itself.
		log.Printf("fsys: removing watch on %q: %v", dir, err)
	}

	if elem, ok := m.lruElem[dir]; ok {
		m.lruOrder.Remove(elem)
		delete(m.lruElem, dir)
	}
	delete(m.watches, dir)

	if batch, ok := m.pending[dir]; ok {
		if batch.timer != nil {
			batch.timer.Stop()
		}
		delete(m.pending, dir)
	}
}

// touch moves dir to the most-recently-expanded end of the LRU order.
// Callers must hold m.mu. Deliberately only called from watch() (an
// explicit user-expand) — NOT from incoming fsnotify traffic — so the
// eviction policy is "least-recently-EXPANDED", exactly D23's wording,
// not "least-recently-changed".
func (m *watchManager) touch(dir string) {
	if elem, ok := m.lruElem[dir]; ok {
		m.lruOrder.MoveToBack(elem)
	}
}

// recordSelfWrite marks path as just written by CMC itself (T26 point 6,
// echo-suppression) — an fsnotify event for this exact path observed
// within config.FsysEchoSuppressWindow is filtered out of its debounce
// batch before an fsys:changed event is emitted.
func (m *watchManager) recordSelfWrite(path string) {
	now := time.Now()
	m.recentWritesMu.Lock()
	m.recentWrites[path] = now
	pruneStaleLocked(m.recentWrites, now, m.echoWindow)
	m.recentWritesMu.Unlock()
}

// isSelfWrite reports whether path was written by CMC itself within the
// echo-suppression window of now.
func (m *watchManager) isSelfWrite(path string, now time.Time) bool {
	m.recentWritesMu.Lock()
	defer m.recentWritesMu.Unlock()
	t, ok := m.recentWrites[path]
	return ok && now.Sub(t) <= m.echoWindow
}

// pruneStaleLocked removes entries older than window from writes. Callers
// must hold the writes map's lock. Keeps recentWrites bounded rather than
// growing unboundedly across a long-running session.
func pruneStaleLocked(writes map[string]time.Time, now time.Time, window time.Duration) {
	for path, t := range writes {
		if now.Sub(t) > window {
			delete(writes, path)
		}
	}
}

// run is the single dispatch loop for the one shared fsWatcher's event
// stream (D23) — every watched directory's raw fsnotify traffic funnels
// through here, regardless of which session(s) own it.
func (m *watchManager) run() {
	defer close(m.doneCh)
	for {
		select {
		case ev, ok := <-m.w.Events():
			if !ok {
				return
			}
			m.handleEvent(ev)
		case err, ok := <-m.w.Errors():
			if !ok {
				return
			}
			log.Printf("fsys: watcher error: %v", err)
		case <-m.stopCh:
			return
		}
	}
}

// handleEvent files one raw fsnotify.Event into its owning directory's
// pending debounce batch, (re)starting that directory's debounce timer.
// fsnotify.Watcher.Add(dir) watches dir non-recursively, so ev.Name is
// always a path inside dir (a direct child) — filepath.Dir(ev.Name)
// recovers which watched directory this event belongs to.
func (m *watchManager) handleEvent(ev fsnotify.Event) {
	dir := filepath.Dir(ev.Name)

	m.mu.Lock()
	entry, ok := m.watches[dir]
	if !ok {
		// Not (or no longer) an actively watched directory — e.g. a
		// straggling event that arrived after Unwatch/eviction already
		// removed it. Nothing to do.
		m.mu.Unlock()
		return
	}

	owners := make([]string, 0, len(entry.owners))
	for id := range entry.owners {
		owners = append(owners, id)
	}

	batch, ok := m.pending[dir]
	if !ok {
		batch = &pendingBatch{paths: make(map[string]struct{})}
		m.pending[dir] = batch
	}
	batch.paths[ev.Name] = struct{}{}

	if batch.timer != nil {
		batch.timer.Stop()
	}
	batch.timer = time.AfterFunc(m.debounceWindow, func() { m.flush(dir, owners) })
	m.mu.Unlock()
}

// flush emits a single fsys:changed event per owner for dir, once its
// debounce window has elapsed with no further fsnotify activity — unless
// every path in the accumulated batch is echo-suppressed (T26 point 6),
// in which case nothing is emitted at all (a save that produced zero
// externally-visible change shouldn't make the editor think the file
// changed underneath it).
func (m *watchManager) flush(dir string, owners []string) {
	m.mu.Lock()
	batch, ok := m.pending[dir]
	if !ok {
		m.mu.Unlock()
		return
	}
	paths := batch.paths
	delete(m.pending, dir)
	m.mu.Unlock()

	now := time.Now()
	externalChange := false
	for path := range paths {
		if !m.isSelfWrite(path, now) {
			externalChange = true
			break
		}
	}
	if !externalChange {
		return
	}

	ctx := m.getContext()
	for _, id := range owners {
		m.emit.Emit(ctx, config.FsysChangedEvent(id), FsysChangeDTO{Folder: dir, Paused: false})
	}
}

// close shuts down the dispatch loop and the underlying fsWatcher —
// called once from FileTreeService.Close (internal/app.App.Shutdown).
func (m *watchManager) close() error {
	m.stopOnce.Do(func() { close(m.stopCh) })
	err := m.w.Close()
	<-m.doneCh
	return err
}
