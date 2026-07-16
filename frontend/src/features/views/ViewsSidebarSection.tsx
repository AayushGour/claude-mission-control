/**
 * Sidebar Views list (design.md §7.1/§7.2/§7.5) — replaces Phase 1's
 * static single "All Sessions" entry (D17 point 5) with real create/
 * rename/delete(→ConfirmDialog)/reorder + an active-View switcher.
 *
 * Data split (Decision D6): `useViewsQuery` (TanStack Query) is the
 * persisted-View source of truth, invalidated by the backend's
 * `view:changed`/`group:changed` events; `useViewStore` (Zustand) owns
 * which View is currently *active* — client-only state, not part of what
 * `ViewService` persists per View (design.md §7.6's field list doesn't
 * include "active").
 *
 * Reorder note: uses explicit keyboard-accessible Move-up/Move-down
 * controls rather than pointer drag-and-drop — see `reorder.ts`'s doc
 * comment for why (avoids a throwaway second drag implementation ahead of
 * T30's shared `react-grid-layout` drag pattern landing).
 */
import { useState } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'
import { useViewsQuery } from '../../queries'
import { useViewStore } from '../../stores'
import { createView, deleteView, renameView, reorderViews, type ViewDTO } from '../../lib/ipc'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { DEFAULT_VIEW_ID } from '../dashboard/constants'
import { moveItem } from './reorder'
import { useActiveView } from './useActiveView'

export function ViewsSidebarSection() {
  const viewsQuery = useViewsQuery()
  const views = viewsQuery.data ?? []
  const activeView = useActiveView(views)
  const activeViewId = activeView?.id ?? null
  const setActiveViewId = useViewStore((state) => state.setActiveViewId)

  const [isCreating, setIsCreating] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)

  const [renamingViewId, setRenamingViewId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const [openMenuViewId, setOpenMenuViewId] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<ViewDTO | null>(null)

  const startCreate = () => {
    setOpenMenuViewId(null)
    setIsCreating(true)
    setNewViewName('')
    setCreateError(null)
  }

  const cancelCreate = () => {
    setIsCreating(false)
    setNewViewName('')
    setCreateError(null)
  }

  const commitCreate = () => {
    const name = newViewName.trim()
    if (name.length === 0) {
      setCreateError('Give this View a name.')
      return
    }
    createView(name)
      .then((view) => {
        setActiveViewId(view.id)
        setIsCreating(false)
        setNewViewName('')
      })
      .catch((err: unknown) => {
        setCreateError(err instanceof Error ? err.message : 'Could not create this View.')
      })
  }

  const startRename = (view: ViewDTO) => {
    setOpenMenuViewId(null)
    setRenamingViewId(view.id)
    setRenameValue(view.name)
  }

  const commitRename = (view: ViewDTO) => {
    const name = renameValue.trim()
    setRenamingViewId(null)
    if (name.length === 0 || name === view.name) return
    renameView(view.id, name).catch((err: unknown) => {
      console.error('ViewsSidebarSection: rename failed', err)
    })
  }

  const confirmDelete = () => {
    const candidate = deleteCandidate
    if (!candidate) return
    const remaining = views.filter((v) => v.id !== candidate.id)
    deleteView(candidate.id)
      .then(() => {
        if (activeViewId === candidate.id) {
          const fallback = remaining.find((v) => v.id === DEFAULT_VIEW_ID) ?? remaining[0]
          if (fallback) setActiveViewId(fallback.id)
        }
      })
      .catch((err: unknown) => {
        console.error('ViewsSidebarSection: delete failed', err)
      })
      .finally(() => setDeleteCandidate(null))
  }

  const moveView = (index: number, direction: -1 | 1) => {
    const ids = views.map((v) => v.id)
    const moved = moveItem(ids, index, direction)
    if (moved === ids) return
    reorderViews(moved).catch((err: unknown) => {
      console.error('ViewsSidebarSection: reorder failed', err)
    })
  }

  return (
    <div>
      <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted">Views</h2>
      <ul role="list" className="flex flex-col gap-0.5">
        {views.map((view, index) => {
          const isActive = view.id === activeViewId
          return (
            <li key={view.id}>
              {renamingViewId === view.id ? (
                <input
                  autoFocus
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(view)
                    if (e.key === 'Escape') setRenamingViewId(null)
                  }}
                  onBlur={() => commitRename(view)}
                  aria-label="View name"
                  className="w-full rounded-sm border border-accent-500 bg-canvas px-2 py-1 text-sm text-ink focus:outline-none"
                  data-testid="view-rename-input"
                />
              ) : (
                <div
                  className={`group flex items-center gap-0.5 rounded-sm pr-1 ${
                    isActive
                      ? 'border-l-2 border-accent-500 bg-accent-100'
                      : 'border-l-2 border-transparent hover:bg-surface-cream-strong'
                  }`}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-sm font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => setActiveViewId(view.id)}
                    data-testid={`view-row-${view.id}`}
                  >
                    {view.name}
                  </button>

                  <div className="hidden shrink-0 items-center group-hover:flex group-focus-within:flex">
                    <button
                      type="button"
                      className="flex h-5 w-4 items-center justify-center text-muted hover:text-body disabled:opacity-30"
                      aria-label={`Move ${view.name} up`}
                      disabled={index === 0}
                      onClick={() => moveView(index, -1)}
                      data-testid={`view-move-up-${view.id}`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="flex h-5 w-4 items-center justify-center text-muted hover:text-body disabled:opacity-30"
                      aria-label={`Move ${view.name} down`}
                      disabled={index === views.length - 1}
                      onClick={() => moveView(index, 1)}
                      data-testid={`view-move-down-${view.id}`}
                    >
                      ▼
                    </button>
                    <div className="relative">
                      <button
                        type="button"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-surface-cream-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                        aria-haspopup="menu"
                        aria-expanded={openMenuViewId === view.id}
                        aria-label={`${view.name} actions`}
                        onClick={() => setOpenMenuViewId(openMenuViewId === view.id ? null : view.id)}
                        data-testid={`view-overflow-trigger-${view.id}`}
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {openMenuViewId === view.id && (
                        <div
                          role="menu"
                          aria-label={`${view.name} actions`}
                          className="absolute right-0 top-full z-10 mt-1 min-w-[140px] rounded-md border border-hairline bg-canvas py-1 shadow-md"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            className="block w-full px-3 py-1.5 text-left text-sm text-body hover:bg-surface-soft"
                            onClick={() => startRename(view)}
                            data-testid={`view-rename-action-${view.id}`}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={views.length <= 1}
                            title={views.length <= 1 ? "Can't delete your only View." : undefined}
                            className="block w-full px-3 py-1.5 text-left text-sm text-danger-500 hover:bg-danger-50 disabled:cursor-not-allowed disabled:text-muted-soft disabled:hover:bg-transparent"
                            onClick={() => {
                              setOpenMenuViewId(null)
                              setDeleteCandidate(view)
                            }}
                            data-testid={`view-delete-action-${view.id}`}
                          >
                            Delete View
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </li>
          )
        })}

        <li>
          {isCreating ? (
            <div className="px-1">
              <input
                autoFocus
                type="text"
                value={newViewName}
                onChange={(e) => {
                  setNewViewName(e.target.value)
                  setCreateError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitCreate()
                  if (e.key === 'Escape') cancelCreate()
                }}
                onBlur={cancelCreate}
                placeholder="View name"
                aria-label="New View name"
                className="w-full rounded-sm border border-accent-500 bg-canvas px-2 py-1 text-sm text-ink focus:outline-none"
                data-testid="new-view-input"
              />
              {createError && (
                <p className="mt-1 text-xs text-danger-500" role="alert" data-testid="new-view-error">
                  {createError}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="flex w-full items-center gap-1 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-accent-600 hover:bg-accent-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              onClick={startCreate}
              data-testid="new-view-button"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New View
            </button>
          )}
        </li>
      </ul>

      {deleteCandidate && (
        <ConfirmDialog
          isOpen
          title={`Delete '${deleteCandidate.name}'?`}
          message="Sessions in this View keep running, and their History is kept — only this View's layout and groups are removed."
          confirmLabel="Delete View"
          onConfirm={confirmDelete}
          onCancel={() => setDeleteCandidate(null)}
        />
      )}
    </div>
  )
}
