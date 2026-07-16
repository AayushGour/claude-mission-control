// Package session owns the Session registry — the single source of truth
// for session state (project-context.md §9.2) — plus the lifecycle state
// machine (just-launched/running/needs-input/finished/crashed), the bound
// SessionService methods (List/Launch/Write/Resize/Close), and the
// session:changed / session:ended events.
//
// Filled in by T6 (task-board.md).
package session
