/**
 * stores — Zustand stores for ephemeral/client UI state (active View,
 * selection, drag state, collapse). Backend-derived data lives in
 * `queries/` instead (Decision D6, project-context.md).
 *
 * Filled in starting T12+ (task-board.md) as features need client state.
 */
export { useViewStore, type ViewDropdown } from './useViewStore'
export { useLayoutStore } from './useLayoutStore'
