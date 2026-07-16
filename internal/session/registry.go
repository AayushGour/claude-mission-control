package session

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"
)

// registry is the in-memory map of active sessions — the single source of
// truth for live session state (project-context.md §9.2: "nothing ever
// forks session state"). It is backed by store.SessionDAO for
// persistence/reconciliation, but reads (List) are always served from
// here, never re-derived from the DB, so there is exactly one place a
// session's live state can be observed from.
type registry struct {
	mu      sync.RWMutex
	entries map[string]*sessionEntry
}

func newRegistry() *registry {
	return &registry{entries: make(map[string]*sessionEntry)}
}

func (r *registry) add(e *sessionEntry) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.entries[e.id] = e
}

func (r *registry) get(id string) (*sessionEntry, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	e, ok := r.entries[id]
	return e, ok
}

func (r *registry) remove(id string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.entries, id)
}

func (r *registry) list() []*sessionEntry {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*sessionEntry, 0, len(r.entries))
	for _, e := range r.entries {
		out = append(out, e)
	}
	return out
}

// sessionEntry is one live session: its persisted-shape metadata plus the
// *pty.PTY (behind the ptyProcess interface) it owns. id is immutable
// after construction (set once before the entry is published to the
// registry/background goroutines, so it's safe to read without a lock —
// the `go` statements that start those goroutines establish the
// happens-before edge).
type sessionEntry struct {
	id   string
	proc ptyProcess

	mu   sync.Mutex
	data store.Session

	lastOutputMu sync.Mutex
	lastOutputAt time.Time

	// userClosed is set before proc.Close() is called from the explicit
	// Close bound method, so watchExit (lifecycle.go) can tell an
	// intentional close apart from the process dying on its own —
	// otherwise the SIGHUP/kill a Close triggers would be misreported as
	// a crash.
	userClosed atomic.Bool

	// finalizeOnce guards the finished/crashed transition so it only
	// happens once regardless of whether it's driven by watchExit
	// (process exited) or a racing explicit Close.
	finalizeOnce sync.Once

	stopCtx context.Context
	cancel  context.CancelFunc
}

func newSessionEntry(data store.Session, proc ptyProcess) *sessionEntry {
	stopCtx, cancel := context.WithCancel(context.Background())
	return &sessionEntry{
		id:           data.ID,
		proc:         proc,
		data:         data,
		lastOutputAt: data.LaunchTime,
		stopCtx:      stopCtx,
		cancel:       cancel,
	}
}

// snapshot returns a copy of the entry's current persisted-shape data,
// safe to read/mutate independently of the entry.
func (e *sessionEntry) snapshot() store.Session {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.data
}

func (e *sessionEntry) currentStatus() config.SessionStatus {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.data.Status
}

func (e *sessionEntry) recordOutput(t time.Time) {
	e.lastOutputMu.Lock()
	e.lastOutputAt = t
	e.lastOutputMu.Unlock()
}

func (e *sessionEntry) idleSince() time.Duration {
	e.lastOutputMu.Lock()
	last := e.lastOutputAt
	e.lastOutputMu.Unlock()
	return time.Since(last)
}
