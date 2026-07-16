/**
 * Zustand store for View/Group *ephemeral* UI state (Decision D6 —
 * Zustand owns client-only state; `queries/views.ts`/`ViewService` own
 * anything the Go backend is the source of truth for). Two things live
 * here:
 *
 *  1. `activeViewId` — which View the sidebar/toolbar currently show.
 *     Views themselves are persisted server-side (name/position/grouping/
 *     sort/filters/layout, T27/`ViewService`), but *which one is active
 *     right now* is not part of that persisted shape (design.md §7.6 lists
 *     exactly what persists per View, and "active View" isn't on it) — so
 *     it's client-only, same as Phase 4's future full-workspace-restore
 *     scope, not this task's.
 *  2. Ephemeral UI toggles: which Group/Sort/Filters/View-switcher
 *     dropdown is open (design.md §7.3 — at most one at a time), and
 *     derived-grouping (folder/repository/profile/branch/status) collapse
 *     state — the one exception to "collapse persists via ViewService" is
 *     that DERIVED groups have no backing `groups` DB row to persist
 *     against (only CUSTOM groups do, `SetGroupCollapsed`/T27); tracked
 *     here instead, keyed by `sessionGroupKey()` (features/dashboard/
 *     groupSessions.ts) so both sides agree on group identity.
 */
import { create } from 'zustand'

export type ViewDropdown = 'switcher' | 'group' | 'sort' | 'filters' | null

interface ViewStoreState {
  activeViewId: string | null
  setActiveViewId: (id: string) => void

  openDropdown: ViewDropdown
  setOpenDropdown: (dropdown: ViewDropdown) => void

  /** Keys are `sessionGroupKey(mode, group)` for derived-mode groups only. */
  collapsedDerivedGroups: Set<string>
  toggleDerivedGroupCollapsed: (key: string) => void
  isDerivedGroupCollapsed: (key: string) => boolean
}

export const useViewStore = create<ViewStoreState>((set, get) => ({
  activeViewId: null,
  setActiveViewId: (id) => set({ activeViewId: id }),

  openDropdown: null,
  setOpenDropdown: (dropdown) => set({ openDropdown: dropdown }),

  collapsedDerivedGroups: new Set(),
  toggleDerivedGroupCollapsed: (key) =>
    set((state) => {
      const next = new Set(state.collapsedDerivedGroups)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return { collapsedDerivedGroups: next }
    }),
  isDerivedGroupCollapsed: (key) => get().collapsedDerivedGroups.has(key),
}))
