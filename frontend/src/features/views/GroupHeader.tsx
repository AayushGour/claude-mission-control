/**
 * Group header row (design.md §8.3 anatomy): collapse chevron, label,
 * count badge, and — for Custom-mode groups only — Rename/Delete/Reorder
 * (derived groupings' labels are computed, not user-editable, per §8.3:
 * "Rename is available only for Custom groups"). Rendered as a plain DOM
 * sibling directly above its group's own `LayoutGrid` instance
 * (`features/layout-engine`, T30) — see `SessionGrid.tsx`'s own doc
 * comment for why a per-group `LayoutGrid` (not a single shared CSS grid)
 * is the real shape here, and how story 10's no-remount AC is satisfied
 * one layer lower (`lib/terminal`'s session-keyed terminal-host registry)
 * even across a grouping-mode switch.
 */
import { useState } from 'react'
import { ChevronDown, ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react'
import type { GroupingMode } from '../../lib/ipc'
import type { SessionGroup } from '../dashboard/groupSessions'
import { ConfirmDialog } from '../../components/ConfirmDialog'

export interface GroupHeaderProps {
  group: SessionGroup
  groupingMode: GroupingMode
  /** Effective collapsed state (custom-group `collapsed` merged with
   * client-only derived-group collapse, resolved by the caller). */
  collapsed: boolean
  onToggleCollapse: () => void
  /** Custom-group-only actions — absent/undefined for derived groupings
   * and for the synthetic Ungrouped bucket (never rename/delete-able). */
  onRename?: (name: string) => void
  onDelete?: () => void
  reorder?: {
    onMoveUp: () => void
    onMoveDown: () => void
    isFirst: boolean
    isLast: boolean
  }
}

export function GroupHeader({
  group,
  collapsed,
  onToggleCollapse,
  onRename,
  onDelete,
  reorder,
}: GroupHeaderProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState(group.label)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const isCustomGroup = group.groupId !== undefined
  const canManage = isCustomGroup && !group.isUngrouped

  const commitRename = () => {
    const trimmed = renameValue.trim()
    if (trimmed.length > 0 && trimmed !== group.label) {
      onRename?.(trimmed)
    }
    setIsRenaming(false)
  }

  const cancelRename = () => {
    setRenameValue(group.label)
    setIsRenaming(false)
  }

  return (
    <div
      className="mb-2 flex items-center gap-2 rounded-md bg-surface-soft px-3 py-1.5"
      data-testid="group-header"
      data-group-label={group.label}
    >
      {reorder && (
        <div className="flex shrink-0 flex-col" aria-hidden={isRenaming}>
          <button
            type="button"
            className="flex h-3 w-4 items-center justify-center text-muted hover:text-body disabled:opacity-30"
            aria-label={`Move ${group.label} up`}
            disabled={reorder.isFirst}
            onClick={reorder.onMoveUp}
            data-testid="group-move-up"
          >
            ▲
          </button>
          <button
            type="button"
            className="flex h-3 w-4 items-center justify-center text-muted hover:text-body disabled:opacity-30"
            aria-label={`Move ${group.label} down`}
            disabled={reorder.isLast}
            onClick={reorder.onMoveDown}
            data-testid="group-move-down"
          >
            ▼
          </button>
        </div>
      )}

      <button
        type="button"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-cream-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        aria-label={collapsed ? `Expand ${group.label}` : `Collapse ${group.label}`}
        aria-expanded={!collapsed}
        onClick={onToggleCollapse}
        data-testid="group-collapse-toggle"
      >
        {collapsed ? (
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {isRenaming ? (
        <input
          autoFocus
          type="text"
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') cancelRename()
          }}
          onBlur={commitRename}
          aria-label="Group name"
          className="min-w-0 flex-1 rounded-sm border border-accent-500 bg-canvas px-1 text-sm font-medium text-ink focus:outline-none"
          data-testid="group-rename-input"
        />
      ) : (
        <h2
          className="min-w-0 flex-1 truncate text-md font-medium text-ink"
          title={group.label}
          data-testid="group-label"
        >
          {group.label}
        </h2>
      )}

      <span className="shrink-0 text-xs font-normal text-muted" data-testid="group-count">
        ({group.sessions.length})
      </span>

      {canManage && (onRename ?? onDelete) && (
        <div className="relative shrink-0">
          <button
            type="button"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface-cream-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`${group.label} group actions`}
            onClick={() => setMenuOpen((prev) => !prev)}
            data-testid="group-overflow-trigger"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
          {menuOpen && (
            <div
              role="menu"
              aria-label="Group actions"
              className="absolute right-0 top-full z-10 mt-1 min-w-[140px] rounded-md border border-hairline bg-canvas py-1 shadow-md"
              data-testid="group-overflow-menu"
            >
              {onRename && (
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-1.5 text-left text-sm text-body hover:bg-surface-soft"
                  onClick={() => {
                    setMenuOpen(false)
                    setRenameValue(group.label)
                    setIsRenaming(true)
                  }}
                  data-testid="group-rename-action"
                >
                  Rename
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-sm text-danger-500 hover:bg-danger-50"
                  onClick={() => {
                    setMenuOpen(false)
                    setConfirmDeleteOpen(true)
                  }}
                  data-testid="group-delete-action"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {onDelete && (
        <ConfirmDialog
          isOpen={confirmDeleteOpen}
          title={`Delete '${group.label}'?`}
          message="Its sessions move to Ungrouped — nothing is closed."
          confirmLabel="Delete Group"
          onConfirm={() => {
            setConfirmDeleteOpen(false)
            onDelete()
          }}
          onCancel={() => setConfirmDeleteOpen(false)}
        />
      )}
    </div>
  )
}
