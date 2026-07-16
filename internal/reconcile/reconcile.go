package reconcile

import (
	"context"
	"fmt"
	"log"
	"runtime/debug"

	"cmc/internal/config"
	"cmc/internal/session"
	"cmc/internal/store"
)

// Reconciler runs D7's startup crash/orphan reconciliation over every
// persisted status=running session. It is entirely independent of
// internal/session's live registry — by design, the sessions it examines
// are ones no in-memory SessionEntry exists for (CMC itself just
// (re)started), so it reads/writes store.SessionDAO directly rather than
// going through SessionService.
type Reconciler struct {
	dao     *store.SessionDAO
	checker livenessChecker
	emit    eventEmitter
}

// New constructs the production Reconciler, backed by the real
// shirou/gopsutil/v3 liveness check and the real Wails event emitter.
func New(dao *store.SessionDAO) *Reconciler {
	return newReconciler(dao, gopsutilChecker{}, wailsEventEmitter{})
}

// newReconciler is New with injectable livenessChecker/eventEmitter
// boundaries, so tests can drive Run without touching a real OS process
// table or the real Wails runtime (mirrors internal/session's
// newSessionService pattern).
func newReconciler(dao *store.SessionDAO, checker livenessChecker, emit eventEmitter) *Reconciler {
	return &Reconciler{dao: dao, checker: checker, emit: emit}
}

// Result summarizes one Run's outcome, useful for startup logging and
// test assertions.
type Result struct {
	// Orphaned counts sessions that were alive with a matching
	// process_create_time — badged just-launched, never auto-killed.
	Orphaned int
	// Crashed counts sessions that were dead, or alive under a reused PID
	// (a different process than the original session) — marked crashed.
	Crashed int
}

// Run performs one reconciliation pass: every persisted status=running
// session is liveness-checked by PID + process_create_time (D7) and
// transitioned to either "orphaned" (badged just-launched, no terminal
// re-attach attempted — impossible per D7) or "crashed" (dead, or PID
// reused by an unrelated process). A single session's failure to
// reconcile is logged and skipped, not fatal to the rest of the pass —
// consistent with coding-standards.md's "a stuck/misbehaving Claude
// process must not take CMC down with it."
//
// Run is synchronous and safe to call directly from tests; RunInBackground
// is the panic-recovering goroutine entry point internal/app.App.Startup
// actually wires up.
func (r *Reconciler) Run(ctx context.Context) (Result, error) {
	running, err := r.dao.ListByStatus(ctx, config.StatusRunning)
	if err != nil {
		return Result{}, fmt.Errorf("reconcile: listing running sessions: %w", err)
	}

	var res Result
	for _, s := range running {
		orphaned, err := r.reconcileOne(ctx, s)
		if err != nil {
			log.Printf("reconcile: session %s: %v", s.ID, err)
			continue
		}
		if orphaned {
			res.Orphaned++
		} else {
			res.Crashed++
		}
	}

	return res, nil
}

// RunInBackground runs Run in its own goroutine with panic recovery
// (coding-standards.md Error handling — background goroutines must
// recover and log, never crash the whole app). This is the entry point
// internal/app.App.Startup calls; it runs independently of and
// concurrently with T7's internal/discovery startup scan.
func (r *Reconciler) RunInBackground(ctx context.Context) {
	go func() {
		defer recoverAndLog()

		res, err := r.Run(ctx)
		if err != nil {
			log.Printf("reconcile: startup reconciliation failed: %v", err)
			return
		}
		log.Printf("reconcile: startup reconciliation complete: %d orphaned, %d crashed", res.Orphaned, res.Crashed)
	}()
}

// reconcileOne liveness-checks a single persisted running session and
// transitions it accordingly. Returns orphaned=true for the
// alive-and-matching case, false for dead/PID-reused (crashed).
func (r *Reconciler) reconcileOne(ctx context.Context, s *store.Session) (orphaned bool, err error) {
	createTime, alive := r.checker.Check(s.PID)

	// Alive + matching process_create_time: same process CMC originally
	// launched/attributed, just orphaned because CMC itself restarted.
	// Alive with a DIFFERENT create-time means the PID was reused by an
	// unrelated process (D7) — treated as crashed, same as dead.
	if alive && createTime == s.ProcessCreateTime {
		return true, r.markOrphaned(ctx, s)
	}
	return false, r.markCrashed(ctx, s)
}

// markOrphaned badges a still-alive-but-untracked session the same way
// T7's externally-discovered sessions are badged (D8/D7): status
// just-launched, session:discovered event. internal/discovery hadn't
// landed yet at the time this was written (task-board.md T7 status), so
// this reuses config.StatusJustLaunched and config.EventSessionDiscovered
// directly per D7's brief rather than a T7 helper that doesn't exist —
// once T7 lands, both should keep going through these same two
// constants, so no follow-up change is required here. Re-attaching a
// terminal is deliberately NOT attempted (impossible, see D7) and this
// session is never auto-killed.
func (r *Reconciler) markOrphaned(ctx context.Context, s *store.Session) error {
	s.Status = config.StatusJustLaunched

	if err := r.dao.Update(ctx, s); err != nil {
		return fmt.Errorf("marking orphaned: %w", err)
	}

	r.emit.Emit(ctx, config.EventSessionDiscovered, session.ToDTO(*s))

	return nil
}

// markCrashed marks a dead or PID-reused session crashed (D7). It
// deliberately does NOT overwrite s.LastHeartbeat — the last heartbeat
// already persisted before CMC lost track of the process IS the
// approximate end time D7 calls for; there's no separate end-time column
// to set (architecture.md Data model). Mirrors internal/session's
// finalize: a crashed session is a terminal transition, so both
// session:changed and session:ended fire.
func (r *Reconciler) markCrashed(ctx context.Context, s *store.Session) error {
	s.Status = config.StatusCrashed

	if err := r.dao.Update(ctx, s); err != nil {
		return fmt.Errorf("marking crashed: %w", err)
	}

	dto := session.ToDTO(*s)
	r.emit.Emit(ctx, config.EventSessionChanged, dto)
	r.emit.Emit(ctx, config.EventSessionEnded, dto)

	return nil
}

// MarkEnded is the manual "mark as ended" backend capability D7 requires
// for orphaned sessions: re-attaching an orphaned PTY is technically
// impossible (D7), so once a user has independently confirmed a
// just-launched-badged orphan is actually done (e.g. they killed it
// themselves outside CMC, or watched it finish in another terminal), this
// records that in CMC's own bookkeeping. It never sends any signal to the
// OS process — it only updates CMC's persisted state, consistent with D7's
// "never auto-kill." The actual UI affordance to call this is a later
// phase's job (task-board.md T8 brief); this is the bound-method-ready
// function it will call, id-addressed exactly like SessionService's other
// methods so it can be wrapped by internal/app.App the same way (D15).
func (r *Reconciler) MarkEnded(ctx context.Context, id string) error {
	s, err := r.dao.Get(ctx, id)
	if err != nil {
		return fmt.Errorf("reconcile: mark ended: %w", err)
	}

	s.Status = config.StatusFinished

	if err := r.dao.Update(ctx, s); err != nil {
		return fmt.Errorf("reconcile: mark ended: %w", err)
	}

	dto := session.ToDTO(*s)
	r.emit.Emit(ctx, config.EventSessionChanged, dto)
	r.emit.Emit(ctx, config.EventSessionEnded, dto)

	return nil
}

// recoverAndLog is deferred at the top of RunInBackground's goroutine
// (coding-standards.md Error handling: background goroutines must recover
// from panics and log, never crash the whole app). Mirrors
// internal/session's recoverAndLog.
func recoverAndLog() {
	if r := recover(); r != nil {
		log.Printf("reconcile: panic during startup reconciliation: %v\n%s", r, debug.Stack())
	}
}
