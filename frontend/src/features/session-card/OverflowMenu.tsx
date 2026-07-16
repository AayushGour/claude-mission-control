import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, MoreHorizontal } from 'lucide-react'
import type { GroupDTO } from '../../lib/ipc'

/** Wires design.md §8.2's "Move to Group" submenu: current View's custom
 * groups + "Ungrouped" + an inline "+ New Group" option, so create-while-
 * assigning is one motion (§8.2: "not two round trips"). */
export interface MoveToGroupProps {
  groups: GroupDTO[]
  /** The custom group this session currently belongs to, if any — used to
   * mark the current destination so the submenu doesn't offer a no-op. */
  currentGroupId?: string
  /** `groupId === ''` moves the session to "Ungrouped" (design.md §8.2). */
  onMove: (groupId: string) => void
  onCreateGroup: (name: string) => Promise<GroupDTO>
}

export interface OverflowMenuProps {
  folderPath: string
  branch: string
  moveToGroup?: MoveToGroupProps
  /** design.md §6.3 — wired by `features/layout-engine`'s `LayoutGrid`
   * (T30). Absent (both undefined) outside a layout-engine context, in
   * which case the item stays a disabled placeholder like the others. */
  pinned?: boolean
  onTogglePin?: () => void
}

interface MenuItem {
  key: string
  label: string
  /** `undefined` = not yet wired (Phase 2+ feature — file explorer/pin
   * don't exist yet). Rendered disabled rather than omitted, so the menu
   * still matches design.md §2.1's full item list; same "render but don't
   * wire yet" precedent as the footer's Expand button. */
  onSelect?: () => void
}

const UNGROUPED_MENU_LABEL = 'Ungrouped'

/**
 * Footer overflow `⋯` menu (design.md §2.1 "Footer actions": Pin, Move to
 * Group, Copy Path, Copy Branch, Open in File Manager, Remove from View —
 * remove-from-view is NOT delete/kill). Copy Path/Copy Branch (Phase 1),
 * Move to Group (Phase 2, T31 — wires the D16-point-5 placeholder for
 * real, design.md §8.2), and Pin (Phase 2, T30 — design.md §6.3) are
 * wired; Open in File Manager/Remove from View still depend on state that
 * doesn't exist yet (file explorer, Phase 2 T33+), so they stay
 * visibly-disabled placeholders.
 */
export function OverflowMenu({
  folderPath,
  branch,
  moveToGroup,
  pinned = false,
  onTogglePin,
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false)
  const [showMoveToGroup, setShowMoveToGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const closeMenu = () => {
    setOpen(false)
    setShowMoveToGroup(false)
    setIsCreatingGroup(false)
    setNewGroupName('')
    setCreateError(null)
  }

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu()
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const copyToClipboard = (value: string) => {
    void navigator.clipboard?.writeText(value).catch((err: unknown) => {
      // coding-standards.md: event-handler callbacks must not throw.
      console.error('session-card: clipboard write failed', err)
    })
    closeMenu()
  }

  const selectDestination = (groupId: string) => {
    moveToGroup?.onMove(groupId)
    closeMenu()
  }

  const submitNewGroup = () => {
    const name = newGroupName.trim()
    if (name.length === 0) {
      setCreateError('Give this group a name.')
      return
    }
    if (!moveToGroup) return
    setIsCreatingGroup(true)
    setCreateError(null)
    moveToGroup
      .onCreateGroup(name)
      .then((group) => {
        moveToGroup.onMove(group.id)
        closeMenu()
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Could not create this group.'
        setCreateError(message)
        setIsCreatingGroup(false)
      })
  }

  const items: MenuItem[] = [
    {
      key: 'pin',
      label: pinned ? 'Unpin' : 'Pin',
      onSelect: onTogglePin
        ? () => {
            onTogglePin()
            closeMenu()
          }
        : undefined,
    },
    {
      key: 'move-to-group',
      label: 'Move to Group',
      onSelect: moveToGroup ? () => setShowMoveToGroup(true) : undefined,
    },
    { key: 'copy-path', label: 'Copy Path', onSelect: () => copyToClipboard(folderPath) },
    {
      key: 'copy-branch',
      label: 'Copy Branch',
      onSelect: branch ? () => copyToClipboard(branch) : undefined,
    },
    { key: 'open-in-file-manager', label: 'Open in File Manager' },
    { key: 'remove-from-view', label: 'Remove from View' },
  ]

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        data-testid="overflow-trigger"
        onClick={() => (open ? closeMenu() : setOpen(true))}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && !showMoveToGroup && (
        <div
          role="menu"
          aria-label="Session actions"
          data-testid="overflow-menu"
          className="absolute right-0 top-full z-10 mt-1 min-w-[160px] rounded-md border border-hairline bg-canvas py-1 shadow-md"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={!item.onSelect}
              title={item.onSelect ? undefined : 'Coming soon'}
              className="block w-full px-3 py-1.5 text-left text-sm text-body hover:bg-surface-soft disabled:cursor-not-allowed disabled:text-muted-soft disabled:hover:bg-transparent"
              onClick={item.onSelect}
              data-testid={`overflow-item-${item.key}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {open && showMoveToGroup && moveToGroup && (
        <div
          role="menu"
          aria-label="Move to group"
          data-testid="move-to-group-menu"
          className="absolute right-0 top-full z-10 mt-1 min-w-[180px] rounded-md border border-hairline bg-canvas py-1 shadow-md"
        >
          <button
            type="button"
            className="flex w-full items-center gap-1 px-3 py-1.5 text-left text-xs font-medium text-muted hover:bg-surface-soft"
            onClick={() => setShowMoveToGroup(false)}
            data-testid="move-to-group-back"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Move to Group
          </button>

          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-1.5 text-left text-sm text-body hover:bg-surface-soft"
            onClick={() => selectDestination('')}
            data-testid="move-to-group-ungrouped"
          >
            {UNGROUPED_MENU_LABEL}
            {moveToGroup.currentGroupId === undefined && ' ✓'}
          </button>

          {moveToGroup.groups.map((group) => (
            <button
              key={group.id}
              type="button"
              role="menuitem"
              className="block w-full px-3 py-1.5 text-left text-sm text-body hover:bg-surface-soft"
              onClick={() => selectDestination(group.id)}
              data-testid={`move-to-group-option-${group.id}`}
            >
              {group.name}
              {moveToGroup.currentGroupId === group.id && ' ✓'}
            </button>
          ))}

          <div className="border-t border-hairline-soft px-3 py-1.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => {
                setNewGroupName(e.target.value)
                setCreateError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitNewGroup()
              }}
              placeholder="+ New Group"
              disabled={isCreatingGroup}
              aria-label="New group name"
              className="w-full rounded-sm border border-hairline bg-canvas px-1.5 py-1 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-accent-500"
              data-testid="move-to-group-new-input"
            />
            {createError && (
              <p className="mt-1 text-xs text-danger-500" role="alert">
                {createError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
