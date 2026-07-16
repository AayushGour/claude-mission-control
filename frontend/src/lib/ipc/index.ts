/**
 * lib/ipc — typed wrappers over the generated `wailsjs` bindings, plus a
 * central Wails event-subscription registry. Event/method name constants
 * here must stay string-for-string identical to the Go `internal/config`
 * constants (coding-standards.md D5/D6, Naming conventions).
 *
 * Delivered by T4 (task-board.md).
 */

// Event constants — must match Go internal/config/events.go exactly
export {
  EVENT_SESSION_CHANGED,
  EVENT_SESSION_ENDED,
  EVENT_SESSION_DISCOVERED,
  EVENT_UPDATE_AVAILABLE,
  EVENT_VIEW_CHANGED,
  EVENT_GROUP_CHANGED,
  ptyDataEventName,
  fsysChangedEventName,
} from './events'

// Central event registry — typed subscription API
export { eventRegistry } from './registry'

// SessionDTO's single canonical definition lives in ./session (T6),
// matching internal/session.SessionDTO's `json` tags exactly; ./registry
// re-exports the same type rather than declaring its own.
export * from './session'

// UpdateAvailableDTO from internal/update (T20)
export * from './update'

// ViewService wrappers and DTOs (internal/view, T27)
export * from './view'

// FileTreeService wrappers and DTOs (internal/fsys, T26)
export * from './fsys'

// Workspace split-pane persistence wrappers (internal/app, T32/D25/D26)
export * from './workspace'

// Service wrapper stubs (TODO: implement as tasks T9–T10 wire up their bindings)
export * from './profile'
export * from './git'
export * from './system'
