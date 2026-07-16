// Package fsys implements CMC's Phase 2 Expanded Workspace file tree
// (task-board.md T26, design.md §5.2a, project-context.md D23/D25):
// directory listing merged with internal/git's per-file status
// decorations, inline search over an already-fetched listing, immediate
// file read/write, and a lazy-watch fsnotify strategy that pushes
// fsys:changed:<sessionID> events to the frontend when a watched
// directory's contents change.
//
// D23's watch strategy (mandatory, not a style choice):
//   - ONE shared fsnotify.Watcher for the whole app (watcher.go/
//     watchmanager.go) — OS watch-handle limits (Linux inotify, macOS
//     kqueue) make one-watcher-per-directory unscalable.
//   - LAZY-watch: a directory is only added to the watcher when the user
//     expands it in the Explorer (FileTreeService.Watch), never an eager
//     full-tree walk on session/workspace open.
//   - A watch-cap (config.MaxWatchedDirs) with LRU eviction of the
//     least-recently-EXPANDED directory when the cap is exceeded — the
//     evicted directory's live updates pause rather than the app crashing
//     or silently dropping updates; the pause state is surfaced in
//     FsysChangeDTO so the frontend can show it.
//   - Debounce/coalesce (config.FsysDebounceWindow) raw fsnotify events
//     per directory before emitting one fsys:changed event.
//
// Every path argument crossing the IPC boundary (List/Search/ReadFile/
// WriteFile/Watch/Unwatch) is validated to resolve inside a currently-live
// session's own folder (pathvalidate.go) before touching the filesystem —
// the IPC boundary is a trust boundary (coding-standards.md Security
// musts), and this is what rejects a "../../../etc/passwd"-style escape
// regardless of what the frontend sends.
//
// FileTreeService (service.go) is the bound-method service (D5 IPC
// pattern, D15-compliant — no context.Context parameter on any bound
// method); internal/app.App delegates to it exactly as it already does
// for SessionService/GitService/ProfileService (see internal/app/app.go).
package fsys
