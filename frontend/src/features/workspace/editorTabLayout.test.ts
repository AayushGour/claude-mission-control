import { describe, it, expect } from 'vitest'
import {
  maxVisibleTabsForWidth,
  partitionVisibleTabs,
  type TabLayoutInput,
} from './editorTabLayout'

function tab(path: string, lastActivatedAt: number): TabLayoutInput {
  return { path, lastActivatedAt }
}

describe('partitionVisibleTabs', () => {
  it('returns every tab as visible when under the cap', () => {
    const tabs = [tab('/a', 1), tab('/b', 2), tab('/c', 3)]
    const { visible, overflow } = partitionVisibleTabs(tabs, 6)
    expect(visible).toEqual(tabs)
    expect(overflow).toEqual([])
  })

  it('returns every tab as visible when exactly at the cap', () => {
    const tabs = [tab('/a', 1), tab('/b', 2)]
    const { visible, overflow } = partitionVisibleTabs(tabs, 2)
    expect(visible).toHaveLength(2)
    expect(overflow).toHaveLength(0)
  })

  it('collapses the LEAST recently used tabs into overflow, keeping the strip in open order', () => {
    // Open order: a, b, c, d, e — recency: e (5) most recent ... a (1) least.
    const tabs = [tab('/a', 1), tab('/b', 2), tab('/c', 3), tab('/d', 4), tab('/e', 5)]
    const { visible, overflow } = partitionVisibleTabs(tabs, 3)

    // The 3 MOST recently used are c, d, e — displayed in OPEN order (c, d, e).
    expect(visible.map((t) => t.path)).toEqual(['/c', '/d', '/e'])
    // The 2 LEAST recently used (a, b) overflow, also in open order.
    expect(overflow.map((t) => t.path)).toEqual(['/a', '/b'])
  })

  it('always keeps the active (most recently activated) tab visible', () => {
    const tabs = [tab('/a', 5), tab('/b', 1), tab('/c', 2), tab('/d', 3)]
    const { visible } = partitionVisibleTabs(tabs, 1)
    expect(visible.map((t) => t.path)).toEqual(['/a'])
  })

  it('re-activating an overflowed tab (bumping its lastActivatedAt) pulls it back into visible', () => {
    const tabs = [tab('/a', 1), tab('/b', 2), tab('/c', 3), tab('/d', 4)]
    const before = partitionVisibleTabs(tabs, 2)
    expect(before.overflow.map((t) => t.path)).toEqual(['/a', '/b'])

    // Simulate activating '/a' — same shape useEditorTabs.ts produces.
    const bumped = tabs.map((t) => (t.path === '/a' ? { ...t, lastActivatedAt: 10 } : t))
    const after = partitionVisibleTabs(bumped, 2)
    expect(after.visible.map((t) => t.path)).toContain('/a')
    expect(after.overflow.map((t) => t.path)).not.toContain('/a')
  })

  it('clamps a maxVisible below 1 up to 1', () => {
    const tabs = [tab('/a', 1), tab('/b', 2)]
    const { visible, overflow } = partitionVisibleTabs(tabs, 0)
    expect(visible).toHaveLength(1)
    expect(overflow).toHaveLength(1)
  })
})

describe('maxVisibleTabsForWidth', () => {
  it('returns undefined for an unmeasured (zero) width', () => {
    expect(maxVisibleTabsForWidth(0, 160, 1)).toBeUndefined()
  })

  it('computes how many tabs fit at the estimated per-tab width', () => {
    expect(maxVisibleTabsForWidth(800, 160, 1)).toBe(5)
  })

  it('never returns below the minVisible floor even on a very narrow width', () => {
    expect(maxVisibleTabsForWidth(50, 160, 1)).toBe(1)
  })
})
