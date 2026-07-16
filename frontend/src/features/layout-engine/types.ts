import type { Layout } from 'react-grid-layout'

/**
 * A single card's grid position/size, plus CMC's own `pinned` flag.
 *
 * Persistence (Decision D25 point 3, project-context.md): pin is a
 * PER-VIEW layout property — it lives inline in this same `views.layout_json`
 * blob (one array of `LayoutItem`, matching `react-grid-layout`'s own
 * `Layout[]` shape plus this one extra field), not a separate DB column or
 * a per-card property. `i` is the session's id (matches the `SessionDTO.id`
 * used as each `LayoutGrid` child's React key).
 */
export interface LayoutItem extends Layout {
  /** design.md §6.3 — exempts the card from automatic re-sort/reflow, but
   * never from the user's own direct drag/resize. See `layoutUtils.ts`'s
   * module doc for how this is actually enforced (RGL's `static` flag
   * can't be used here — it would also block user-initiated drag/resize). */
  pinned?: boolean
}

/** Which keyboard-operable gesture (design.md §6.6) is currently active for
 * a card, if any — mirrors the pointer-drag/resize gestures 1:1. */
export type KeyboardLayoutAction = 'move' | 'resize'
