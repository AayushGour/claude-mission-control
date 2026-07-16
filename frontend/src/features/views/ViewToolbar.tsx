/**
 * Per-View grouping/sort/filter control row (design.md §7.3/§7.4) —
 * rendered directly above the session grid: `All Sessions ▾  Group: Folder
 * ▾  Sort: Recent ▾  [Filters]`. The View switcher mirrors the sidebar's
 * View list for quick-switch (§7.3) without moving focus there; Group/Sort
 * persist the active View's chosen mode via `ViewService` (`updateViewGrouping`/
 * `updateViewSort`) — the actual re-clustering/re-sorting computation is
 * `groupSessions.ts`'s job (D25), not this component's.
 */
import { useState } from 'react'
import { Filter, X } from 'lucide-react'
import { Listbox, type ListboxOption } from '../../components/Listbox'
import { useViewStore } from '../../stores'
import {
  updateViewFilters,
  updateViewGrouping,
  updateViewSort,
  type GroupingMode,
  type SessionDTO,
  type SortMode,
  type ViewDTO,
} from '../../lib/ipc'
import {
  GROUPING_MODE_LABELS,
  GROUPING_MODE_OPTIONS,
  SORT_MODE_LABELS,
  SORT_MODE_OPTIONS,
  STATUS_GROUP_ORDER,
} from '../dashboard/constants'
import { getStatusMeta } from '../session-card/constants'
import {
  countActiveFilters,
  parseViewFilters,
  serializeViewFilters,
  type ViewFilters,
} from '../dashboard/filterSessions'

export interface ViewToolbarProps {
  views: ViewDTO[]
  activeView: ViewDTO
  /** Full (unfiltered) session list — used only to derive the Profile
   * filter's option list; grouping/sorting/filtering itself is applied by
   * the caller (`Dashboard`/`SessionGrid`), not here. */
  sessions: SessionDTO[]
  onSelectView: (viewId: string) => void
}

export function ViewToolbar({ views, activeView, sessions, onSelectView }: ViewToolbarProps) {
  const openDropdown = useViewStore((state) => state.openDropdown)
  const setOpenDropdown = useViewStore((state) => state.setOpenDropdown)

  const filters = parseViewFilters(activeView.filtersJson)
  const activeFilterCount = countActiveFilters(filters)

  const [folderDraft, setFolderDraft] = useState(filters.folder)
  const [branchDraft, setBranchDraft] = useState(filters.branch)

  // Re-sync local text drafts when the active View (or its persisted
  // filters) changes — e.g. switching Views, or another client updating
  // filters concurrently. Deliberately NOT a `useEffect` (React's own
  // "adjusting state when a prop changes" pattern, react.dev/learn/you-
  // might-not-need-an-effect): `setState` calls made directly during
  // render, guarded by a render-time comparison against the last-seen
  // View identity, are batched into the SAME render/commit rather than
  // triggering an extra effect-driven re-render.
  const viewFingerprint = `${activeView.id}:${activeView.filtersJson}`
  const [lastViewFingerprint, setLastViewFingerprint] = useState(viewFingerprint)
  if (viewFingerprint !== lastViewFingerprint) {
    setLastViewFingerprint(viewFingerprint)
    setFolderDraft(filters.folder)
    setBranchDraft(filters.branch)
  }

  const persistFilters = (next: ViewFilters) => {
    updateViewFilters(activeView.id, serializeViewFilters(next)).catch((err: unknown) => {
      console.error('ViewToolbar: failed to persist filters', err)
    })
  }

  const toggleStatusFilter = (status: string) => {
    const next = filters.status.includes(status)
      ? filters.status.filter((s) => s !== status)
      : [...filters.status, status]
    persistFilters({ ...filters, status: next })
  }

  const toggleProfileFilter = (profile: string) => {
    const next = filters.profile.includes(profile)
      ? filters.profile.filter((p) => p !== profile)
      : [...filters.profile, profile]
    persistFilters({ ...filters, profile: next })
  }

  const commitFolderDraft = () => {
    if (folderDraft === filters.folder) return
    persistFilters({ ...filters, folder: folderDraft })
  }

  const commitBranchDraft = () => {
    if (branchDraft === filters.branch) return
    persistFilters({ ...filters, branch: branchDraft })
  }

  const removeFilterChip = (dimension: keyof ViewFilters, value?: string) => {
    if (dimension === 'status' && value) {
      persistFilters({ ...filters, status: filters.status.filter((s) => s !== value) })
    } else if (dimension === 'profile' && value) {
      persistFilters({ ...filters, profile: filters.profile.filter((p) => p !== value) })
    } else if (dimension === 'folder') {
      setFolderDraft('')
      persistFilters({ ...filters, folder: '' })
    } else if (dimension === 'branch') {
      setBranchDraft('')
      persistFilters({ ...filters, branch: '' })
    }
  }

  const profileOptions = Array.from(new Set(sessions.map((s) => s.profile).filter(Boolean))).sort()

  const viewOptions: ListboxOption<string>[] = views.map((v) => ({ value: v.id, label: v.name }))
  const groupOptions: ListboxOption<GroupingMode>[] = GROUPING_MODE_OPTIONS.map((mode) => ({
    value: mode,
    label: GROUPING_MODE_LABELS[mode],
  }))
  const sortOptions: ListboxOption<SortMode>[] = SORT_MODE_OPTIONS.map((mode) => ({
    value: mode,
    label: SORT_MODE_LABELS[mode],
  }))

  return (
    <div className="mb-3 flex flex-col gap-2" data-testid="view-toolbar">
      <div className="flex flex-wrap items-center gap-1">
        <Listbox
          label="Switch View"
          triggerText={activeView.name}
          options={viewOptions}
          value={activeView.id}
          onChange={onSelectView}
          isOpen={openDropdown === 'switcher'}
          onOpenChange={(open) => setOpenDropdown(open ? 'switcher' : null)}
          testId="view-switcher"
        />
        <Listbox
          label="Group"
          triggerText={`Group: ${GROUPING_MODE_LABELS[activeView.groupingMode]}`}
          options={groupOptions}
          value={activeView.groupingMode}
          onChange={(mode) => {
            updateViewGrouping(activeView.id, mode).catch((err: unknown) => {
              console.error('ViewToolbar: failed to update grouping mode', err)
            })
          }}
          isOpen={openDropdown === 'group'}
          onOpenChange={(open) => setOpenDropdown(open ? 'group' : null)}
          testId="group-dropdown"
        />
        <Listbox
          label="Sort"
          triggerText={`Sort: ${SORT_MODE_LABELS[activeView.sortMode]}`}
          options={sortOptions}
          value={activeView.sortMode}
          onChange={(mode) => {
            updateViewSort(activeView.id, mode).catch((err: unknown) => {
              console.error('ViewToolbar: failed to update sort mode', err)
            })
          }}
          isOpen={openDropdown === 'sort'}
          onOpenChange={(open) => setOpenDropdown(open ? 'sort' : null)}
          testId="sort-dropdown"
        />

        <div className="relative">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-body hover:bg-surface-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            aria-haspopup="dialog"
            aria-expanded={openDropdown === 'filters'}
            onClick={() => setOpenDropdown(openDropdown === 'filters' ? null : 'filters')}
            data-testid="filters-trigger"
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            Filters
            {activeFilterCount > 0 && (
              <span
                className="ml-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-medium text-white"
                data-testid="filters-badge"
              >
                {activeFilterCount}
              </span>
            )}
          </button>
          {openDropdown === 'filters' && (
            <div
              role="dialog"
              aria-label="Filters"
              className="absolute left-0 top-full z-10 mt-1 w-72 rounded-lg border border-hairline bg-canvas p-3 shadow-md"
              data-testid="filters-popover"
            >
              <fieldset className="mb-3">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                  Status
                </legend>
                <div className="flex flex-wrap gap-1">
                  {STATUS_GROUP_ORDER.map((status) => (
                    <label
                      key={status}
                      className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-sm text-body hover:bg-surface-soft"
                    >
                      <input
                        type="checkbox"
                        checked={filters.status.includes(status)}
                        onChange={() => toggleStatusFilter(status)}
                        data-testid={`filter-status-${status}`}
                      />
                      {getStatusMeta(status).label}
                    </label>
                  ))}
                </div>
              </fieldset>

              {profileOptions.length > 0 && (
                <fieldset className="mb-3">
                  <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    Profile
                  </legend>
                  <div className="flex flex-wrap gap-1">
                    {profileOptions.map((profile) => (
                      <label
                        key={profile}
                        className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-sm text-body hover:bg-surface-soft"
                      >
                        <input
                          type="checkbox"
                          checked={filters.profile.includes(profile)}
                          onChange={() => toggleProfileFilter(profile)}
                          data-testid={`filter-profile-${profile}`}
                        />
                        {profile}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              <label className="mb-2 block text-sm text-body">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
                  Folder / repository contains
                </span>
                <input
                  type="text"
                  value={folderDraft}
                  onChange={(e) => setFolderDraft(e.target.value)}
                  onBlur={commitFolderDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitFolderDraft()
                  }}
                  className="w-full rounded-sm border border-hairline bg-canvas px-2 py-1 text-sm focus:border-accent-500 focus:outline-none"
                  data-testid="filter-folder-input"
                />
              </label>

              <label className="mb-2 block text-sm text-body">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
                  Branch contains
                </span>
                <input
                  type="text"
                  value={branchDraft}
                  onChange={(e) => setBranchDraft(e.target.value)}
                  onBlur={commitBranchDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitBranchDraft()
                  }}
                  className="w-full rounded-sm border border-hairline bg-canvas px-2 py-1 text-sm focus:border-accent-500 focus:outline-none"
                  data-testid="filter-branch-input"
                />
              </label>

              <p className="text-xs text-muted">Matches ALL selected filters.</p>
            </div>
          )}
        </div>
      </div>

      {activeFilterCount > 0 && (
        <div className="flex flex-wrap gap-1" data-testid="active-filter-chips">
          {filters.status.map((status) => (
            <FilterChip
              key={`status-${status}`}
              label={getStatusMeta(status).label}
              onRemove={() => removeFilterChip('status', status)}
            />
          ))}
          {filters.profile.map((profile) => (
            <FilterChip
              key={`profile-${profile}`}
              label={profile}
              onRemove={() => removeFilterChip('profile', profile)}
            />
          ))}
          {filters.folder && (
            <FilterChip label={`Folder: ${filters.folder}`} onRemove={() => removeFilterChip('folder')} />
          )}
          {filters.branch && (
            <FilterChip label={`Branch: ${filters.branch}`} onRemove={() => removeFilterChip('branch')} />
          )}
        </div>
      )}
    </div>
  )
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs text-accent-600">
      {label}
      <button
        type="button"
        aria-label={`Remove filter ${label}`}
        onClick={onRemove}
        className="rounded-full hover:bg-accent-500/20"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  )
}
