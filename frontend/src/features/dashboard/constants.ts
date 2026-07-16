/**
 * features/dashboard constants (coding-standards.md: no magic
 * strings/numbers inline — every literal used more than once or that
 * carries meaning lives here).
 */
import type { GroupingMode, SortMode } from '../../lib/ipc'
import type { SessionStatus } from '../session-card/constants'

/**
 * App version shown in the status bar (design.md §3.1). No real
 * versioning/update-check exists yet (that's Phase 1.5/T20's
 * `internal/update`) — this is a deliberate placeholder, not a computed
 * value, until T20 wires a real one in.
 */
export const APP_VERSION = 'v0.1.0'

/** Phase 1 has exactly one static View (multi-View is Phase 2, story 9). */
export const DEFAULT_VIEW_NAME = 'All Sessions'

/**
 * The seeded default View's id (design.md §7, T27/D26). Must stay
 * string-for-string identical to Go `internal/config.DefaultViewID`
 * ("default") — the migration can't import Go constants across the
 * IPC/language boundary, so this literal is the frontend half of the same
 * cross-language duplication precedent D26/D21 already documented for
 * `DefaultViewID`/`DefaultViewName`; change both sides together.
 */
export const DEFAULT_VIEW_ID = 'default'

/** Group label for sessions with no resolvable folder-path segment. */
export const UNGROUPED_LABEL = 'Ungrouped'

/** Plausible skeleton-card count while the initial session list loads (design.md §3.4). */
export const SKELETON_CARD_COUNT = 3

/**
 * Status-grouping display order (design.md §8.1 — "fixed by urgency ...
 * rather than alphabetical, so the most actionable groups surface
 * first"). Single source for this ordering — `groupSessions.ts` and any
 * status-sort logic both read from here rather than re-deriving it.
 */
export const STATUS_GROUP_ORDER: SessionStatus[] = [
  'needs-input',
  'crashed',
  'just-launched',
  'running',
  'finished',
]

/** Group-control dropdown option labels (design.md §7.3/§8.1), 1:1 with `GroupingMode`. */
export const GROUPING_MODE_LABELS: Record<GroupingMode, string> = {
  folder: 'Folder',
  repository: 'Repository',
  profile: 'Profile',
  branch: 'Branch',
  status: 'Status',
  custom: 'Custom',
}

/** Sort-control dropdown option labels (design.md §7.3), 1:1 with `SortMode`. */
export const SORT_MODE_LABELS: Record<SortMode, string> = {
  recent: 'Recent',
  name: 'Name',
  status: 'Status',
  duration: 'Duration',
}

/** Ordered `GroupingMode` options for the Group dropdown (design.md §7.3). */
export const GROUPING_MODE_OPTIONS: GroupingMode[] = [
  'folder',
  'repository',
  'profile',
  'branch',
  'status',
  'custom',
]

/** Ordered `SortMode` options for the Sort dropdown (design.md §7.3). */
export const SORT_MODE_OPTIONS: SortMode[] = ['recent', 'name', 'status', 'duration']
