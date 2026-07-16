/**
 * features/dashboard — the primary layout (§12): profiles bar, sidebar
 * shell, session grid, status bar; TanStack Query on `Session.List`
 * invalidated by session events.
 *
 * Filled in by T14 (task-board.md).
 */
export { Dashboard } from './Dashboard'
export { ProfilesBar, type ProfilesBarProps } from './ProfilesBar'
export { Sidebar } from './Sidebar'
export { SessionGrid, type SessionGridProps } from './SessionGrid'
export { SessionGridSkeleton } from './SessionGridSkeleton'
export { SessionCardSkeleton } from './SessionCardSkeleton'
export { StatusBar, type StatusBarProps } from './StatusBar'
export { EmptyState, type EmptyStateProps } from './EmptyState'
export { groupSessionsByFolder, type SessionGroup } from './groupSessions'
export { APP_VERSION, DEFAULT_VIEW_NAME, UNGROUPED_LABEL, SKELETON_CARD_COUNT } from './constants'
