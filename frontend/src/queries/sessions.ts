/**
 * TanStack Query hook for the session list (Decision D6). The Go backend's
 * in-memory session registry is the single source of truth (§9.2) — this
 * hook only caches `listSessions()` and invalidates that cache whenever
 * the backend pushes a `session:changed`/`session:ended`/`session:discovered`
 * event, never a second source of session state.
 */
import { useEffect } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { eventRegistry, listSessions, type SessionDTO } from '../lib/ipc'

/** Single canonical query key for the session list — never re-typed inline. */
export const SESSIONS_QUERY_KEY = ['sessions'] as const

export function useSessionsQuery(): UseQueryResult<SessionDTO[]> {
  const queryClient = useQueryClient()

  useEffect(() => {
    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY })
    }
    const unsubscribeChanged = eventRegistry.subscribeSessionChanged(invalidate)
    const unsubscribeEnded = eventRegistry.subscribeSessionEnded(invalidate)
    const unsubscribeDiscovered = eventRegistry.subscribeSessionDiscovered(invalidate)
    return () => {
      unsubscribeChanged()
      unsubscribeEnded()
      unsubscribeDiscovered()
    }
  }, [queryClient])

  return useQuery({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: listSessions,
  })
}
