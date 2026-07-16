package config

import "fmt"

// Wails event names (D5 — bound methods for commands/queries, events for
// push). Every event emitted from Go (runtime.EventsEmit) or subscribed to
// from the frontend (runtime.EventsOn / lib/ipc) must reference one of
// these constants — never an inline string literal at the call site
// (coding-standards.md Naming conventions).
const (
	// EventSessionChanged fires whenever a Session's persisted fields
	// change (status, context usage, branch, ...). Payload: the updated
	// Session DTO.
	EventSessionChanged = "session:changed"

	// EventSessionEnded fires when a Session transitions to a terminal
	// state (finished or crashed) and has been moved to History.
	EventSessionEnded = "session:ended"

	// EventSessionDiscovered fires when discovery (internal/discovery,
	// D8) finds an externally-launched claude process not already in the
	// launch registry.
	EventSessionDiscovered = "session:discovered"

	// EventUpdateAvailable fires when internal/update's throttled GitHub
	// Releases check finds a newer version (D9).
	EventUpdateAvailable = "update:available"

	// EventViewChanged fires whenever a View's persisted fields change —
	// create, rename, delete, reorder, or any grouping/sort/filter/layout
	// update (D25, internal/view.ViewService, T27, not yet built, is the
	// sole emitter). One event for every kind of View mutation (not a
	// separate name per mutation type) mirrors EventSessionChanged's
	// "any persisted-field change" granularity rather than
	// EventSessionEnded's "distinct terminal transition" one, since no
	// View mutation needs materially different frontend handling the way
	// a session ending (moved to History) does.
	EventViewChanged = "view:changed"

	// EventGroupChanged fires whenever a custom Group's persisted fields
	// change — create, rename, delete, reorder, collapse, or a
	// group_members add/remove/move (design.md §8.2). Same emitter and
	// same "any mutation" granularity as EventViewChanged.
	EventGroupChanged = "group:changed"

	// ptyDataEventPrefix is the shared prefix for the per-session PTY
	// output event. Use PTYDataEvent(sessionID) to build the full name —
	// never concatenate the prefix inline.
	ptyDataEventPrefix = "pty:data:"
)

// PTYDataEvent returns the per-session Wails event name PTY output is
// streamed on: "pty:data:<sessionID>". internal/pty (producer) and
// lib/ipc (consumer, frontend mirror) must both derive the name through
// this function/its TS equivalent rather than hardcoding the "pty:data:"
// prefix.
func PTYDataEvent(sessionID string) string {
	return fmt.Sprintf("%s%s", ptyDataEventPrefix, sessionID)
}
