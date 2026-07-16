/**
 * Session grid (design.md §3.1 main dashboard area, extended by §7/§8 for
 * Phase 2): sessions grouped per the active View's grouping mode
 * (folder/repository/profile/branch/status/custom, computed client-side
 * by `groupSessions.ts`, D25) and sorted within each group per the active
 * View's sort mode. Each group renders its own `LayoutGrid`
 * (`features/layout-engine`, T30 — `react-grid-layout`, D24) for
 * drag/resize/pin, fed a per-group slice of the active View's single
 * shared `layoutJson` blob (`LayoutGrid`'s own doc comment: "each
 * persisting its own slice ... coordinates are local to each grid
 * instance, which is valid because react-grid-layout only needs `i` to be
 * unique within one instance, not across instances"). `GroupHeader`
 * renders as a plain DOM sibling directly above each group's grid
 * (`LayoutGrid`'s coordination note: `react-grid-layout` positions every
 * item via an absolute transform it computes itself, so there's no native
 * CSS Grid to hang a shared-flat-grid header on — one `LayoutGrid` per
 * rendered group is the real shape).
 *
 * CRITICAL correctness requirement (story 10 AC, design.md §8.1/§8.4):
 * switching grouping mode, collapsing/reordering a group, or moving a
 * card between custom groups must NEVER lose a session's live terminal
 * (its embedded xterm.js/PTY connection is expensive to recreate and a
 * re-group is purely a visual reflow).
 *
 *  - Collapse: `LayoutGrid`'s own `collapsed` prop hides the grid body via
 *    CSS (`max-h-0 overflow-hidden` + `aria-hidden`), never by omitting it
 *    from the tree — its cards, and their `LayoutGrid` instance, stay
 *    mounted.
 *  - Group reorder / custom-group create-delete-rename: each group's
 *    wrapper `<div key={sessionGroupKey(...)}>` is a flat sibling of every
 *    other group's wrapper, all direct children of ONE outer container
 *    (`.map()` over one array, no extra nesting) — reordering that array
 *    changes DOM position, not component identity, so React moves the
 *    existing `LayoutGrid`/`SessionCard` subtrees rather than remounting
 *    them (verified by `SessionGrid.test.tsx`'s ref-identity tests).
 *  - Grouping-MODE switch: this is the one case where a session's group
 *    key (and therefore its `LayoutGrid` parent) genuinely changes
 *    identity — e.g. moving from a `folder:...` group to a
 *    `repository:...` group is, by construction, a different `LayoutGrid`
 *    instance. Rather than fight `react-grid-layout`'s one-container-per-
 *    instance requirement (hand-rolling cross-container drag would be
 *    exactly the "second drag path" D24 forbids), the actual *expensive*
 *    resource is protected one layer lower: `lib/terminal` (T32) keeps
 *    each session's live xterm.js instance + `pty:data` subscription in a
 *    module-level registry, independent of whichever React component
 *    currently renders a `TerminalView` for it, and reparents (a real DOM
 *    move) rather than recreates it even across a full remount within the
 *    same commit (see `lib/terminal/terminalHost.ts`'s module doc). So a
 *    mode switch may remount a `SessionCard`'s own lightweight React state
 *    (e.g. a locally-cleared notification flag), but never re-creates the
 *    terminal/PTY — the thing this AC actually protects.
 *    `SessionGrid.test.tsx` verifies this at the terminal-host level (the
 *    correct level, given the architecture), not by asserting
 *    `SessionCard` fiber identity across a mode switch.
 */
import type { GroupDTO, GroupingMode, SessionDTO, SortMode } from '../../lib/ipc'
import { applySortOrder, LayoutGrid, parseLayout, reconcileLayout, serializeLayout, type LayoutItem } from '../layout-engine'
import { GroupHeader } from '../views/GroupHeader'
import { moveItem } from '../views/reorder'
import { groupSessions, sessionGroupKey, sortSessionsWithinGroup, type SessionGroup } from './groupSessions'

/** Wires `SessionCard`'s "Move to Group" overflow item (design.md §8.2) —
 * `onCreateGroup` supports the "+ New Group" option inline in that same menu. */
export interface MoveToGroupConfig {
  groups: GroupDTO[]
  onMove: (session: SessionDTO, groupId: string) => void
  onCreateGroup: (name: string) => Promise<GroupDTO>
}

export interface SessionGridProps {
  sessions: SessionDTO[]
  /** Defaults to 'folder' — Phase 1's original single mode, so existing
   * callers that don't pass this keep working unchanged. */
  groupingMode?: GroupingMode
  sortMode?: SortMode
  /** The active View's custom groups (design.md §8.2). Read for the
   * grid's own rendering only when `groupingMode === 'custom'`, but ALSO
   * always forwarded to each card's Move-to-Group menu regardless of the
   * currently displayed mode — custom-group membership is independent of
   * which mode is currently on screen. */
  customGroups?: GroupDTO[]
  /** The active View's persisted layout blob (design.md §6, D24 — one
   * commit-on-drag-end blob per View) and its writer. Both optional so
   * `SessionGrid` stays testable without a real View context — falls back
   * to an ephemeral, unpersisted auto-placed layout when absent. */
  layoutJson?: string
  onLayoutChange?: (layoutJson: string) => void
  onExpand?: (session: SessionDTO) => void
  /** Derived-grouping (non-custom) collapse override — client-only state
   * (`useViewStore`, T31 scoping note); custom groups' own `collapsed`
   * field (already baked into `SessionGroup` by `groupSessions.ts`) always
   * applies regardless of this. */
  isGroupCollapsed?: (mode: GroupingMode, group: SessionGroup) => boolean
  onToggleGroupCollapse?: (mode: GroupingMode, group: SessionGroup) => void
  /** Custom-group-only header actions (design.md §8.3). */
  onRenameGroup?: (groupId: string, name: string) => void
  onDeleteGroup?: (groupId: string) => void
  onReorderGroups?: (groupIds: string[]) => void
  moveToGroup?: MoveToGroupConfig
}

export function SessionGrid({
  sessions,
  groupingMode = 'folder',
  sortMode = 'recent',
  customGroups = [],
  layoutJson = '',
  onLayoutChange,
  onExpand,
  isGroupCollapsed,
  onToggleGroupCollapse,
  onRenameGroup,
  onDeleteGroup,
  onReorderGroups,
  moveToGroup,
}: SessionGridProps) {
  const groups = groupSessions(sessions, groupingMode, customGroups)
  const persistedLayout = parseLayout(layoutJson)

  // Custom-mode groups (excluding the synthetic Ungrouped bucket, never
  // itself reorderable) in position order — the pool `onReorderGroups`
  // move-up/move-down acts over.
  const reorderableGroupIds = groups
    .filter((g) => g.groupId !== undefined && !g.isUngrouped)
    .map((g) => g.groupId as string)

  const commitGroupLayout = (groupSessionIds: string[], updatedGroupItems: LayoutItem[]) => {
    if (!onLayoutChange) return
    const idSet = new Set(groupSessionIds)
    const others = persistedLayout.filter((item) => !idSet.has(item.i))
    onLayoutChange(serializeLayout([...others, ...updatedGroupItems]))
  }

  return (
    <div className="flex flex-col gap-4" data-testid="session-grid">
      {groups.map((group) => {
        const groupKey = sessionGroupKey(groupingMode, group)
        const collapsed = group.collapsed || (isGroupCollapsed?.(groupingMode, group) ?? false)
        const isCustomManaged = group.groupId !== undefined && !group.isUngrouped
        const reorderIndex = isCustomManaged ? reorderableGroupIds.indexOf(group.groupId as string) : -1

        const sortedSessions = sortSessionsWithinGroup(group.sessions, sortMode)
        const sessionIds = sortedSessions.map((s) => s.id)
        const reconciled = reconcileLayout(
          sessionIds,
          persistedLayout.filter((item) => sessionIds.includes(item.i)),
        )
        // Pin-exempt sort (design.md §7.3): non-pinned items follow
        // `sortSessionsWithinGroup`'s order; pinned items keep their
        // existing position untouched (layout-engine.applySortOrder).
        const groupItems = applySortOrder(reconciled, sessionIds)

        return (
          <div key={groupKey} data-testid="session-group">
            <GroupHeader
              group={group}
              groupingMode={groupingMode}
              collapsed={collapsed}
              onToggleCollapse={() => onToggleGroupCollapse?.(groupingMode, group)}
              onRename={
                isCustomManaged && onRenameGroup
                  ? (name: string) => onRenameGroup(group.groupId as string, name)
                  : undefined
              }
              onDelete={
                isCustomManaged && onDeleteGroup ? () => onDeleteGroup(group.groupId as string) : undefined
              }
              reorder={
                isCustomManaged && onReorderGroups
                  ? {
                      isFirst: reorderIndex <= 0,
                      isLast: reorderIndex === reorderableGroupIds.length - 1,
                      onMoveUp: () => onReorderGroups(moveItem(reorderableGroupIds, reorderIndex, -1)),
                      onMoveDown: () => onReorderGroups(moveItem(reorderableGroupIds, reorderIndex, 1)),
                    }
                  : undefined
              }
            />
            <LayoutGrid
              sessions={sortedSessions}
              items={groupItems}
              collapsed={collapsed}
              onExpand={onExpand}
              onCommit={(items) => commitGroupLayout(sessionIds, items)}
              moveToGroupFor={
                moveToGroup
                  ? (session: SessionDTO) => ({
                      groups: moveToGroup.groups,
                      currentGroupId: customGroups.find((g) => g.members.includes(session.folderPath))?.id,
                      onMove: (groupId: string) => moveToGroup.onMove(session, groupId),
                      onCreateGroup: moveToGroup.onCreateGroup,
                    })
                  : undefined
              }
            />
          </div>
        )
      })}
    </div>
  )
}
