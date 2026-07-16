package fsys

// DirEntryDTO is one row of a directory listing (FileTreeService.List/
// Search), merged with internal/git's FileStatus decorations where
// applicable (design.md §5.2a). Field names carry `json` tags so Wails'
// generated TypeScript uses camelCase (coding-standards.md Naming
// conventions — matches SessionDTO/GitStatusDTO/FileStatusDTO's existing
// convention).
type DirEntryDTO struct {
	// Name is the entry's base filename (no path segments).
	Name string `json:"name"`

	// Path is the entry's absolute filesystem path.
	Path string `json:"path"`

	// IsDir reports whether the entry is a directory.
	IsDir bool `json:"isDir"`

	// GitStatus is the UI-level decoration letter (M/U/D/R, see
	// git.FileStatusDTO) for a FILE entry, or "" if the file has no
	// pending change or the containing folder isn't a git repository.
	// Always "" for directory entries — see HasChangedDescendant instead.
	GitStatus string `json:"gitStatus,omitempty"`

	// HasChangedDescendant reports whether a DIRECTORY entry contains at
	// least one descendant file with a pending git change, per design.md
	// §5.2a's "directory with any changed descendant shows a small
	// neutral dot ... an aggregate, not a specific state". Always false
	// for file entries.
	HasChangedDescendant bool `json:"hasChangedDescendant,omitempty"`
}

// WatchStateDTO is returned by FileTreeService.Watch, reporting whether
// the requested directory is now actively live-updating.
type WatchStateDTO struct {
	// Folder is the absolute path that was watched.
	Folder string `json:"folder"`

	// Watching reports whether folder now has a live fsnotify watch.
	// False only if the watch call itself failed (e.g. the directory
	// stopped existing between validation and the watcher.Add call) —
	// exceeding the watch-cap does NOT make the just-requested directory
	// unwatched, it evicts a different (least-recently-expanded) one
	// instead (see config.MaxWatchedDirs's doc comment).
	Watching bool `json:"watching"`
}

// FsysChangeDTO is the payload of an fsys:changed:<sessionID> event
// (config.FsysChangedEvent). Paused distinguishes "this directory's
// contents actually changed" (Paused: false, the normal case) from "this
// directory's watch was evicted by the watch-cap and it will no longer
// live-update until re-expanded" (Paused: true, D23's "live-updates-
// paused beyond N" degrade) — the frontend uses Paused to decide whether
// to refetch a listing or just show a paused indicator.
type FsysChangeDTO struct {
	// Folder is the absolute path of the affected directory.
	Folder string `json:"folder"`

	// Paused reports whether this directory's live updates were just
	// paused (watch-cap eviction) rather than the directory's contents
	// having actually changed.
	Paused bool `json:"paused"`
}
