/**
 * `LayoutGrid` — one `react-grid-layout` instance rendering one rendered
 * group's session cards (design.md §6). `SessionGrid` (features/dashboard)
 * mounts one `LayoutGrid` per group, each persisting its own slice of the
 * View's single shared `layoutJson` blob (D25: "ONE commit-on-drag-end
 * blob") — coordinates are local to each grid instance, which is valid
 * because `react-grid-layout` only needs `i` (session id, globally unique)
 * to be unique within one instance, not across instances.
 *
 * Cross-group card movement (grouping-mode switch, or T31's Move-to-Group)
 * is NOT pointer-dragged across two `LayoutGrid` instances — that would
 * need a second, non-RGL cross-container DnD system, exactly the "second
 * drag path" D24 forbids. It's delivered via the explicit Move-to-Group
 * action (design.md §8.2) instead. `SessionGrid.tsx`'s own module doc
 * covers why a `SessionCard`/`LayoutGrid` remount on a grouping-mode
 * switch is an accepted, minor cost — the actually-expensive resource (the
 * live PTY/xterm.js instance) is protected one layer lower, by
 * `lib/terminal`'s host-registry reparenting (T32), independent of which
 * React parent currently renders a `TerminalView` for a given session.
 *
 * Pin (design.md §6.3) and the mandatory keyboard-operable alternative
 * (§6.6, WCAG 2.5.7/2.1.1) are both implemented here — see
 * `layoutUtils.ts`'s module doc for the pin/compaction design note, and
 * `.claude/logs/senior-dev.md` (T30) for the short version.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import RGL, { WidthProvider } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { GripVertical, Maximize } from 'lucide-react'
import type { SessionDTO } from '../../lib/ipc'
import { SessionCard, type MoveToGroupProps } from '../session-card'
import { useLayoutStore } from '../../stores'
import {
  DRAG_HANDLE_CLASS,
  GRID_CONTAINER_PADDING,
  GRID_COLS,
  GRID_MARGIN,
  GRID_ROW_HEIGHT,
  KEYBOARD_MOVE_STEP,
  KEYBOARD_RESIZE_STEP,
  KEYBOARD_RESIZE_STEP_LARGE,
} from './constants'
import { moveItem, resizeItem, togglePinned } from './layoutUtils'
import type { LayoutItem } from './types'

const Grid = WidthProvider(RGL)

export interface LayoutGridProps {
  sessions: SessionDTO[]
  /** Already-reconciled (design.md §6.5: every existing item's position is
   * preserved, new sessions auto-placed) layout items for exactly these
   * sessions — see `layoutUtils.reconcileLayout`. */
  items: LayoutItem[]
  /** Fires exactly once per gesture (pointer drag-end/resize-end, or a
   * keyboard move/resize commit, or a pin toggle) — D24 commit-on-drag-end,
   * never per-frame. */
  onCommit: (items: LayoutItem[]) => void
  onExpand?: (session: SessionDTO) => void
  /** design.md §6.4 — hides the grid body without unmounting it, so a
   * collapsed group's cards (and their live PTYs, via `lib/terminal`'s
   * host-registry reparenting) are never remounted. */
  collapsed?: boolean
  cols?: number
  /**
   * Pass-through to `SessionCard`'s "Move to Group" overflow item
   * (design.md §8.2, `features/views`/T31). Optional resolver so callers
   * can wire it per-session without changing this component's own props
   * shape; absent (default) leaves the item disabled, same as
   * `SessionCard`'s own default.
   */
  moveToGroupFor?: (session: SessionDTO) => MoveToGroupProps | undefined
}

function mergeGeometry(prior: LayoutItem[], updated: Layout[]): LayoutItem[] {
  const byID = new Map(prior.map((item) => [item.i, item]))
  return updated.map((u) => {
    const existing = byID.get(u.i)
    return {
      ...existing,
      i: u.i,
      x: u.x,
      y: u.y,
      w: u.w,
      h: u.h,
    }
  })
}

export function LayoutGrid({
  sessions,
  items,
  onCommit,
  onExpand,
  collapsed = false,
  cols = GRID_COLS,
  moveToGroupFor,
}: LayoutGridProps) {
  const activeItemID = useLayoutStore((s) => s.activeItemID)
  const activeAction = useLayoutStore((s) => s.activeAction)
  const announcement = useLayoutStore((s) => s.announcement)
  const startKeyboardAction = useLayoutStore((s) => s.startKeyboardAction)
  const clearKeyboardAction = useLayoutStore((s) => s.clearKeyboardAction)

  // Local override, populated only while a keyboard move/resize gesture is
  // in progress on an item that belongs to THIS grid — gives the exact
  // same live visual feedback as pointer drag (§6.6: "same live
  // drop-indicator as pointer drag") by feeding the in-progress position
  // through the same `layout` prop RGL already renders from, no separate
  // drop-indicator implementation needed.
  const [draftItems, setDraftItems] = useState<LayoutItem[] | null>(null)
  const draftSnapshot = useRef<LayoutItem[] | null>(null)

  // If the active item disappears from `items` mid-gesture (e.g. the
  // session ended while the user was mid-move), clear the shared
  // keyboard-gesture state so no other card stays locked out of starting
  // its own gesture (design.md §6.6: "only one card at a time"). The local
  // `draftItems` snapshot itself is never reset here — `effectiveItems`
  // below already stops reading it once `activeItemID` no longer matches,
  // which avoids calling a `useState` setter from inside this effect
  // (react-hooks/set-state-in-effect) for a value that render can just as
  // safely derive on its own.
  useEffect(() => {
    if (draftItems && activeItemID && !items.some((item) => item.i === activeItemID)) {
      clearKeyboardAction()
    }
  }, [items, activeItemID, draftItems, clearKeyboardAction])

  const effectiveItems =
    draftItems && activeItemID !== null && items.some((item) => item.i === activeItemID)
      ? draftItems
      : items

  const handleDragStop = useCallback(
    (layout: Layout[]) => {
      onCommit(mergeGeometry(items, layout))
    },
    [items, onCommit],
  )

  const handleResizeStop = useCallback(
    (layout: Layout[]) => {
      onCommit(mergeGeometry(items, layout))
    },
    [items, onCommit],
  )

  const handleTogglePin = useCallback(
    (id: string) => {
      onCommit(togglePinned(items, id))
    },
    [items, onCommit],
  )

  const isThisGridActive = activeItemID !== null && items.some((item) => item.i === activeItemID)

  const beginMove = useCallback(
    (session: SessionDTO) => {
      if (activeItemID !== null) return
      draftSnapshot.current = items
      setDraftItems(items)
      startKeyboardAction(session.id, 'move', session.title || session.folderPath)
    },
    [activeItemID, items, startKeyboardAction],
  )

  const beginResize = useCallback(
    (session: SessionDTO) => {
      if (activeItemID !== null) return
      draftSnapshot.current = items
      setDraftItems(items)
      startKeyboardAction(session.id, 'resize', session.title || session.folderPath)
    },
    [activeItemID, items, startKeyboardAction],
  )

  const cancelKeyboardGesture = useCallback(() => {
    setDraftItems(null)
    draftSnapshot.current = null
    clearKeyboardAction()
  }, [clearKeyboardAction])

  const commitKeyboardGesture = useCallback(() => {
    if (draftItems) {
      onCommit(draftItems)
    }
    setDraftItems(null)
    draftSnapshot.current = null
    clearKeyboardAction()
  }, [draftItems, onCommit, clearKeyboardAction])

  const handleMoveKeyDown = useCallback(
    (event: React.KeyboardEvent, session: SessionDTO) => {
      const isActive = activeItemID === session.id && activeAction === 'move'

      if (!isActive) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          beginMove(session)
        }
        return
      }

      switch (event.key) {
        case 'ArrowUp':
          event.preventDefault()
          setDraftItems((prev) =>
            prev ? moveItem(prev, session.id, 0, -KEYBOARD_MOVE_STEP, cols) : prev,
          )
          break
        case 'ArrowDown':
          event.preventDefault()
          setDraftItems((prev) =>
            prev ? moveItem(prev, session.id, 0, KEYBOARD_MOVE_STEP, cols) : prev,
          )
          break
        case 'ArrowLeft':
          event.preventDefault()
          setDraftItems((prev) =>
            prev ? moveItem(prev, session.id, -KEYBOARD_MOVE_STEP, 0, cols) : prev,
          )
          break
        case 'ArrowRight':
          event.preventDefault()
          setDraftItems((prev) =>
            prev ? moveItem(prev, session.id, KEYBOARD_MOVE_STEP, 0, cols) : prev,
          )
          break
        case 'Enter':
          event.preventDefault()
          commitKeyboardGesture()
          break
        case 'Escape':
          event.preventDefault()
          cancelKeyboardGesture()
          break
        default:
          break
      }
    },
    [activeItemID, activeAction, beginMove, cols, commitKeyboardGesture, cancelKeyboardGesture],
  )

  const handleResizeKeyDown = useCallback(
    (event: React.KeyboardEvent, session: SessionDTO) => {
      const isActive = activeItemID === session.id && activeAction === 'resize'

      if (!isActive) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          beginResize(session)
        }
        return
      }

      const step = event.shiftKey ? KEYBOARD_RESIZE_STEP_LARGE : KEYBOARD_RESIZE_STEP

      switch (event.key) {
        case 'ArrowRight':
          event.preventDefault()
          setDraftItems((prev) => (prev ? resizeItem(prev, session.id, step, 0, cols) : prev))
          break
        case 'ArrowLeft':
          event.preventDefault()
          setDraftItems((prev) => (prev ? resizeItem(prev, session.id, -step, 0, cols) : prev))
          break
        case 'ArrowDown':
          event.preventDefault()
          setDraftItems((prev) => (prev ? resizeItem(prev, session.id, 0, step, cols) : prev))
          break
        case 'ArrowUp':
          event.preventDefault()
          setDraftItems((prev) => (prev ? resizeItem(prev, session.id, 0, -step, cols) : prev))
          break
        case 'Enter':
          event.preventDefault()
          commitKeyboardGesture()
          break
        case 'Escape':
          event.preventDefault()
          cancelKeyboardGesture()
          break
        default:
          break
      }
    },
    [activeItemID, activeAction, beginResize, cols, commitKeyboardGesture, cancelKeyboardGesture],
  )

  const itemByID = useMemo(
    () => new Map(effectiveItems.map((item) => [item.i, item])),
    [effectiveItems],
  )

  return (
    <div
      className={collapsed ? 'max-h-0 overflow-hidden' : ''}
      aria-hidden={collapsed}
      data-testid="layout-grid"
    >
      {/* design.md §6.6 — aria-live announcement for keyboard move/resize mode. */}
      <p className="sr-only" role="status" aria-live="polite">
        {isThisGridActive ? announcement : ''}
      </p>
      <Grid
        className="layout"
        layout={effectiveItems}
        cols={cols}
        rowHeight={GRID_ROW_HEIGHT}
        margin={GRID_MARGIN}
        containerPadding={GRID_CONTAINER_PADDING}
        draggableHandle={`.${DRAG_HANDLE_CLASS}`}
        compactType={null}
        useCSSTransforms
        onDragStop={handleDragStop}
        onResizeStop={handleResizeStop}
      >
        {sessions.map((session) => {
          const item = itemByID.get(session.id)
          const pinned = item?.pinned ?? false
          const isMoving = activeItemID === session.id && activeAction === 'move'
          const isResizing = activeItemID === session.id && activeAction === 'resize'

          return (
            <div
              key={session.id}
              data-testid="layout-grid-item"
              data-session-id={session.id}
              className={
                isMoving
                  ? 'scale-[1.02] opacity-90 shadow-md transition-transform'
                  : 'transition-transform'
              }
            >
              <SessionCard
                session={session}
                onExpand={onExpand}
                moveToGroup={moveToGroupFor?.(session)}
                pinned={pinned}
                onTogglePin={() => handleTogglePin(session.id)}
                layoutControls={
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      className={`${DRAG_HANDLE_CLASS} flex h-5 w-5 cursor-grab items-center justify-center rounded-sm text-muted hover:bg-surface-cream-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring`}
                      aria-label={`Reorder ${session.title || session.folderPath}`}
                      data-testid="layout-drag-handle"
                      onKeyDown={(event) => handleMoveKeyDown(event, session)}
                    >
                      <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="flex h-5 w-5 items-center justify-center rounded-sm text-muted hover:bg-surface-cream-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                      aria-label={`Resize ${session.title || session.folderPath}`}
                      data-testid="layout-resize-handle"
                      onKeyDown={(event) => handleResizeKeyDown(event, session)}
                    >
                      <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                }
              />
              {(isMoving || isResizing) && (
                <span className="sr-only">
                  {isMoving ? 'Moving' : 'Resizing'} {session.title || session.folderPath}
                </span>
              )}
            </div>
          )
        })}
      </Grid>
    </div>
  )
}
