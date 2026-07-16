package config

import "fmt"

// app_state key constants (store.AppStateDAO). The table is a simple
// key-value store (key TEXT PRIMARY KEY, value TEXT) so it never needs a
// breaking migration as Phase 4 grows the persisted workspace-state scope
// (§14) — new state just adds a new key. Phase 1 only needs a couple of
// real keys; values are opaque JSON blobs owned by the caller (frontend
// Zustand persistence / app.go), store never interprets them.
const (
	// AppStateKeyWindowState holds the last known window geometry
	// (position/size/maximized) as a JSON blob.
	AppStateKeyWindowState = "window_state"

	// AppStateKeyRecentProjects holds the recent-folders list shown in
	// the launch flow (design.md §4.1 "Recent folders") as a JSON array.
	AppStateKeyRecentProjects = "recent_projects"

	// AppStateKeyPreferences holds miscellaneous user preferences
	// (Phase 3+ notification channels, theme, etc.) as a JSON blob.
	AppStateKeyPreferences = "preferences"

	// AppStateKeyUpdateLastChecked holds the unix-millisecond timestamp
	// (formatted as a decimal string, matching every other timestamp
	// column's unix-ms convention, D12) of the last time internal/update
	// attempted a GitHub Releases version check — read/written only by
	// internal/update to implement §10.16's "throttled (once per day)"
	// requirement.
	AppStateKeyUpdateLastChecked = "update_last_checked"

	// AppStateKeyWorkspaceSplitDefault holds the GLOBAL default
	// Explorer|Editor and Editor|Terminal split-pane ratios (opaque JSON
	// blob) a newly-expanded workspace falls back to before the user has
	// ever resized a specific session's panes (D25 point 5: split-pane
	// resize "persists PER-SESSION with a global default fallback"). A
	// specific session's own override uses WorkspaceSplitKeyForSession(id)
	// instead of a second dedicated constant here — see that function.
	AppStateKeyWorkspaceSplitDefault = "workspace_split_default"

	// workspaceSplitKeyPrefix is the shared prefix for a per-session
	// workspace split-pane app_state key. Use
	// WorkspaceSplitKeyForSession(sessionID) to build the full key — never
	// concatenate the prefix inline (mirrors PTYDataEvent's per-id
	// key-derivation pattern, events.go).
	workspaceSplitKeyPrefix = "workspace_split:"
)

// WorkspaceSplitKeyForSession returns the app_state key a specific
// session's workspace split-pane ratios persist under
// ("workspace_split:<sessionID>"), per D25 point 5's per-session
// persistence. Callers fall back to AppStateKeyWorkspaceSplitDefault when
// this key has never been set (store.AppStateDAO.Get returns ErrNotFound).
func WorkspaceSplitKeyForSession(sessionID string) string {
	return fmt.Sprintf("%s%s", workspaceSplitKeyPrefix, sessionID)
}
