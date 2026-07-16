/**
 * Pure, framework-agnostic file-tree flattening logic for the Explorer
 * panel (design.md §5.2a, task-board.md T33). Deliberately has zero React/
 * IPC dependencies so the flatten/filter algorithm — the part most worth
 * covering with focused unit tests — can be tested without a DOM or any
 * mocked bindings. `useFileTree.ts` owns the stateful/IPC side;
 * `FileExplorer.tsx` owns rendering.
 */
import type { DirEntryDTO } from '../../lib/ipc'

export type DirLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'

/** Per-directory state tracked by `useFileTree`, keyed by absolute path. */
export interface DirState {
  status: DirLoadStatus
  entries?: DirEntryDTO[]
  errorMessage?: string
  /** True once a live fsnotify watch is confirmed registered for this
   * directory (`WatchStateDTO.watching`). */
  watching: boolean
  /** True if this directory's watch was evicted by the watch-cap (D23's
   * "live-updates-paused beyond N" degrade) — live updates stopped until
   * the directory is re-expanded (which re-issues `watchFiles`). */
  paused: boolean
}

export function createIdleDirState(): DirState {
  return { status: 'idle', watching: false, paused: false }
}

/** One row as flattened for the virtualizer + WAI-ARIA tree (AC-B10).
 * `kind: 'entry'` rows are real files/directories (interactive,
 * `role="treeitem"`); `'loading'`/`'error'`/`'empty'` are non-interactive
 * status placeholders nested under their `parentPath` (design.md §5.2a's
 * per-directory loading/empty/error states) — keyboard nav and
 * `aria-posinset`/`aria-setsize` skip these. */
export type FlatRow =
  | {
      kind: 'entry'
      key: string
      path: string
      parentPath: string
      name: string
      isDir: boolean
      depth: number
      gitStatus?: string
      hasChangedDescendant: boolean
      expanded: boolean
      paused: boolean
    }
  | {
      kind: 'loading' | 'empty'
      key: string
      parentPath: string
      depth: number
      message?: string
    }
  | {
      kind: 'error'
      key: string
      parentPath: string
      depth: number
      message: string
    }

export interface BuildVisibleRowsOptions {
  rootPath: string
  tree: ReadonlyMap<string, DirState>
  expandedPaths: ReadonlySet<string>
  /** Raw (not-yet-debounced-by-the-caller) filter text; this function
   * normalizes it itself so callers can pass either the live or debounced
   * value depending on what they want to compute. */
  filterQuery: string
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase()
}

function matchesQuery(name: string, query: string): boolean {
  return query === '' || name.toLowerCase().includes(query)
}

/**
 * Recursively determines whether `path`'s ALREADY-LOADED subtree (cached
 * in `tree`) contains any entry matching `query`. Deliberately scoped to
 * already-fetched data only: `FileTreeService.Search` (internal/fsys, T26)
 * searches a single directory's own children server-side, not recursively
 * across the whole tree (confirmed against its doc comment — "Returns
 * results from the same directory listing as listFiles"), so a folder the
 * user never expanded genuinely can't be searched into without a backend
 * call per keystroke, which task-board.md T33 point 4 explicitly rules
 * out. `FileExplorer.tsx`'s doc comment has the full reasoning.
 */
function directoryHasMatch(
  path: string,
  tree: ReadonlyMap<string, DirState>,
  query: string,
  cache: Map<string, boolean>,
): boolean {
  const cached = cache.get(path)
  if (cached !== undefined) return cached

  // Seed `false` before recursing so a (theoretically impossible, but
  // defensive) cyclical path graph can't infinite-loop.
  cache.set(path, false)

  const dir = tree.get(path)
  let result = false
  if (dir && dir.status === 'loaded' && dir.entries) {
    for (const entry of dir.entries) {
      if (matchesQuery(entry.name, query)) {
        result = true
        break
      }
      if (entry.isDir && directoryHasMatch(entry.path, tree, query, cache)) {
        result = true
        break
      }
    }
  }
  cache.set(path, result)
  return result
}

/**
 * Flattens the expanded-tree state into an ordered list of visible rows
 * for the virtualizer — the standard flatten-for-@tanstack/react-virtual
 * pattern for a tree view (design.md §5.2a, task-board.md T33 point 1).
 *
 * When `filterQuery` is non-empty, entries that don't match (and
 * directories with no matching already-loaded descendant) are hidden, and
 * any directory containing a match is force-shown-expanded regardless of
 * `expandedPaths` (design.md: "auto-expanding ancestor folders of any
 * match so results are reachable without manual expand-clicking").
 */
export function buildVisibleRows(options: BuildVisibleRowsOptions): FlatRow[] {
  const { rootPath, tree, expandedPaths, filterQuery } = options
  const query = normalizeQuery(filterQuery)
  const isFiltering = query !== ''
  const matchCache = new Map<string, boolean>()
  const rows: FlatRow[] = []

  function pushDirBody(path: string, depth: number) {
    const dir = tree.get(path)
    if (!dir || dir.status === 'idle') return

    if (dir.status === 'loading') {
      rows.push({ kind: 'loading', key: `${path}::loading`, parentPath: path, depth })
      return
    }
    if (dir.status === 'error') {
      rows.push({
        kind: 'error',
        key: `${path}::error`,
        parentPath: path,
        depth,
        message: dir.errorMessage ?? 'This folder is no longer accessible.',
      })
      return
    }

    const entries = dir.entries ?? []
    const visible = entries.filter((entry) => {
      if (!isFiltering) return true
      if (matchesQuery(entry.name, query)) return true
      return entry.isDir && directoryHasMatch(entry.path, tree, query, matchCache)
    })

    if (visible.length === 0) {
      rows.push({
        kind: 'empty',
        key: `${path}::empty`,
        parentPath: path,
        depth,
        message: isFiltering
          ? `No files match '${options.filterQuery.trim()}'`
          : 'No files in this folder',
      })
      return
    }

    for (const entry of visible) {
      const forcedOpen =
        isFiltering && entry.isDir && directoryHasMatch(entry.path, tree, query, matchCache)
      const expanded = Boolean(entry.isDir && (expandedPaths.has(entry.path) || forcedOpen))
      const entryDirState = entry.isDir ? tree.get(entry.path) : undefined

      rows.push({
        kind: 'entry',
        key: entry.path,
        path: entry.path,
        parentPath: path,
        name: entry.name,
        isDir: entry.isDir,
        depth,
        gitStatus: entry.gitStatus,
        hasChangedDescendant: entry.hasChangedDescendant ?? false,
        expanded,
        paused: entryDirState?.paused ?? false,
      })

      if (entry.isDir && expanded) {
        pushDirBody(entry.path, depth + 1)
      }
    }
  }

  pushDirBody(rootPath, 0)
  return rows
}

/** True for rows a keyboard/roving-tabindex cursor may land on (design.md
 * AC-B10 — loading/error/empty placeholder rows are announced but not
 * separately focusable stops). */
export function isFocusableRow(row: FlatRow): row is Extract<FlatRow, { kind: 'entry' }> {
  return row.kind === 'entry'
}
