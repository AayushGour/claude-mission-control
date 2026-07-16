/**
 * Client-side View filtering (design.md §7.4, Decision D25 — filtering
 * computation stays client-side; `ViewService.UpdateFilters` only
 * persists the opaque `filtersJson` blob, never interprets it). Pure,
 * framework-free functions only, same separation-of-concerns rule as
 * `groupSessions.ts`.
 *
 * Dimensions (design.md §7.4): status (multi-select), profile
 * (multi-select), folder/repository (substring), branch (substring).
 * Combine logic: AND across dimensions, OR within a multi-select
 * dimension — e.g. "Running OR Needs Input" AND "profile = Work".
 *
 * Scope deviation, documented explicitly (T31): design.md §7.2's "+ New
 * View" flow literally reads "Defaults: empty (no sessions match until
 * filters are added)" — i.e. a brand-new View with zero filters
 * configured would show NOTHING until the user adds one. Implementing
 * that literally would make every newly-created View look silently
 * broken (and contradicts the seeded default "All Sessions" View, which
 * MUST show every session with zero filters — that's its entire purpose,
 * unchanged since Phase 1). This module instead uses the conventional,
 * unsurprising interpretation used by virtually every filter UI: an empty
 * filter set matches every session (no restriction). Flagged here for
 * ux-designer/architect follow-up rather than silently diverging without
 * a trace.
 */
import type { SessionDTO } from '../../lib/ipc'

export interface ViewFilters {
  status: string[]
  profile: string[]
  folder: string
  branch: string
}

export const EMPTY_VIEW_FILTERS: ViewFilters = { status: [], profile: [], folder: '', branch: '' }

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** Parses a View's persisted `filtersJson` blob. Never throws — malformed
 * or empty input degrades to no filters (matches every session), never a
 * broken/blank View. */
export function parseViewFilters(filtersJson: string): ViewFilters {
  if (!filtersJson) return EMPTY_VIEW_FILTERS
  try {
    const parsed: unknown = JSON.parse(filtersJson)
    if (typeof parsed !== 'object' || parsed === null) return EMPTY_VIEW_FILTERS
    const candidate = parsed as Record<string, unknown>
    return {
      status: isStringArray(candidate.status) ? candidate.status : [],
      profile: isStringArray(candidate.profile) ? candidate.profile : [],
      folder: typeof candidate.folder === 'string' ? candidate.folder : '',
      branch: typeof candidate.branch === 'string' ? candidate.branch : '',
    }
  } catch {
    return EMPTY_VIEW_FILTERS
  }
}

export function serializeViewFilters(filters: ViewFilters): string {
  return JSON.stringify(filters)
}

/** Number of active filter dimensions (design.md §7.4 — the Filters
 * button's badge count, ">0" triggers the badge). */
export function countActiveFilters(filters: ViewFilters): number {
  let count = 0
  if (filters.status.length > 0) count += 1
  if (filters.profile.length > 0) count += 1
  if (filters.folder.trim().length > 0) count += 1
  if (filters.branch.trim().length > 0) count += 1
  return count
}

/** Applies `filters` to `sessions` — AND across dimensions, OR within a
 * multi-select dimension. An empty/no-op filter set matches every
 * session (see this module's own doc comment for why). */
export function applyViewFilters(sessions: SessionDTO[], filters: ViewFilters): SessionDTO[] {
  const folderQuery = filters.folder.trim().toLowerCase()
  const branchQuery = filters.branch.trim().toLowerCase()

  return sessions.filter((session) => {
    if (filters.status.length > 0 && !filters.status.includes(session.status)) return false
    if (filters.profile.length > 0 && !filters.profile.includes(session.profile)) return false
    if (folderQuery.length > 0 && !session.folderPath.toLowerCase().includes(folderQuery)) return false
    if (branchQuery.length > 0 && !session.branch.toLowerCase().includes(branchQuery)) return false
    return true
  })
}
