import { describe, expect, it } from 'vitest'
import {
  applySortOrder,
  findFreeSlot,
  isPinned,
  moveItem,
  parseLayout,
  reconcileLayout,
  resizeItem,
  serializeLayout,
  togglePinned,
} from './layoutUtils'
import type { LayoutItem } from './types'

function item(overrides: Partial<LayoutItem> = {}): LayoutItem {
  return { i: 'a', x: 0, y: 0, w: 4, h: 12, ...overrides }
}

describe('parseLayout', () => {
  it('parses a valid layout JSON blob', () => {
    const json = JSON.stringify([item({ i: 'sess-1' })])
    expect(parseLayout(json)).toEqual([item({ i: 'sess-1' })])
  })

  it('returns an empty array for empty/blank input', () => {
    expect(parseLayout('')).toEqual([])
  })

  it('returns an empty array for malformed JSON rather than throwing', () => {
    expect(parseLayout('{not valid json')).toEqual([])
  })

  it('returns an empty array when the JSON is not an array', () => {
    expect(parseLayout(JSON.stringify({ i: 'sess-1' }))).toEqual([])
  })

  it('filters out entries missing required LayoutItem fields', () => {
    const json = JSON.stringify([item({ i: 'sess-1' }), { i: 'sess-2' }, 'garbage', null])
    expect(parseLayout(json)).toEqual([item({ i: 'sess-1' })])
  })
})

describe('serializeLayout', () => {
  it('round-trips through parseLayout', () => {
    const items = [item({ i: 'sess-1' }), item({ i: 'sess-2', x: 4 })]
    expect(parseLayout(serializeLayout(items))).toEqual(items)
  })
})

describe('findFreeSlot', () => {
  it('places the first item at the origin', () => {
    expect(findFreeSlot([], 4, 12, 12)).toEqual({ x: 0, y: 0 })
  })

  it('places a second item beside the first when there is room', () => {
    const existing = [{ x: 0, y: 0, w: 4, h: 12 }]
    expect(findFreeSlot(existing, 4, 12, 12)).toEqual({ x: 4, y: 0 })
  })

  it('wraps to the next row once the row is full', () => {
    const existing = [
      { x: 0, y: 0, w: 4, h: 12 },
      { x: 4, y: 0, w: 4, h: 12 },
      { x: 8, y: 0, w: 4, h: 12 },
    ]
    expect(findFreeSlot(existing, 4, 12, 12)).toEqual({ x: 0, y: 12 })
  })

  it('never overlaps an existing item', () => {
    const existing = [{ x: 2, y: 0, w: 6, h: 20 }]
    const slot = findFreeSlot(existing, 4, 4, 12)
    const overlapsExisting =
      slot.x < 2 + 6 && slot.x + 4 > 2 && slot.y < 0 + 20 && slot.y + 4 > 0
    expect(overlapsExisting).toBe(false)
  })
})

describe('reconcileLayout', () => {
  it('keeps every existing item exactly where it was, including pinned ones', () => {
    const existing = [item({ i: 'sess-1', x: 8, y: 4, pinned: true }), item({ i: 'sess-2', x: 0 })]
    const result = reconcileLayout(['sess-1', 'sess-2'], existing)
    expect(result).toEqual(existing)
  })

  it('drops entries for sessions no longer present', () => {
    const existing = [item({ i: 'sess-1' }), item({ i: 'sess-2', x: 4 })]
    const result = reconcileLayout(['sess-1'], existing)
    expect(result.map((r) => r.i)).toEqual(['sess-1'])
  })

  it('auto-places a brand-new session without disturbing existing ones', () => {
    const existing = [item({ i: 'sess-1', x: 0, y: 0, pinned: true })]
    const result = reconcileLayout(['sess-1', 'sess-2'], existing)

    const sess1 = result.find((r) => r.i === 'sess-1')
    const sess2 = result.find((r) => r.i === 'sess-2')
    expect(sess1).toEqual(existing[0])
    expect(sess2).toBeDefined()
    expect(sess2?.x).toBe(4) // next free slot beside sess-1's 4-wide footprint
  })

  it('returns an empty array for an empty session list', () => {
    expect(reconcileLayout([], [item()])).toEqual([])
  })
})

describe('isPinned / togglePinned', () => {
  it('reports false for an item with no pinned flag', () => {
    expect(isPinned([item({ i: 'sess-1' })], 'sess-1')).toBe(false)
  })

  it('toggles pinned on, then off', () => {
    const items = [item({ i: 'sess-1' })]
    const pinnedOnce = togglePinned(items, 'sess-1')
    expect(isPinned(pinnedOnce, 'sess-1')).toBe(true)

    const pinnedTwice = togglePinned(pinnedOnce, 'sess-1')
    expect(isPinned(pinnedTwice, 'sess-1')).toBe(false)
  })

  it('does not affect other items', () => {
    const items = [item({ i: 'sess-1' }), item({ i: 'sess-2' })]
    const result = togglePinned(items, 'sess-1')
    expect(isPinned(result, 'sess-2')).toBe(false)
  })
})

describe('moveItem', () => {
  it('moves an item by the given delta', () => {
    const items = [item({ i: 'sess-1', x: 2, y: 2 })]
    const result = moveItem(items, 'sess-1', 1, 1, 12)
    expect(result[0]).toMatchObject({ x: 3, y: 3 })
  })

  it('clamps x within [0, cols - w]', () => {
    const items = [item({ i: 'sess-1', x: 0, w: 4 })]
    const result = moveItem(items, 'sess-1', -5, 0, 12)
    expect(result[0].x).toBe(0)

    const result2 = moveItem(items, 'sess-1', 50, 0, 12)
    expect(result2[0].x).toBe(8) // 12 cols - 4 wide
  })

  it('clamps y to a minimum of 0', () => {
    const items = [item({ i: 'sess-1', y: 0 })]
    const result = moveItem(items, 'sess-1', 0, -10, 12)
    expect(result[0].y).toBe(0)
  })

  it('leaves other items untouched', () => {
    const items = [item({ i: 'sess-1' }), item({ i: 'sess-2', x: 4 })]
    const result = moveItem(items, 'sess-1', 1, 0, 12)
    expect(result[1]).toEqual(items[1])
  })
})

describe('resizeItem', () => {
  it('grows an item by the given delta', () => {
    const items = [item({ i: 'sess-1', w: 4, h: 12 })]
    const result = resizeItem(items, 'sess-1', 2, 4, 12)
    expect(result[0]).toMatchObject({ w: 6, h: 16 })
  })

  it('clamps width to at least MIN_ITEM_W (3)', () => {
    const items = [item({ i: 'sess-1', w: 3 })]
    const result = resizeItem(items, 'sess-1', -5, 0, 12)
    expect(result[0].w).toBe(3)
  })

  it('clamps height to at least MIN_ITEM_H (8)', () => {
    const items = [item({ i: 'sess-1', h: 8 })]
    const result = resizeItem(items, 'sess-1', 0, -5, 12)
    expect(result[0].h).toBe(8)
  })

  it('clamps width so the item never exceeds the grid bound', () => {
    const items = [item({ i: 'sess-1', x: 8, w: 4 })] // already flush with the right edge
    const result = resizeItem(items, 'sess-1', 5, 0, 12)
    expect(result[0].w).toBe(4) // 12 cols - x(8) = 4 max, no room to grow further
  })
})

describe('applySortOrder', () => {
  it('re-lays-out non-pinned items in the given order', () => {
    const items = [item({ i: 'a', x: 8 }), item({ i: 'b', x: 0 }), item({ i: 'c', x: 4 })]
    const result = applySortOrder(items, ['c', 'a', 'b'], 12)
    // First in order gets the first free slot (0,0), etc.
    expect(result.find((r) => r.i === 'c')?.x).toBe(0)
    expect(result.find((r) => r.i === 'a')?.x).toBe(4)
    expect(result.find((r) => r.i === 'b')?.x).toBe(8)
  })

  it('never moves a pinned item, regardless of sort order', () => {
    const items = [item({ i: 'a', x: 8, y: 4, pinned: true }), item({ i: 'b', x: 0 })]
    const result = applySortOrder(items, ['b', 'a'], 12)
    expect(result.find((r) => r.i === 'a')).toEqual(items[0])
  })

  it('places non-pinned items around pinned ones without overlapping', () => {
    const items = [item({ i: 'a', x: 0, y: 0, w: 12, h: 4, pinned: true }), item({ i: 'b' })]
    const result = applySortOrder(items, ['b'], 12)
    const b = result.find((r) => r.i === 'b')!
    const overlapsA = b.x < 12 && b.x + b.w > 0 && b.y < 4 && b.y + b.h > 0
    expect(overlapsA).toBe(false)
  })
})
