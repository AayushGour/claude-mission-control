/**
 * Pure tab-overflow partitioning (design.md §5.2b: "when open tabs exceed
 * the strip's width, excess LEAST-RECENTLY-USED tabs collapse into a
 * trailing 'N more ▾' dropdown"). Kept pure/decoupled from any real
 * width measurement so it's unit-testable without a DOM — the same
 * "separate pure logic from rendering" split `fileTree.ts`/`FileExplorer.
 * tsx` (T33) already established.
 */

export interface TabLayoutInput {
  path: string
  /** Monotonic sequence number bumped on open/activate — higher = more
   * recently used. Ordinary numbers, not wall-clock timestamps, so two
   * activations in the same millisecond (or the same synchronous test)
   * still order deterministically. */
  lastActivatedAt: number
}

export interface TabLayoutResult<T extends TabLayoutInput> {
  /** Tabs to render in the strip itself, in ORIGINAL OPEN ORDER (stable
   * left-to-right positions — only overflow membership is recency-based,
   * not the visible tabs' own order). */
  visible: T[]
  /** Tabs collapsed into the "N more ▾" dropdown, also in original open
   * order (so the dropdown's own list doesn't jump around either). */
  overflow: T[]
}

/**
 * Partitions `tabs` (already in open order) into the `maxVisible` most
 * recently used tabs (kept in the strip, still shown in open order) and
 * the rest (overflow, least-recently-used first collapsed). The active
 * tab is always among `visible` as long as the caller keeps its
 * `lastActivatedAt` current (activating a tab always bumps it — see
 * `useEditorTabs.ts`).
 */
export function partitionVisibleTabs<T extends TabLayoutInput>(
  tabs: readonly T[],
  maxVisible: number,
): TabLayoutResult<T> {
  const cap = Math.max(1, maxVisible)
  if (tabs.length <= cap) {
    return { visible: [...tabs], overflow: [] }
  }

  const byRecency = [...tabs].sort((a, b) => b.lastActivatedAt - a.lastActivatedAt)
  const keep = new Set(byRecency.slice(0, cap).map((tab) => tab.path))

  const visible: T[] = []
  const overflow: T[] = []
  for (const tab of tabs) {
    ;(keep.has(tab.path) ? visible : overflow).push(tab)
  }
  return { visible, overflow }
}

/**
 * How many tabs fit a measured strip width, given the fixed per-tab width
 * estimate (design.md §5.2b's overflow trigger is "when open tabs exceed
 * the strip's WIDTH"). Returns `undefined` when `containerWidthPx` isn't a
 * real measurement yet (0 or unset) so callers can fall back to
 * `EDITOR_TAB_MAX_VISIBLE_FALLBACK` (mirrors `Workspace.tsx`'s own
 * `hasMeasuredWidth` fallback pattern).
 */
export function maxVisibleTabsForWidth(
  containerWidthPx: number,
  estimatedTabWidthPx: number,
  minVisible: number,
): number | undefined {
  if (containerWidthPx <= 0 || estimatedTabWidthPx <= 0) return undefined
  return Math.max(minVisible, Math.floor(containerWidthPx / estimatedTabWidthPx))
}
