package config

import (
	"fmt"
	"time"
)

// Phase 2 internal/fsys constants (T26, D23's virtualized-file-tree +
// lazy-watch spike verdict). Nothing in internal/fsys hardcodes these
// values inline (coding-standards.md Non-negotiables — no magic
// strings/numbers).
const (
	// MaxWatchedDirs caps how many directories internal/fsys will actively
	// hold an fsnotify watch on at once, app-wide, via the single shared
	// fsnotify.Watcher D23 mandates (Linux inotify's default
	// fs.inotify.max_user_instances is ~128 *watcher instances*, but more
	// relevantly each watched directory consumes one inotify watch
	// descriptor under fs.inotify.max_user_watches; macOS kqueue is far
	// tighter — one fd PER WATCHED FILE, not just per directory). D23's
	// own text starts this at "~2000 dirs, tunable" — kept here as the one
	// place that number is spelled. Beyond this cap, internal/fsys evicts
	// the least-recently-EXPANDED directory's watch (LRU, touched only by
	// an explicit Watch call — i.e. the user expanding that folder in the
	// Explorer — never by incoming fsnotify traffic) rather than adding a
	// new one unboundedly; the evicted directory's live updates pause
	// (surfaced via FsysChangeDTO.Paused, D23's "live-updates-paused
	// beyond N" degrade) instead of crashing or silently dropping updates.
	MaxWatchedDirs = 2000

	// FsysDebounceWindow is how long internal/fsys coalesces fsnotify
	// events fired for the same watched directory before emitting a single
	// fsys:changed:<sessionid> event to the frontend (D23: "debounce/
	// coalesce fsys events (150-300ms)" — protects against a single
	// logical save firing multiple raw fsnotify events, and against event
	// storms from `git checkout`/`npm install`/build output).
	FsysDebounceWindow = 200 * time.Millisecond

	// FsysEchoSuppressWindow is how long internal/fsys treats a path it
	// just wrote itself (FileTreeService.WriteFile) as "self-caused" — an
	// fsnotify event observed for that exact path within this window after
	// the write is filtered out of the batch before an fsys:changed event
	// is emitted, rather than being reported as an external change (D25
	// point 1: "internal/fsys must echo-suppress its own writes so the
	// editor's save doesn't trigger a tree-refresh loop"). Deliberately
	// longer than FsysDebounceWindow so a self-write's own (debounced)
	// event is still inside the suppression window by the time it fires.
	FsysEchoSuppressWindow = 1 * time.Second
)

// fsysChangedEventPrefix is the shared prefix for the per-session
// filesystem-change event (T26 point 8). Use FsysChangedEvent(sessionID)
// to build the full name — never concatenate the prefix inline (mirrors
// PTYDataEvent's per-id key-derivation pattern, events.go).
const fsysChangedEventPrefix = "fsys:changed:"

// FsysChangedEvent returns the per-session Wails event name internal/fsys
// emits on: "fsys:changed:<sessionID>". A watched directory is scoped to
// every live session whose FolderPath owns it (internal/fsys resolves
// this from internal/session's registry, see internal/fsys/pathvalidate.go)
// — internal/fsys (producer) and lib/ipc (consumer, frontend mirror) must
// both derive the name through this function/its TS equivalent rather
// than hardcoding the "fsys:changed:" prefix.
func FsysChangedEvent(sessionID string) string {
	return fmt.Sprintf("%s%s", fsysChangedEventPrefix, sessionID)
}
