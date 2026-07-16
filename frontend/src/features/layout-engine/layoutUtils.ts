/**
 * Pure layout-array functions (design.md §6). No React, no IPC — every
 * function here takes/returns plain `LayoutItem[]` so it's trivially unit
 * testable and reusable from both pointer-drag and keyboard-alternative
 * code paths (§6.6's "one interaction model, two input methods").
 *
 * Pin/reflow-exemption design note (D24 vs. D25 §6.3 tension, documented
 * here since it's a real decision, not an obvious one — see
 * .claude/logs/senior-dev.md T30 for the short version):
 * `react-grid-layout`'s only native "exempt from auto-compaction" flag is
 * `static: true`, which ALSO disables that item's own drag/resize — but
 * design.md §6.3 requires pinned cards to remain fully user-draggable.
 * There's no other library-native way to get one without the other
 * (confirmed against the library's own source). Given that, `LayoutGrid`
 * runs with `compactType={null}` (a first-class, documented RGL config
 * prop — not hand-rolled logic) so NOTHING auto-moves for anyone, pinned
 * or not; the only "reflow" that happens automatically is this module's
 * own `reconcileLayout`, which places brand-new cards into free space and
 * NEVER moves an existing item (pinned or not) — so pin's contract is
 * satisfied by construction, not by a per-gesture correction pass.
 */
import type { LayoutItem } from './types'
import { DEFAULT_ITEM_H, DEFAULT_ITEM_W, GRID_COLS, MIN_ITEM_H, MIN_ITEM_W } from './constants'

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/**
 * Row-major free-slot scan: finds the first `(x, y)` an item of size `w*h`
 * fits without overlapping any item in `existing` — never moves anything
 * already placed.
 */
export function findFreeSlot(
  existing: Rect[],
  w: number,
  h: number,
  cols: number = GRID_COLS,
): { x: number; y: number } {
  const clampedW = Math.max(1, Math.min(w, cols))
  for (let y = 0; y < 100_000; y++) {
    for (let x = 0; x <= cols - clampedW; x++) {
      const candidate: Rect = { x, y, w: clampedW, h }
      if (!existing.some((item) => overlaps(candidate, item))) {
        return { x, y }
      }
    }
  }
  // Unreachable in practice (100k rows is far beyond any real session
  // count) — satisfies the type checker's "must return" requirement.
  return { x: 0, y: existing.length * h }
}

function isLayoutItem(value: unknown): value is LayoutItem {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.i === 'string' &&
    typeof v.x === 'number' &&
    typeof v.y === 'number' &&
    typeof v.w === 'number' &&
    typeof v.h === 'number'
  )
}

/** Parses a View's persisted `layoutJson` blob. Never throws — malformed or
 * empty input degrades to an empty layout (every card falls back to
 * `reconcileLayout`'s auto-placement, never a blank/broken grid). */
export function parseLayout(layoutJson: string): LayoutItem[] {
  if (!layoutJson) return []
  try {
    const parsed: unknown = JSON.parse(layoutJson)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isLayoutItem)
  } catch {
    return []
  }
}

export function serializeLayout(items: LayoutItem[]): string {
  return JSON.stringify(items)
}

/**
 * Reconciles a persisted layout slice against the live session id list for
 * one rendered group: keeps every existing item's position/size exactly as
 * persisted (pinned or not), drops entries for sessions no longer present,
 * and auto-places brand-new sessions into the first free grid cell.
 */
export function reconcileLayout(sessionIDs: string[], existing: LayoutItem[]): LayoutItem[] {
  const idSet = new Set(sessionIDs)
  const kept = existing.filter((item) => idSet.has(item.i))
  const keptIDs = new Set(kept.map((item) => item.i))
  const result = [...kept]

  for (const id of sessionIDs) {
    if (keptIDs.has(id)) continue
    const { x, y } = findFreeSlot(result, DEFAULT_ITEM_W, DEFAULT_ITEM_H)
    result.push({
      i: id,
      x,
      y,
      w: DEFAULT_ITEM_W,
      h: DEFAULT_ITEM_H,
      minW: MIN_ITEM_W,
      minH: MIN_ITEM_H,
    })
  }

  return result
}

export function isPinned(items: LayoutItem[], id: string): boolean {
  return items.find((item) => item.i === id)?.pinned ?? false
}

/** design.md §6.3 — toggles one card's pinned flag; the overflow menu's
 * Pin/Unpin item's label reflects the resulting state. */
export function togglePinned(items: LayoutItem[], id: string): LayoutItem[] {
  return items.map((item) => (item.i === id ? { ...item, pinned: !item.pinned } : item))
}

/**
 * Moves one item by `(dx, dy)` grid units, clamped to the grid bounds —
 * the shared move primitive for both the keyboard-alternative's arrow-key
 * handling (§6.6) and any future programmatic repositioning.
 */
export function moveItem(
  items: LayoutItem[],
  id: string,
  dx: number,
  dy: number,
  cols: number = GRID_COLS,
): LayoutItem[] {
  return items.map((item) => {
    if (item.i !== id) return item
    const x = Math.max(0, Math.min(cols - item.w, item.x + dx))
    const y = Math.max(0, item.y + dy)
    return { ...item, x, y }
  })
}

/**
 * Resizes one item by `(dw, dh)` grid units, clamped to the design.md
 * §2.5 minimum floor and the grid's column bound — the keyboard
 * alternative's resize primitive (§6.6/§6.2).
 */
export function resizeItem(
  items: LayoutItem[],
  id: string,
  dw: number,
  dh: number,
  cols: number = GRID_COLS,
): LayoutItem[] {
  return items.map((item) => {
    if (item.i !== id) return item
    const w = Math.max(MIN_ITEM_W, Math.min(cols - item.x, item.w + dw))
    const h = Math.max(MIN_ITEM_H, item.h + dh)
    return { ...item, w, h }
  })
}

/**
 * Sort-with-pin-exemption (design.md §6.3: pinned cards are "exempt from
 * automatic re-sort (§7.3's Sort control)"). Not wired to any UI by T30 —
 * §7.3's Sort control is T31/`features/views` scope — exported so that
 * feature reuses this instead of re-deriving the pin-exemption rule.
 * Re-lays-out only the NON-pinned items (top-to-bottom, in `order`) into
 * free space around the pinned items, which keep their existing
 * position/size untouched.
 */
export function applySortOrder(
  items: LayoutItem[],
  order: string[],
  cols: number = GRID_COLS,
): LayoutItem[] {
  const byID = new Map(items.map((item) => [item.i, item]))
  const pinned = items.filter((item) => item.pinned)
  const nonPinnedOrder = order.filter((id) => {
    const item = byID.get(id)
    return item !== undefined && !item.pinned
  })

  const placed: LayoutItem[] = [...pinned]
  for (const id of nonPinnedOrder) {
    const prior = byID.get(id)
    const w = prior?.w ?? DEFAULT_ITEM_W
    const h = prior?.h ?? DEFAULT_ITEM_H
    const { x, y } = findFreeSlot(placed, w, h, cols)
    placed.push({
      minW: MIN_ITEM_W,
      minH: MIN_ITEM_H,
      ...prior,
      i: id,
      x,
      y,
      w,
      h,
    })
  }
  return placed
}
