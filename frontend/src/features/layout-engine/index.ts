/**
 * features/layout-engine — `react-grid-layout` drag/resize/pin engine for
 * the dashboard's session grid (design.md §6, Decision D24). Delivered by
 * T30 (task-board.md).
 */
export { LayoutGrid, type LayoutGridProps } from './LayoutGrid'
export type { LayoutItem, KeyboardLayoutAction } from './types'
export {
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
export {
  DEFAULT_ITEM_H,
  DEFAULT_ITEM_W,
  DRAG_HANDLE_CLASS,
  GRID_COLS,
  GRID_CONTAINER_PADDING,
  GRID_MARGIN,
  GRID_ROW_HEIGHT,
  KEYBOARD_MOVE_STEP,
  KEYBOARD_RESIZE_STEP,
  KEYBOARD_RESIZE_STEP_LARGE,
  MIN_ITEM_H,
  MIN_ITEM_W,
} from './constants'
