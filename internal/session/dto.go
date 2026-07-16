package session

import (
	"fmt"
	"path/filepath"

	"cmc/internal/store"
)

// SessionDTO is the JSON shape returned to the frontend by every
// SessionService bound method (D5 IPC pattern). Field names carry `json`
// tags so Wails' generated TypeScript uses camelCase (coding-standards.md
// Naming conventions; verified against Wails v2's binding generator,
// which requires json tags to include a struct field in the generated
// bindings at all).
//
// Internal-only bookkeeping fields that D7 reconciliation needs (pid,
// process_create_time, cwd, last_heartbeat) are deliberately NOT exposed
// here — they live in store.Session and are consumed by
// internal/reconcile (T8), never by the frontend.
type SessionDTO struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	FolderPath string `json:"folderPath"`
	Repo       string `json:"repo"`
	Profile    string `json:"profile"`
	// LaunchTime is a unix-millisecond timestamp (matches store's
	// persisted convention, D12) so the frontend can derive "active
	// duration" itself (architecture.md Data model: "active_duration
	// (derived)") without CMC re-deriving it server-side every poll.
	LaunchTime        int64  `json:"launchTime"`
	Status            string `json:"status"`
	ContextCurrent    int    `json:"contextCurrent"`
	ContextMax        int    `json:"contextMax"`
	Branch            string `json:"branch"`
	NotificationState string `json:"notificationState"`
}

// ToDTO projects a persisted store.Session onto the frontend-facing DTO.
// Exported (not just for this package's own List/Launch/lifecycle call
// sites) so internal/reconcile (T8, D7) can emit the exact same shape for
// orphan-badge/crash-reconciliation events without duplicating this
// projection (coding-standards.md DRY) — reconcile runs at startup before
// any SessionService/registry entry exists for the sessions it's
// reconciling, so it must build the DTO straight from store.Session too.
func ToDTO(s store.Session) SessionDTO {
	return SessionDTO{
		ID:                s.ID,
		Title:             s.Title,
		FolderPath:        s.FolderPath,
		Repo:              s.Repo,
		Profile:           s.Profile,
		LaunchTime:        s.LaunchTime.UnixMilli(),
		Status:            string(s.Status),
		ContextCurrent:    s.ContextCurrent,
		ContextMax:        s.ContextMax,
		Branch:            s.Branch,
		NotificationState: s.NotificationState,
	}
}

// untitledSessionFormat backs project-context.md Assumption #5: the
// conversation-title source is still open (flagged to product-engineer),
// so every session launched through CMC gets this fallback title until
// that's resolved — the card must never render blank.
const untitledSessionFormat = "Untitled session — %s"

// DefaultTitle returns the Assumption #5 fallback title for a session,
// derived from the folder's base name. Exported so internal/discovery
// (T7) applies the exact same fallback-title convention to
// externally-discovered sessions as Launch does for CMC-launched ones,
// rather than duplicating the "Untitled session — <folder>" format
// (coding-standards.md DRY).
func DefaultTitle(folder string) string {
	return fmt.Sprintf(untitledSessionFormat, filepath.Base(folder))
}
