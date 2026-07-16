/**
 * TanStack Query hook for the profile list (Decision D6). Phase 1 returns
 * at most one profile (T10 `internal/profile` subset) and there is no
 * backend event for profile changes yet (live multi-profile discovery is
 * Phase 3, project-context.md story 11) — so unlike `useSessionsQuery`
 * this hook has nothing to subscribe to yet; it fetches once per mount
 * and relies on TanStack Query's normal cache/staleTime behavior.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { listProfiles, type ProfileDTO } from '../lib/ipc'

/** Single canonical query key for the profile list — never re-typed inline. */
export const PROFILES_QUERY_KEY = ['profiles'] as const

export function useProfilesQuery(): UseQueryResult<ProfileDTO[]> {
  return useQuery({
    queryKey: PROFILES_QUERY_KEY,
    queryFn: listProfiles,
  })
}
