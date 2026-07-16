/**
 * File Explorer panel (design.md §5.2a, task-board.md T33) — slots into
 * `Workspace.tsx`'s `workspace-explorer-slot` placeholder (T32). Owns:
 * virtualized tree rendering (`@tanstack/react-virtual`, D23), the WAI-
 * ARIA Tree View keyboard pattern (AC-B10), git decorations, inline
 * search/filter, and empty/loading/error states. `useFileTree.ts` owns the
 * IPC/lazy-watch data layer this component renders.
 *
 * Search/filter scoping note (task-board.md T33 point 4): design.md §5.2a
 * describes filtering "the tree in place" while typing, auto-expanding
 * ancestors of matches. `FileTreeService.Search` (internal/fsys, T26) is
 * scoped to a SINGLE directory's own children server-side (its doc
 * comment: "Returns results from the same directory listing as
 * listFiles") — it isn't a recursive whole-tree search, and T33's brief is
 * explicit that a new backend call per keystroke is out anyway. So this
 * filters the tree the user has ALREADY loaded by expanding folders
 * (`fileTree.ts`'s `buildVisibleRows`), entirely client-side, debounced.
 * A file inside a folder the user never expanded genuinely can't be found
 * by the filter — an honest, documented scoping limitation, not a bug.
 *
 * WAI-ARIA tree pattern note: with virtualization, only rows near the
 * viewport are ever mounted, so true DOM nesting of `role="treeitem"`
 * inside `role="group"` per level isn't practical. This flattens every
 * row to a sibling under `role="tree"` and conveys depth via `aria-level`
 * instead — an accepted alternative for virtualized trees (the same
 * flatten-and-convey-depth-via-aria-level shape used by e.g. VS Code's
 * own web-based file tree).
 */
import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { AlertTriangle, ChevronRight, PauseCircle, Search, X } from 'lucide-react'
import { useFileTree } from './useFileTree'
import { isFocusableRow, type FlatRow } from './fileTree'
import { FileTreeIcon } from './FileTreeIcon'
import { GitStatusBadge } from './GitStatusBadge'
import {
  EXPLORER_INDENT_PX,
  EXPLORER_ROW_BASE_PADDING_PX,
  EXPLORER_ROW_HEIGHT_PX,
  EXPLORER_SKELETON_ROW_COUNT,
  EXPLORER_VIRTUALIZER_OVERSCAN,
  GIT_STATUS_DELETED,
} from './fileTreeConstants'

export interface FileExplorerProps {
  sessionId: string
  rootPath: string
  /** Opens a file in the editor (T34's integration point — the Explorer
   * never opens files itself, design.md §5.2a/§5.2b: "Opening files: only
   * from the Explorer"). Optional and safely a no-op until T34 wires the
   * Monaco panel in; the prop existing now is the deliberate seam. */
  onOpenFile?: (path: string) => void
}

type EntryRow = Extract<FlatRow, { kind: 'entry' }>

function rowPaddingLeft(depth: number): number {
  return EXPLORER_ROW_BASE_PADDING_PX + depth * EXPLORER_INDENT_PX
}

export function FileExplorer({ sessionId, rootPath, onOpenFile }: FileExplorerProps) {
  const { rows, query, setQuery, isFiltering, toggleExpand, expand, collapse, rootState } =
    useFileTree(sessionId, rootPath)

  const [searchOpen, setSearchOpen] = useState(false)
  const searchToggleRef = useRef<HTMLButtonElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const focusablePaths = useMemo(() => rows.filter(isFocusableRow).map((row) => row.path), [rows])

  const [focusedPath, setFocusedPath] = useState<string | null>(null)
  // "Adjust state during render" pattern (React docs; same idiom
  // `Workspace.tsx`'s `liveSplit`/`prevSplit` pair already documents) —
  // keeps `focusedPath` valid whenever the visible-rows list changes
  // (load resolves, expand/collapse, filter) without a `useEffect`+
  // setState, which the react-hooks `set-state-in-effect` rule flags for
  // exactly this "derive/reset local state when a computed value changes"
  // case.
  const firstFocusable = focusablePaths[0] ?? null
  const [prevFirstFocusable, setPrevFirstFocusable] = useState<string | null>(firstFocusable)
  if (firstFocusable !== prevFirstFocusable) {
    setPrevFirstFocusable(firstFocusable)
    if (focusedPath === null || !focusablePaths.includes(focusedPath)) {
      setFocusedPath(firstFocusable)
    }
  }

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const parentRef = useRef<HTMLDivElement | null>(null)

  // react-hooks/incompatible-library: @tanstack/react-virtual returns
  // functions (getVirtualItems/getTotalSize/scrollToIndex) the React
  // Compiler can't prove are memoization-stable, so it skips compiling
  // this component. Safe here — `rowVirtualizer`'s methods are only ever
  // called directly in this same component's own render/handlers below,
  // never passed as props into a `React.memo`-wrapped child (the "stale
  // UI" failure mode the rule warns about), and this is D23's locked
  // tree-virtualization library (coding-standards.md/project-context D23)
  // with no in-tree alternative to swap to.
  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => EXPLORER_ROW_HEIGHT_PX,
    overscan: EXPLORER_VIRTUALIZER_OVERSCAN,
    getItemKey: (index) => rows[index]?.key ?? index,
  })

  function focusPath(path: string | null) {
    setFocusedPath(path)
    if (!path) return
    const el = rowRefs.current.get(path)
    if (el) {
      el.focus()
      return
    }
    const index = rows.findIndex((row) => row.kind === 'entry' && row.path === path)
    if (index === -1) return
    rowVirtualizer.scrollToIndex(index, { align: 'auto' })
    // The target row may not be mounted yet on this same tick (its DOM
    // node materializes on react-virtual's next measured render) — retry
    // the imperative focus one tick later, same pattern
    // `components/Listbox.tsx` already uses for "focus the option after
    // the DOM catches up".
    setTimeout(() => {
      rowRefs.current.get(path)?.focus()
    }, 0)
  }

  function activateRow(row: EntryRow) {
    if (row.isDir) {
      toggleExpand(row.path)
    } else {
      onOpenFile?.(row.path)
    }
  }

  function handleTreeKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (focusablePaths.length === 0) return
    const currentIndex = focusedPath ? focusablePaths.indexOf(focusedPath) : -1
    const currentRow =
      currentIndex >= 0
        ? (rows.find((row) => row.kind === 'entry' && row.path === focusedPath) as
            EntryRow | undefined)
        : undefined

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault()
        const nextIndex = Math.min(currentIndex + 1, focusablePaths.length - 1)
        focusPath(focusablePaths[Math.max(nextIndex, 0)] ?? null)
        break
      }
      case 'ArrowUp': {
        event.preventDefault()
        const prevIndex = Math.max(currentIndex - 1, 0)
        focusPath(focusablePaths[prevIndex] ?? null)
        break
      }
      case 'Home': {
        event.preventDefault()
        focusPath(focusablePaths[0] ?? null)
        break
      }
      case 'End': {
        event.preventDefault()
        focusPath(focusablePaths[focusablePaths.length - 1] ?? null)
        break
      }
      case 'ArrowRight': {
        if (!currentRow) break
        event.preventDefault()
        if (!currentRow.isDir) break
        if (!currentRow.expanded) {
          expand(currentRow.path)
          break
        }
        const rowIndex = rows.findIndex((row) => row.key === currentRow.key)
        const next = rows[rowIndex + 1]
        if (next && isFocusableRow(next) && next.depth > currentRow.depth) {
          focusPath(next.path)
        }
        break
      }
      case 'ArrowLeft': {
        if (!currentRow) break
        event.preventDefault()
        if (currentRow.isDir && currentRow.expanded) {
          collapse(currentRow.path)
        } else if (currentRow.depth > 0) {
          focusPath(currentRow.parentPath)
        }
        break
      }
      case 'Enter':
      case ' ': {
        if (!currentRow) break
        event.preventDefault()
        activateRow(currentRow)
        break
      }
      default:
        break
    }
  }

  function closeSearchAndClear() {
    setQuery('')
    setSearchOpen(false)
    searchToggleRef.current?.focus()
  }

  return (
    <div className="flex h-full flex-col overflow-hidden" data-testid="file-explorer">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          Explorer
          {rootState.paused && (
            <span title="Live updates paused for this folder — collapse and reopen the workspace to resume">
              <PauseCircle
                className="h-3 w-3 text-muted-soft"
                role="img"
                aria-label="Live updates paused for this folder"
                data-testid="explorer-root-paused-indicator"
              />
            </span>
          )}
        </span>
        <button
          ref={searchToggleRef}
          type="button"
          aria-label={searchOpen ? 'Hide file search' : 'Search files'}
          aria-pressed={searchOpen}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-cream-strong hover:text-body focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onClick={() => {
            if (searchOpen) {
              closeSearchAndClear()
            } else {
              setSearchOpen(true)
              setTimeout(() => searchInputRef.current?.focus(), 0)
            }
          }}
          data-testid="explorer-search-toggle"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {searchOpen && (
        <div className="px-3 pb-2">
          <div className="relative">
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation()
                  closeSearchAndClear()
                }
              }}
              placeholder="Filter files…"
              aria-label="Filter files"
              className="w-full rounded-sm border border-hairline bg-canvas px-2 py-1 pr-6 text-sm text-ink placeholder:text-muted-soft focus:border-accent-500 focus:outline-none"
              data-testid="explorer-search-input"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                className="absolute right-1 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center text-muted hover:text-body"
                onClick={() => {
                  setQuery('')
                  searchInputRef.current?.focus()
                }}
                data-testid="explorer-search-clear"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {rootState.status === 'loading' ? (
          <ExplorerSkeleton />
        ) : rootState.status === 'error' ? (
          <ExplorerErrorBanner message={rootState.errorMessage} />
        ) : rows.length === 1 && rows[0].kind === 'empty' && rows[0].depth === 0 ? (
          <ExplorerEmptyPanel
            message={rows[0].message ?? 'No files in this folder'}
            showClear={isFiltering}
            onClear={closeSearchAndClear}
          />
        ) : (
          <div
            ref={parentRef}
            role="tree"
            aria-label="File Explorer"
            className="h-full overflow-y-auto focus:outline-none"
            onKeyDown={handleTreeKeyDown}
            data-testid="file-tree"
          >
            <div
              style={{ height: rowVirtualizer.getTotalSize(), position: 'relative', width: '100%' }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index]
                if (!row) return null
                return (
                  <div
                    key={row.key}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: EXPLORER_ROW_HEIGHT_PX,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    {row.kind === 'entry' ? (
                      <FileTreeRow
                        row={row}
                        isFocused={row.path === focusedPath}
                        onFocusRow={() => setFocusedPath(row.path)}
                        onSelect={() => {
                          setFocusedPath(row.path)
                          if (!row.isDir) onOpenFile?.(row.path)
                        }}
                        onToggleExpand={() => {
                          setFocusedPath(row.path)
                          toggleExpand(row.path)
                        }}
                        registerRef={(el) => {
                          if (el) rowRefs.current.set(row.path, el)
                          else rowRefs.current.delete(row.path)
                        }}
                      />
                    ) : (
                      <PlaceholderRow row={row} />
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

interface FileTreeRowProps {
  row: EntryRow
  isFocused: boolean
  onFocusRow: () => void
  onSelect: () => void
  onToggleExpand: () => void
  registerRef: (el: HTMLDivElement | null) => void
}

function FileTreeRow({
  row,
  isFocused,
  onFocusRow,
  onSelect,
  onToggleExpand,
  registerRef,
}: FileTreeRowProps) {
  return (
    <div
      ref={registerRef}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={row.isDir ? row.expanded : undefined}
      aria-selected={isFocused}
      tabIndex={isFocused ? 0 : -1}
      style={{ paddingLeft: rowPaddingLeft(row.depth) }}
      className="flex h-full min-w-0 cursor-pointer items-center gap-1.5 pr-2 outline-none hover:bg-surface-cream-strong aria-selected:bg-accent-100 focus-visible:bg-accent-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring"
      onClick={onSelect}
      onDoubleClick={() => {
        if (row.isDir) onToggleExpand()
      }}
      onFocus={onFocusRow}
      data-testid={`file-row-${row.path}`}
    >
      {row.isDir ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className="flex h-4 w-4 shrink-0 items-center justify-center text-muted hover:text-body"
          onClick={(event) => {
            event.stopPropagation()
            onToggleExpand()
          }}
        >
          <ChevronRight
            className={`h-3 w-3 transition-transform duration-motion-fast ease-motion-fast ${
              row.expanded ? 'rotate-90' : ''
            }`}
          />
        </button>
      ) : (
        <span className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}

      <FileTreeIcon
        name={row.name}
        isDir={row.isDir}
        isExpanded={row.expanded}
        className="h-3.5 w-3.5 shrink-0 text-muted"
      />

      <span
        className={`min-w-0 flex-1 truncate text-sm ${
          row.isDir ? 'font-medium text-ink' : 'text-body'
        } ${row.gitStatus === GIT_STATUS_DELETED ? 'line-through' : ''}`}
      >
        {row.name}
      </span>

      {row.isDir && row.hasChangedDescendant && !row.gitStatus && (
        <>
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted"
            data-testid={`changed-descendant-dot-${row.path}`}
          />
          <span className="sr-only">Contains changed files</span>
        </>
      )}

      {row.gitStatus && <GitStatusBadge status={row.gitStatus} />}

      {row.paused && (
        <span title="Live updates paused — collapse and reopen to resume">
          <PauseCircle
            className="ml-1 h-3 w-3 shrink-0 text-muted-soft"
            role="img"
            aria-label="Live updates paused"
            data-testid={`paused-indicator-${row.path}`}
          />
        </span>
      )}
    </div>
  )
}

function PlaceholderRow({
  row,
}: {
  row: Extract<FlatRow, { kind: 'loading' | 'error' | 'empty' }>
}) {
  const paddingLeft = rowPaddingLeft(row.depth)

  if (row.kind === 'loading') {
    return (
      <div
        role="presentation"
        style={{ paddingLeft }}
        className="flex h-full items-center gap-2 pr-2"
        data-testid={`file-row-loading-${row.parentPath}`}
      >
        <span
          className="h-3 w-2/5 max-w-[100px] animate-pulse rounded bg-hairline motion-reduce:animate-none"
          aria-hidden="true"
        />
      </div>
    )
  }

  if (row.kind === 'error') {
    return (
      <div
        role="presentation"
        style={{ paddingLeft }}
        className="flex h-full items-center gap-1.5 pr-2 text-xs text-danger-500"
        data-testid={`file-row-error-${row.parentPath}`}
      >
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{row.message}</span>
      </div>
    )
  }

  return (
    <div
      role="presentation"
      style={{ paddingLeft }}
      className="flex h-full items-center pr-2 text-xs text-muted-soft"
      data-testid={`file-row-empty-${row.parentPath}`}
    >
      {row.message}
    </div>
  )
}

function ExplorerSkeleton() {
  return (
    <div data-testid="explorer-skeleton">
      <span role="status" className="sr-only">
        Loading files…
      </span>
      <div aria-hidden="true" className="flex flex-col gap-2 px-3 py-2">
        {Array.from({ length: EXPLORER_SKELETON_ROW_COUNT }).map((_, index) => (
          <span
            key={index}
            className="h-[14px] animate-pulse rounded bg-hairline motion-reduce:animate-none"
            style={{ width: `${64 - index * 5}%` }}
          />
        ))}
      </div>
    </div>
  )
}

function ExplorerErrorBanner({ message }: { message?: string }) {
  return (
    <div
      role="alert"
      className="mx-2 mt-2 rounded-md border border-danger-50 bg-danger-50 px-3 py-2 text-xs text-danger-500"
      data-testid="explorer-error-banner"
    >
      {message ?? 'This folder is no longer accessible.'}
    </div>
  )
}

function ExplorerEmptyPanel({
  message,
  showClear,
  onClear,
}: {
  message: string
  showClear: boolean
  onClear: () => void
}) {
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center"
      data-testid="explorer-empty"
    >
      <p className="text-sm text-muted">{message}</p>
      {showClear && (
        <button
          type="button"
          className="text-xs font-medium text-accent-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onClick={onClear}
          data-testid="explorer-clear-search-link"
        >
          Clear search
        </button>
      )}
    </div>
  )
}
