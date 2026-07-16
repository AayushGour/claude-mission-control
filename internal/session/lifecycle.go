package session

import (
	"context"
	"log"
	"runtime/debug"
	"time"

	"cmc/internal/config"
)

const (
	// defaultHeartbeatInterval is how often a running session's
	// last_heartbeat column is refreshed (D7). Chosen as "every few
	// seconds" per T6's brief: frequent enough that internal/reconcile
	// (T8) gets a last-known-alive timestamp within a few seconds of an
	// actual crash (used as the approximate History end time), infrequent
	// enough that it's a negligible fraction of SQLite's single-connection
	// write budget even with many concurrent sessions. See
	// project-context.md Decision D14.
	defaultHeartbeatInterval = 5 * time.Second

	// defaultNeedsInputIdleThreshold is the idle-time-since-last-PTY-output
	// heuristic that flips a running session to needs-input (v1 signal,
	// see project-context.md Decision D14 for the full reasoning and its
	// known false-positive limitation during long "thinking" pauses).
	defaultNeedsInputIdleThreshold = 20 * time.Second

	// defaultIdleCheckInterval is how often each session's idle watcher
	// polls for defaultNeedsInputIdleThreshold having elapsed. Resuming to
	// `running` is event-driven (the moment output resumes, see
	// forwardOutput) and doesn't wait on this ticker.
	defaultIdleCheckInterval = 2 * time.Second
)

// forwardOutput streams one session's PTY output onto its
// config.PTYDataEvent(id) Wails event, and flips needs-input back to
// running the instant output resumes (the responsive half of the
// needs-input heuristic; the idle->needs-input half is idleWatchLoop's
// job, driven by a timeout instead of an edge).
//
// Exits on its own once proc.Output() closes (process exit or Close()) —
// no explicit stop signal needed.
func (s *SessionService) forwardOutput(ctx context.Context, e *sessionEntry) {
	defer recoverAndLog("forwardOutput", e.id)

	eventName := config.PTYDataEvent(e.id)
	for chunk := range e.proc.Output() {
		e.recordOutput(time.Now())

		// PTY output is raw terminal bytes; emit as a UTF-8 string
		// (matching lib/ipc's PTYDataHandler contract, T4) rather than
		// []byte, which Wails/Go's json.Marshal would base64-encode —
		// unnecessary transcoding for what's already text-oriented
		// terminal I/O.
		s.emit.Emit(ctx, eventName, string(chunk))

		if e.currentStatus() == config.StatusNeedsInput {
			s.transition(ctx, e, config.StatusRunning)
		}
	}
}

// watchExit blocks until the underlying process exits — whether that's
// the process dying on its own or SessionService.Close tearing the pty
// down explicitly (Close() causes Done() to close too, see internal/pty's
// D13) — and finalizes the session into finished or crashed accordingly.
// This is the single funnel both paths go through, so finalize only ever
// runs once (guarded by sessionEntry.finalizeOnce).
func (s *SessionService) watchExit(ctx context.Context, e *sessionEntry) {
	defer recoverAndLog("watchExit", e.id)

	<-e.proc.Done()

	status := config.StatusFinished
	if err := e.proc.Err(); err != nil && !e.userClosed.Load() {
		status = config.StatusCrashed
	}

	s.finalize(ctx, e, status)
}

// heartbeatLoop periodically refreshes last_heartbeat while a session is
// live (D7). Stops when the entry's stopCtx is canceled (finalize, on
// finished/crashed).
func (s *SessionService) heartbeatLoop(ctx context.Context, e *sessionEntry) {
	defer recoverAndLog("heartbeatLoop", e.id)

	ticker := time.NewTicker(s.heartbeatInterval)
	defer ticker.Stop()

	for {
		select {
		case <-e.stopCtx.Done():
			return
		case <-ticker.C:
			s.writeHeartbeat(ctx, e)
		}
	}
}

func (s *SessionService) writeHeartbeat(ctx context.Context, e *sessionEntry) {
	e.mu.Lock()
	e.data.LastHeartbeat = time.Now()
	snapshot := e.data
	e.mu.Unlock()

	if err := s.dao.Update(ctx, &snapshot); err != nil {
		log.Printf("session: heartbeat write failed for %s: %v", snapshot.ID, err)
	}
}

// idleWatchLoop polls for the needs-input idle heuristic. Stops when the
// entry's stopCtx is canceled.
func (s *SessionService) idleWatchLoop(ctx context.Context, e *sessionEntry) {
	defer recoverAndLog("idleWatchLoop", e.id)

	ticker := time.NewTicker(s.idleCheckInterval)
	defer ticker.Stop()

	for {
		select {
		case <-e.stopCtx.Done():
			return
		case <-ticker.C:
			if e.currentStatus() == config.StatusRunning && e.idleSince() >= s.needsInputIdleThreshold {
				s.transition(ctx, e, config.StatusNeedsInput)
			}
		}
	}
}

// transition moves a live session to newStatus (a no-op if it's already
// there), persists it, and emits session:changed. Terminal transitions
// (finished/crashed) go through finalize instead, which also removes the
// entry from the registry and emits session:ended.
func (s *SessionService) transition(ctx context.Context, e *sessionEntry, newStatus config.SessionStatus) {
	e.mu.Lock()
	if e.data.Status == newStatus {
		e.mu.Unlock()
		return
	}
	e.data.Status = newStatus
	snapshot := e.data
	e.mu.Unlock()

	if err := s.dao.Update(ctx, &snapshot); err != nil {
		log.Printf("session: persisting status %q for %s: %v", newStatus, snapshot.ID, err)
	}

	s.emit.Emit(ctx, config.EventSessionChanged, ToDTO(snapshot))
}

// finalize moves a session into its terminal state (finished/crashed),
// stops its background goroutines, and emits both session:changed and
// session:ended. Idempotent — safe to be raced by watchExit and an
// explicit Close.
//
// Deliberately does NOT remove the entry from the registry: design.md's
// UX decisions log requires finished/crashed cards to persist (dimmed)
// in the live View until the user explicitly removes them, rather than
// vanishing the instant a session ends — Phase 1 has no History view yet
// (that's Phase 4), so removing the entry here would leave zero visible
// trace of a crash, directly undermining crash-visibility, one of CMC's
// core reasons to exist (Project Plan §3). List() continues to include
// finalized sessions; their PTY is already torn down (proc.Close), so
// Write/Resize on a finalized session correctly errors out via the
// closed-proc boundary rather than needing a special-cased check here.
func (s *SessionService) finalize(ctx context.Context, e *sessionEntry, status config.SessionStatus) {
	e.finalizeOnce.Do(func() {
		e.cancel()

		e.mu.Lock()
		e.data.Status = status
		e.data.LastHeartbeat = time.Now()
		snapshot := e.data
		e.mu.Unlock()

		if err := s.dao.Update(ctx, &snapshot); err != nil {
			log.Printf("session: persisting final status %q for %s: %v", status, snapshot.ID, err)
		}

		dto := ToDTO(snapshot)
		s.emit.Emit(ctx, config.EventSessionChanged, dto)
		s.emit.Emit(ctx, config.EventSessionEnded, dto)
	})
}

// recoverAndLog is deferred at the top of every per-session background
// goroutine (coding-standards.md Error handling: "Background goroutines
// ... must recover from panics and log, never crash the whole app — a
// stuck/misbehaving Claude process must not take CMC down with it.").
func recoverAndLog(loopName, sessionID string) {
	if r := recover(); r != nil {
		log.Printf("session: %s panic for session %s: %v\n%s", loopName, sessionID, r, debug.Stack())
	}
}
