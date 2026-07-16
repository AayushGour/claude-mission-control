/**
 * Stateful data layer for the Explorer panel (design.md §5.2a,
 * task-board.md T33): lazy per-directory fetch+watch, live refresh via
 * `fsys:changed:<sessionID>` events (respecting the watch-cap "paused"
 * state, D23), search-query debounce, and flattening to virtualizer rows
 * via the pure `fileTree.ts` helpers. `FileExplorer.tsx` owns rendering
 * and keyboard nav; this hook owns IPC + tree state only.
 *
 * Lazy-expand contract (D23, task-board.md T33 point 2): `listFiles`/
 * `watchFiles` are called for a directory ONLY when it is actually
 * expanded — the root directory is the one deliberate exception (it's
 * always shown unexpanded-looking per design.md §5.1's wireframe, so it's
 * fetched+watched once on mount, same as any single-root file explorer
 * needs an initial listing to render anything at all; nested folders stay
 * fully lazy, never eager-walked). `unwatchFiles` is called when a
 * directory collapses, and for every still-watched directory when this
 * hook unmounts (workspace closes / session switches). The caller
 * (`FileExplorer`) MUST be mounted with `key={sessionId}` by its parent so
 * a session switch is a genuine unmount+remount, not an in-place prop
 * update — this hook's one mount-lifetime effect relies on that (avoids
 * needing to reset all tree/watch state mid-life, which is exactly the
 * "genuinely tied to this effect's own async lifecycle" class of
 * synchronous-setState-in-effect `useWorkspaceSplit.ts` already documents
 * a precedent for — here we sidestep needing that at all).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  eventRegistry,
  listFiles,
  unwatchFiles,
  watchFiles,
  type FsysChangeDTO,
} from '../../lib/ipc'
import { EXPLORER_SEARCH_DEBOUNCE_MS } from './fileTreeConstants'
import { buildVisibleRows, createIdleDirState, type DirState, type FlatRow } from './fileTree'

function errorMessageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'This folder is no longer accessible.'
}

export interface UseFileTreeResult {
  rows: FlatRow[]
  query: string
  setQuery: (value: string) => void
  isFiltering: boolean
  toggleExpand: (path: string) => void
  expand: (path: string) => void
  collapse: (path: string) => void
  rootState: DirState
}

export function useFileTree(sessionId: string, rootPath: string): UseFileTreeResult {
  const [tree, setTree] = useState<Map<string, DirState>>(() => {
    // Root starts 'loading' from the very first render — the mount effect
    // below kicks off the real fetch, but seeding this synchronously in
    // the initializer (rather than via a setState call inside the effect)
    // means the effect never needs a synchronous "mark loading" step,
    // sidestepping react-hooks/set-state-in-effect entirely for the
    // initial load (see useCallback-wrapped fetch/watch helpers below —
    // both only ever setState from inside a .then/.catch, which is
    // genuinely async, not synchronous-during-the-effect).
    const initial = new Map<string, DirState>()
    initial.set(rootPath, { status: 'loading', watching: false, paused: false })
    return initial
  })
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set())
  const [rawQuery, setRawQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  // Tracks which directories currently hold a live watch, independent of
  // React state — read by the unmount-cleanup effect so it always sees
  // the true current set without needing tree/expandedPaths in its deps
  // (which would otherwise force re-registering the cleanup on every
  // toggle). Mutated only inside effects/callbacks, never during render
  // (react-hooks/refs).
  const watchedPathsRef = useRef<Set<string>>(new Set())

  const setDirState = useCallback((path: string, updater: (prev: DirState) => DirState) => {
    setTree((prev) => {
      const next = new Map(prev)
      next.set(path, updater(prev.get(path) ?? createIdleDirState()))
      return next
    })
  }, [])

  /** Fetches `path`'s listing (fresh, ignoring any cache) and stores the
   * result. Never called synchronously-and-only during an effect's own
   * execution — the actual `setDirState` calls only ever happen inside
   * the promise's `.then`/`.catch`. */
  const fetchDirectory = useCallback(
    (path: string) => {
      listFiles(path)
        .then((entries) => {
          setDirState(path, (prev) => ({
            ...prev,
            status: 'loaded',
            entries,
            errorMessage: undefined,
          }))
        })
        .catch((err: unknown) => {
          // coding-standards.md: async callbacks must not throw; degrade
          // to the row-level error state (design.md §5.2a "folder became
          // inaccessible") instead of leaving the row stuck loading.
          console.error('FileExplorer: failed to list', path, err)
          setDirState(path, (prev) => ({
            ...prev,
            status: 'error',
            errorMessage: errorMessageOf(err),
          }))
        })
    },
    [setDirState],
  )

  const watchDirectory = useCallback(
    (path: string) => {
      watchFiles(path)
        .then((state) => {
          watchedPathsRef.current.add(path)
          setDirState(path, (prev) => ({ ...prev, watching: state.watching, paused: false }))
        })
        .catch((err: unknown) => {
          // Best-effort, same convention internal/fsys's own git-decoration
          // merge follows: a failed watch degrades to "no live updates for
          // this directory" rather than failing the listing itself.
          console.error('FileExplorer: failed to watch', path, err)
        })
    },
    [setDirState],
  )

  const unwatchDirectory = useCallback(
    (path: string) => {
      if (!watchedPathsRef.current.has(path)) return
      watchedPathsRef.current.delete(path)
      unwatchFiles(path).catch((err: unknown) => {
        console.error('FileExplorer: failed to unwatch', path, err)
      })
      setDirState(path, (prev) => ({ ...prev, watching: false }))
    },
    [setDirState],
  )

  // Mount-lifetime effect: initial root fetch+watch, the live-refresh
  // subscription (task-board.md T33 point 5), and the "unwatch everything
  // this instance ever watched" cleanup (point 2/5) on unmount. Every
  // dependency here (`fetchDirectory`/`watchDirectory`/`setDirState`) is a
  // `useCallback` with a stable identity across this component's whole
  // life, and `sessionId`/`rootPath` are stable for one mounted instance
  // by construction (see the doc comment above) — so this genuinely only
  // runs once per mount despite listing real dependencies.
  useEffect(() => {
    fetchDirectory(rootPath)
    watchDirectory(rootPath)

    const unsubscribe = eventRegistry.subscribeFsysChanged(sessionId, (change: FsysChangeDTO) => {
      const isTracked = change.folder === rootPath || watchedPathsRef.current.has(change.folder)
      if (!isTracked) {
        // Stale event for a directory we've since collapsed/unwatched (or
        // never watched) — ignore rather than resurrecting state for
        // something no longer shown (event-handler callbacks must not
        // throw or misbehave, coding-standards.md).
        return
      }
      if (change.paused) {
        watchedPathsRef.current.delete(change.folder)
        setDirState(change.folder, (prev) => ({ ...prev, watching: false, paused: true }))
        return
      }
      fetchDirectory(change.folder)
    })

    // Captured once, at effect-setup time, into a local — but this is
    // still the LIVE set at cleanup time: `watchedPathsRef.current` is
    // never reassigned to a new Set anywhere in this hook (only mutated
    // in place via .add/.delete), so the reference captured here is
    // identical to whatever `watchedPathsRef.current` would read at
    // cleanup time. This satisfies react-hooks/exhaustive-deps's "ref
    // may have changed by the time cleanup runs" check without changing
    // behavior.
    const watchedPaths = watchedPathsRef.current
    return () => {
      unsubscribe()
      for (const path of watchedPaths) {
        unwatchFiles(path).catch((err: unknown) => {
          console.error('FileExplorer: failed to unwatch on unmount', path, err)
        })
      }
      watchedPaths.clear()
    }
  }, [rootPath, sessionId, fetchDirectory, watchDirectory, setDirState])

  // Debounce the search query (design.md §5.2a: "~150ms debounce").
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(rawQuery), EXPLORER_SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [rawQuery])

  const expand = useCallback(
    (path: string) => {
      setExpandedPaths((prev) => {
        if (prev.has(path)) return prev
        const next = new Set(prev)
        next.add(path)
        return next
      })
      // Always re-fetch on expand (task-board.md T33 point 2: calls happen
      // "when the user actually expands it") — a directory collapses its
      // watch (below), so its cached listing could be stale by the time
      // it's re-expanded; re-fetching is the simple, obviously-correct
      // choice over trying to track staleness separately. Synchronous
      // setState here is safe (this runs from a click/keydown handler, not
      // inside a useEffect body).
      setDirState(path, (prev) => ({ ...prev, status: 'loading' }))
      fetchDirectory(path)
      if (!watchedPathsRef.current.has(path)) {
        watchDirectory(path)
      }
    },
    [setDirState, fetchDirectory, watchDirectory],
  )

  const collapse = useCallback(
    (path: string) => {
      setExpandedPaths((prev) => {
        if (!prev.has(path)) return prev
        const next = new Set(prev)
        next.delete(path)
        return next
      })
      // The root is always shown (design.md §5.1 — its children render
      // un-collapsible at depth 0) so it's never in expandedPaths/never
      // collapsed via this path; guard anyway for defense in depth.
      if (path !== rootPath) {
        unwatchDirectory(path)
      }
    },
    [rootPath, unwatchDirectory],
  )

  const toggleExpand = useCallback(
    (path: string) => {
      if (expandedPaths.has(path)) {
        collapse(path)
      } else {
        expand(path)
      }
    },
    [expandedPaths, collapse, expand],
  )

  const rows = useMemo(
    () => buildVisibleRows({ rootPath, tree, expandedPaths, filterQuery: debouncedQuery }),
    [rootPath, tree, expandedPaths, debouncedQuery],
  )

  return {
    rows,
    query: rawQuery,
    setQuery: setRawQuery,
    isFiltering: debouncedQuery.trim() !== '',
    toggleExpand,
    expand,
    collapse,
    rootState: tree.get(rootPath) ?? createIdleDirState(),
  }
}
