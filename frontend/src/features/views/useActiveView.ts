/**
 * Resolves + maintains the active-View selection (client-only per D6 —
 * "active View" isn't part of what `ViewService` persists per View,
 * design.md §7.6's field list) against the live Views list: initializes to
 * the seeded default View on first load only.
 *
 * Deliberately does NOT auto-"correct" `activeViewId` away just because it
 * transiently isn't present in the current `views` list — TanStack
 * Query's cache is refetched asynchronously (on `view:changed`), so right
 * after `createView()` resolves there's a real window where the just-set
 * `activeViewId` genuinely isn't in `views` yet even though it's about to
 * be (verified by a real race in `ViewsSidebarSection.test.tsx`'s create
 * flow — an earlier version of this hook reverted the selection back to
 * the default View during exactly that window). The one place a View
 * legitimately disappears out from under the active selection — deletion —
 * already computes and sets its own correct fallback directly
 * (`ViewsSidebarSection.confirmDelete`, design.md §7.5), so a generic
 * "not found ⇒ revert" effect here isn't needed for correctness and would
 * only reintroduce the race. The render-time fallback below (`??`) still
 * keeps the UI from ever pointing at nothing while `views` is loading.
 *
 * Both `Dashboard` (renders the active View's grid) and
 * `ViewsSidebarSection` (marks the active row) call this same hook rather
 * than each re-deriving the fallback formula (coding-standards.md DRY) —
 * calling it from more than one still-mounted component is safe/idempotent.
 */
import { useEffect } from 'react'
import type { ViewDTO } from '../../lib/ipc'
import { useViewStore } from '../../stores'
import { DEFAULT_VIEW_ID } from '../dashboard/constants'

export function useActiveView(views: ViewDTO[]): ViewDTO | undefined {
  const activeViewId = useViewStore((state) => state.activeViewId)
  const setActiveViewId = useViewStore((state) => state.setActiveViewId)

  useEffect(() => {
    if (activeViewId !== null) return
    if (views.length === 0) return
    const fallback = views.find((v) => v.id === DEFAULT_VIEW_ID) ?? views[0]
    setActiveViewId(fallback.id)
  }, [views, activeViewId, setActiveViewId])

  return (
    views.find((v) => v.id === activeViewId) ?? views.find((v) => v.id === DEFAULT_VIEW_ID) ?? views[0]
  )
}
