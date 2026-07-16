/**
 * Event name constants — MUST stay string-for-string identical to
 * internal/config/events.go (D5 IPC pattern, coding-standards.md Naming conventions).
 *
 * This is a MANUAL-SYNC RISK: these are hardcoded strings, not auto-generated.
 * If you add/remove/rename an event in Go, update this file too.
 *
 * See: /internal/config/events.go
 */

/**
 * EventSessionChanged fires whenever a Session's persisted fields change
 * (status, context usage, branch, ...). Payload: the updated Session DTO.
 */
export const EVENT_SESSION_CHANGED = 'session:changed'

/**
 * EventSessionEnded fires when a Session transitions to a terminal state
 * (finished or crashed) and has been moved to History.
 */
export const EVENT_SESSION_ENDED = 'session:ended'

/**
 * EventSessionDiscovered fires when discovery (internal/discovery, D8) finds
 * an externally-launched claude process not already in the launch registry.
 */
export const EVENT_SESSION_DISCOVERED = 'session:discovered'

/**
 * EventUpdateAvailable fires when internal/update's throttled GitHub Releases
 * check finds a newer version (D9).
 */
export const EVENT_UPDATE_AVAILABLE = 'update:available'

/**
 * EventViewChanged fires whenever a View's persisted fields change —
 * create, rename, delete, reorder, or any grouping/sort/filter/layout update.
 */
export const EVENT_VIEW_CHANGED = 'view:changed'

/**
 * EventGroupChanged fires whenever a custom Group's persisted fields change —
 * create, rename, delete, reorder, collapse, or a group_members add/remove/move.
 */
export const EVENT_GROUP_CHANGED = 'group:changed'

/**
 * PTY data event prefix for per-session terminal output: "pty:data:<sessionID>".
 * Use ptyDataEventName() to build the full name — never concatenate inline.
 */
const PTY_DATA_EVENT_PREFIX = 'pty:data:'

/**
 * Filesystem change event prefix for per-session file updates: "fsys:changed:<sessionID>".
 * Use fsysChangedEventName() to build the full name — never concatenate inline.
 */
const FSYS_CHANGED_EVENT_PREFIX = 'fsys:changed:'

/**
 * Return the per-session PTY data event name: "pty:data:<sessionID>".
 * Must match internal/config.PTYDataEvent(sessionID) exactly.
 */
export function ptyDataEventName(sessionID: string): string {
  return `${PTY_DATA_EVENT_PREFIX}${sessionID}`
}

/**
 * Return the per-session filesystem-change event name: "fsys:changed:<sessionID>".
 * Must match internal/config.FsysChangedEvent(sessionID) exactly.
 */
export function fsysChangedEventName(sessionID: string): string {
  return `${FSYS_CHANGED_EVENT_PREFIX}${sessionID}`
}
