/**
 * Layout-engine constants (coding-standards.md: no magic strings/numbers
 * inline). Grid geometry is a deliberate approximation of design.md §2.5's
 * pixel-based card sizing (320px default width, 240x180px floor) expressed
 * in `react-grid-layout` grid units — exact pixel parity isn't required,
 * only that default/minimum card footprints stay proportionate to those
 * numbers at typical dashboard widths (see T30 log for the derivation).
 */

/** Columns in the grid — same value for every group's `LayoutGrid` instance. */
export const GRID_COLS = 12

/** Row height in px (one grid unit tall). */
export const GRID_ROW_HEIGHT = 24

/** Gutter between grid items `[x, y]` in px — design.md `space.3` (12px). */
export const GRID_MARGIN: [number, number] = [12, 12]

/** Padding inside the grid container `[x, y]` in px. */
export const GRID_CONTAINER_PADDING: [number, number] = [0, 0]

/** Default footprint (grid units) for a newly-placed card. */
export const DEFAULT_ITEM_W = 4
export const DEFAULT_ITEM_H = 12

/**
 * Minimum functional card size (grid units) — design.md §2.5's 240x180px
 * floor, below which the terminal region shows the "N lines hidden" degraded
 * state (session-card's own concern, not this package's).
 */
export const MIN_ITEM_W = 3
export const MIN_ITEM_H = 8

/** CSS class matched by `react-grid-layout`'s `draggableHandle` selector —
 * only this element starts a pointer drag (design.md §6.1). */
export const DRAG_HANDLE_CLASS = 'layout-drag-handle'

/** Keyboard-operable alternative step sizes (design.md §6.6). */
export const KEYBOARD_MOVE_STEP = 1
export const KEYBOARD_RESIZE_STEP = 1
export const KEYBOARD_RESIZE_STEP_LARGE = 2
