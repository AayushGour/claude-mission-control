/**
 * queries — TanStack Query hooks over `lib/ipc` bound-method calls, with
 * Wails backend events (`session:changed`, `session:ended`, ...) driving
 * `invalidateQueries` (Decision D6, project-context.md). The Go backend
 * stays the single source of truth for Session (§9.2); this layer only
 * caches it.
 *
 * Filled in by T14 (task-board.md).
 */
export { useSessionsQuery, SESSIONS_QUERY_KEY } from './sessions'
export { useProfilesQuery, PROFILES_QUERY_KEY } from './profiles'
export { useViewsQuery, VIEWS_QUERY_KEY } from './views'
