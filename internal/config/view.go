package config

// GroupingMode is the per-View grouping-mode enum (design.md §7.3/§8.1,
// story 10). Stored in SQLite as TEXT (the string values below) on the
// views table's grouping_mode column (internal/store, D25/T24), never as
// a raw literal anywhere else. Derived modes (folder/repository/profile/
// branch/status) are COMPUTED client-side over the live session list
// (D25) — only Custom persists real group rows (internal/store.Group).
type GroupingMode string

const (
	// GroupingModeFolder groups by distinct folder path — the default
	// (business rule: "default grouping is by folder unless the user
	// overrides it per-View").
	GroupingModeFolder GroupingMode = "folder"
	// GroupingModeRepository groups by git repo root (distinct from
	// folder — a repo can contain multiple session folders/worktrees).
	GroupingModeRepository GroupingMode = "repository"
	// GroupingModeProfile groups by Claude profile.
	GroupingModeProfile GroupingMode = "profile"
	// GroupingModeBranch groups by git branch name.
	GroupingModeBranch GroupingMode = "branch"
	// GroupingModeStatus groups by session status (§2.2), fixed
	// urgency-ordered rather than alphabetical.
	GroupingModeStatus GroupingMode = "status"
	// GroupingModeCustom groups by user-defined groups (design.md §8.2) —
	// the only mode with real internal/store.Group rows.
	GroupingModeCustom GroupingMode = "custom"
)

// ValidGroupingModes lists every valid GroupingMode, in design.md §7.3's
// dropdown order (Folder default first).
var ValidGroupingModes = []GroupingMode{
	GroupingModeFolder,
	GroupingModeRepository,
	GroupingModeProfile,
	GroupingModeBranch,
	GroupingModeStatus,
	GroupingModeCustom,
}

// IsValid reports whether m is one of the known GroupingMode values.
func (m GroupingMode) IsValid() bool {
	for _, v := range ValidGroupingModes {
		if m == v {
			return true
		}
	}
	return false
}

// String implements fmt.Stringer.
func (m GroupingMode) String() string {
	return string(m)
}

// SortMode is the per-View sort-mode enum (design.md §7.3). Applied
// WITHIN each group, not across the whole grid — grouping is the primary
// axis, sort the secondary one (avoids an ambiguous "grouped but also
// globally sorted" state). Pinned cards are exempt (§6.3/D25 point 3).
type SortMode string

const (
	// SortModeRecent orders by launch time, newest first — the default.
	SortModeRecent SortMode = "recent"
	// SortModeName orders by title, A→Z.
	SortModeName SortMode = "name"
	// SortModeStatus surfaces Needs Input/Crashed first — a "what needs
	// me" ordering.
	SortModeStatus SortMode = "status"
	// SortModeDuration orders longest-running first.
	SortModeDuration SortMode = "duration"
)

// ValidSortModes lists every valid SortMode, in design.md §7.3's dropdown
// order (Recent default first).
var ValidSortModes = []SortMode{
	SortModeRecent,
	SortModeName,
	SortModeStatus,
	SortModeDuration,
}

// IsValid reports whether m is one of the known SortMode values.
func (m SortMode) IsValid() bool {
	for _, v := range ValidSortModes {
		if m == v {
			return true
		}
	}
	return false
}

// String implements fmt.Stringer.
func (m SortMode) String() string {
	return string(m)
}

// DefaultViewID/DefaultViewName identify the single View seeded on first
// run (D25, internal/store/migrations/0002_views_groups.sql's INSERT) —
// kept here so internal/view (T27, not yet built) and any other future Go
// code that needs to reference "the default View" never re-derives or
// re-guesses this id/name. The .sql migration's INSERT must stay in
// lockstep with these two literals manually (migration files can't import
// Go constants — same cross-language literal-duplication pattern already
// accepted in D21 for install.sh/install.ps1).
const (
	DefaultViewID   = "default"
	DefaultViewName = "All Sessions"
)
