/**
 * TanStack Query hook for the Views list (Decision D6 — `ViewService`,
 * T27, is the backend source of truth for View/Group persistence). Mirrors
 * `queries/sessions.ts`'s exact pattern: cache `listViews()`, invalidate on
 * the backend's `view:changed`/`group:changed` events, never hold a second
 * copy of View state.
 */
import { useEffect } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { eventRegistry, listViews, type ViewDTO } from '../lib/ipc'

/** Single canonical query key for the Views list — never re-typed inline. */
export const VIEWS_QUERY_KEY = ['views'] as const

export function useViewsQuery(): UseQueryResult<ViewDTO[]> {
  const queryClient = useQueryClient()

  useEffect(() => {
    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: VIEWS_QUERY_KEY })
    }
    const unsubscribeView = eventRegistry.subscribeViewChanged(invalidate)
    const unsubscribeGroup = eventRegistry.subscribeGroupChanged(invalidate)
    return () => {
      unsubscribeView()
      unsubscribeGroup()
    }
  }, [queryClient])

  return useQuery({
    queryKey: VIEWS_QUERY_KEY,
    queryFn: listViews,
  })
}
