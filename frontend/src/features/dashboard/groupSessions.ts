/**
 * Client-side session grouping/sorting (design.md §7.3/§8.1, Decision D25:
 * "grouping/sorting/filtering computation stays client-side"). Extends
 * Phase 1's folder-only `groupSessionsByFolder` (T14) to cover every
 * `GroupingMode` (folder/repository/profile/branch/status/custom) — the
 * backend (`ViewService`, T27) only PERSISTS which mode a View has chosen;
 * it never computes the grouped result itself.
 *
 * Pure, framework-free functions only — no React, no Zustand, no IPC calls
 * (testable in isolation, coding-standards.md separation of concerns). The
 * one piece of derived-grouping *ephemeral* UI state this module can't own
 * (per-group collapse for folder/repository/profile/branch/status, which
 * has no backing `groups` DB row, T31 scoping note) is merged in by the
 * caller (`features/views`), not here.
 */
import type { SessionDTO } from '../../lib/ipc'
import type { GroupDTO, GroupingMode, SortMode } from '../../lib/ipc'
import { getStatusMeta } from '../session-card/constants'
import { STATUS_GROUP_ORDER, UNGROUPED_LABEL } from './constants'

export interface SessionGroup {
  /** Group header text, e.g. "cmc-backend/" (trailing slash per design.md §3.1 wireframe). */
  label: string
  sessions: SessionDTO[]
  /**
   * The real persisted Group id — present only for CUSTOM-mode groups
   * (design.md §8.2). Derived groupings (folder/repository/profile/
   * branch/status) have no backing `groups` DB row (D25) and this is
   * `undefined` for them; callers use this to know whether Rename/Delete/
   * persisted-Collapse are even applicable (§8.3: "Rename/Delete are
   * Custom-only").
   */
  groupId?: string
  /** True for the synthetic "Ungrouped" bucket (folder-less/repo-less/
   * branch-less/profile-less sessions, or — in Custom mode — sessions with
   * no group membership). Never itself rename/delete-able. */
  isUngrouped?: boolean
  /**
   * Collapse state as known to `groupSessions.ts` itself: for Custom-mode
   * groups this is the real backend `GroupDTO.collapsed` value (a pure
   * function of the inputs, safe to compute here); for every derived mode
   * it's always `false` — those groups' collapse state lives in
   * `useViewStore` (client-only, T31 scoping note) and must be merged in
   * by the caller, not decided here.
   */
  collapsed: boolean
}

/**
 * Derives a group label from a session's folder path — the last non-empty
 * path segment, matching `SessionCard`'s own folder-basename convention
 * (see `features/session-card/SessionCard.tsx`'s `displayTitle` fallback)
 * so the two surfaces never disagree about what a folder is "called".
 */
function folderLabel(session: SessionDTO): string {
  const base = session.folderPath.split('/').filter(Boolean).pop()
  return base ? `${base}/` : UNGROUPED_LABEL
}

/** design.md §8.1 "Repository": one group per git repo root. */
function repositoryLabel(session: SessionDTO): string {
  return session.repo.trim() || UNGROUPED_LABEL
}

/** design.md §8.1 "Profile": one group per Claude profile. */
function profileLabel(session: SessionDTO): string {
  return session.profile.trim() || UNGROUPED_LABEL
}

/** design.md §8.1 "Branch": one group per git branch name. */
function branchLabel(session: SessionDTO): string {
  return session.branch.trim() || UNGROUPED_LABEL
}

/**
 * Buckets `sessions` by `labelFn`, sorted alphabetically by label with
 * `UNGROUPED_LABEL` sorted last regardless of alphabetical order (it's a
 * fallback bucket, not a "real" group name, so it shouldn't interleave
 * with real groups). Within a group, session order is preserved from the
 * input. Shared by every derived (non-status, non-custom) grouping mode —
 * folder/repository/profile/branch all follow this exact same shape
 * (DRY: one bucketing implementation, not four near-identical copies).
 */
function bucketSessions(sessions: SessionDTO[], labelFn: (session: SessionDTO) => string): SessionGroup[] {
  const map = new Map<string, SessionDTO[]>()
  for (const session of sessions) {
    const label = labelFn(session)
    const group = map.get(label)
    if (group) {
      group.push(session)
    } else {
      map.set(label, [session])
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === UNGROUPED_LABEL) return 1
      if (b === UNGROUPED_LABEL) return -1
      return a.localeCompare(b)
    })
    .map(([label, groupSessions]) => ({
      label,
      sessions: groupSessions,
      isUngrouped: label === UNGROUPED_LABEL,
      collapsed: false,
    }))
}

/** design.md §8.1 "Folder" (default) — Phase 1's original grouping, unchanged behavior. */
export function groupSessionsByFolder(sessions: SessionDTO[]): SessionGroup[] {
  return bucketSessions(sessions, folderLabel)
}

/** design.md §8.1 "Repository" — distinct from folder (a repo can contain multiple session folders/worktrees). */
export function groupSessionsByRepository(sessions: SessionDTO[]): SessionGroup[] {
  return bucketSessions(sessions, repositoryLabel)
}

/** design.md §8.1 "Profile". */
export function groupSessionsByProfile(sessions: SessionDTO[]): SessionGroup[] {
  return bucketSessions(sessions, profileLabel)
}

/** design.md §8.1 "Branch". */
export function groupSessionsByBranch(sessions: SessionDTO[]): SessionGroup[] {
  return bucketSessions(sessions, branchLabel)
}

/**
 * design.md §8.1 "Status" — group order is fixed by urgency
 * (`STATUS_GROUP_ORDER`), not alphabetical, so the most actionable groups
 * surface first. Every session always has a known status (backend enum),
 * so there's no Ungrouped bucket here.
 */
export function groupSessionsByStatus(sessions: SessionDTO[]): SessionGroup[] {
  const map = new Map<string, SessionDTO[]>()
  for (const session of sessions) {
    const group = map.get(session.status)
    if (group) {
      group.push(session)
    } else {
      map.set(session.status, [session])
    }
  }

  const orderIndex = (status: string): number => {
    const idx = STATUS_GROUP_ORDER.indexOf(status as (typeof STATUS_GROUP_ORDER)[number])
    return idx === -1 ? STATUS_GROUP_ORDER.length : idx
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => orderIndex(a) - orderIndex(b))
    .map(([status, groupSessions]) => ({
      label: getStatusMeta(status).label,
      sessions: groupSessions,
      collapsed: false,
    }))
}

/**
 * design.md §8.2 "Custom" — groups are real persisted `GroupDTO`s
 * (backend-owned position/collapsed/membership), rendered in their
 * existing position order (already position-sorted by
 * `store.GroupDAO.ListByView`, D26). A session belongs to exactly one
 * custom group at a time (`group_members`, keyed by the session's
 * `folderPath` per D26's `session_key` design); anything with no
 * membership row is "Ungrouped" by definition — always rendered last, one
 * implicit bucket, never itself a real Group row.
 */
export function groupSessionsByCustom(sessions: SessionDTO[], groups: GroupDTO[]): SessionGroup[] {
  const groupIdBySessionKey = new Map<string, string>()
  for (const group of groups) {
    for (const memberKey of group.members) {
      groupIdBySessionKey.set(memberKey, group.id)
    }
  }

  const sessionsByGroupId = new Map<string, SessionDTO[]>()
  const ungrouped: SessionDTO[] = []
  for (const session of sessions) {
    const groupId = groupIdBySessionKey.get(session.folderPath)
    if (groupId) {
      const bucket = sessionsByGroupId.get(groupId)
      if (bucket) {
        bucket.push(session)
      } else {
        sessionsByGroupId.set(groupId, [session])
      }
    } else {
      ungrouped.push(session)
    }
  }

  const result: SessionGroup[] = groups.map((group) => ({
    label: group.name,
    sessions: sessionsByGroupId.get(group.id) ?? [],
    groupId: group.id,
    collapsed: group.collapsed,
  }))

  result.push({
    label: UNGROUPED_LABEL,
    sessions: ungrouped,
    isUngrouped: true,
    collapsed: false,
  })

  return result
}

/**
 * Single dispatcher over every `GroupingMode` (design.md §7.3's `Group:
 * <mode> ▾` control) — the one place a caller needs to know about to
 * re-cluster the live session list for any mode. `customGroups` is only
 * read when `mode === 'custom'`.
 */
export function groupSessions(
  sessions: SessionDTO[],
  mode: GroupingMode,
  customGroups: GroupDTO[] = [],
): SessionGroup[] {
  switch (mode) {
    case 'repository':
      return groupSessionsByRepository(sessions)
    case 'profile':
      return groupSessionsByProfile(sessions)
    case 'branch':
      return groupSessionsByBranch(sessions)
    case 'status':
      return groupSessionsByStatus(sessions)
    case 'custom':
      return groupSessionsByCustom(sessions, customGroups)
    case 'folder':
    default:
      return groupSessionsByFolder(sessions)
  }
}

/**
 * A stable identity string for a `SessionGroup`, used both as the derived-
 * grouping collapse-state key (`useViewStore`, client-only per this file's
 * own doc comment) and as the React key on group-header elements — one
 * "what identifies a group" definition, not two independently-maintained
 * ones. Custom groups use their real `groupId` (stable across a re-sort);
 * derived groups use `<mode>:<label>` (labels are unique within one mode's
 * output by construction, since `bucketSessions`/`groupSessionsByStatus`
 * key their own Maps by that exact label).
 */
export function sessionGroupKey(mode: GroupingMode, group: SessionGroup): string {
  return group.groupId ? `custom:${group.groupId}` : `${mode}:${group.label}`
}

const STATUS_SORT_PRIORITY: Record<string, number> = Object.fromEntries(
  STATUS_GROUP_ORDER.map((status, index) => [status, index]),
)

/** design.md §2.1 Assumption #5 fallback, mirrored from `SessionCard`'s own
 * `displayTitle` — kept local rather than imported so `groupSessions.ts`
 * (dashboard) doesn't reach into `session-card`'s non-exported internals;
 * the two independently implement the identical fallback rule. */
function sortableTitle(session: SessionDTO): string {
  if (session.title.trim().length > 0) return session.title
  return session.folderPath.split('/').filter(Boolean).pop() ?? session.folderPath
}

/**
 * Sorts sessions *within* one group (design.md §7.3's `Sort: <mode> ▾`
 * control — sort is the secondary axis, applied per-group, never across
 * the whole grid). Pinned cards are exempt from automatic sort per §7.3 —
 * that's a `features/layout-engine` (T30) concern once pin/layout lands;
 * this function has no pin awareness of its own.
 */
export function sortSessionsWithinGroup(sessions: SessionDTO[], mode: SortMode): SessionDTO[] {
  const sorted = [...sessions]
  switch (mode) {
    case 'name':
      sorted.sort((a, b) => sortableTitle(a).localeCompare(sortableTitle(b)))
      break
    case 'status':
      sorted.sort(
        (a, b) =>
          (STATUS_SORT_PRIORITY[a.status] ?? STATUS_GROUP_ORDER.length) -
          (STATUS_SORT_PRIORITY[b.status] ?? STATUS_GROUP_ORDER.length),
      )
      break
    case 'duration':
      // Longest-running first = earliest launchTime first.
      sorted.sort((a, b) => a.launchTime - b.launchTime)
      break
    case 'recent':
    default:
      sorted.sort((a, b) => b.launchTime - a.launchTime)
      break
  }
  return sorted
}
