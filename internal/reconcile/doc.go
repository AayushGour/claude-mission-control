// Package reconcile runs startup crash/orphan reconciliation per Decision
// D7 in project-context.md: persisted `running` sessions are liveness
// checked by PID + process_create_time (guards PID reuse). Alive+matching
// is badged as orphaned (no terminal re-attach — impossible, see D7);
// dead/reused is marked crashed in History using last_heartbeat as the
// approximate end time. Never auto-kills a live process.
//
// Entry point: Reconciler.Run, called once from internal/app.App.Startup
// (D7 Files list), independently of and alongside T7's internal/discovery
// scan — both run as separate startup goroutines, neither depends on the
// other's completion.
package reconcile
