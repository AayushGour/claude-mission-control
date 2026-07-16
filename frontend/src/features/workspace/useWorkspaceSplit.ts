/**
 * Loads/persists a session's split-pane ratios (design.md §5.2e, D25 point
 * 5 — "split-pane resize persists PER-SESSION with a global default
 * fallback"). Backed by `App.GetWorkspaceSplit`/`SetWorkspaceSplit`
 * (`internal/app/app.go`, T32) — this hook is the sole frontend caller,
 * see `lib/ipc/workspace.ts` for the wire contract.
 *
 * Commit-on-drag-end only: `commitSplit` is the only thing that persists
 * (a write per pointer-move frame would hammer the DB and storm the same
 * "never a per-frame write" rule the layout-engine's `UpdateViewLayout`
 * already follows, D24).
 */
import { useCallback, useEffect, useState } from 'react'
import { getWorkspaceSplit, setWorkspaceSplit } from '../../lib/ipc'
import {
  DEFAULT_EXPLORER_WIDTH_PX,
  DEFAULT_TERMINAL_HEIGHT_PX,
  MIN_EDITOR_WIDTH_PX,
  MIN_EXPLORER_WIDTH_PX,
  MIN_TERMINAL_HEIGHT_PX,
} from './constants'

export interface WorkspaceSplit {
  explorerWidth: number
  terminalHeight: number
}

export const DEFAULT_WORKSPACE_SPLIT: WorkspaceSplit = {
  explorerWidth: DEFAULT_EXPLORER_WIDTH_PX,
  terminalHeight: DEFAULT_TERMINAL_HEIGHT_PX,
}

/** Parses a persisted split blob; any shape mismatch (corrupt/future/older
 * schema) falls back to `null` rather than throwing — the caller then uses
 * `DEFAULT_WORKSPACE_SPLIT`, matching every other "degrade gracefully,
 * never crash the workspace" convention in this codebase. */
export function parseWorkspaceSplit(json: string): WorkspaceSplit | null {
  if (!json) return null
  try {
    const parsed = JSON.parse(json) as Partial<WorkspaceSplit>
    if (typeof parsed.explorerWidth !== 'number' || typeof parsed.terminalHeight !== 'number') {
      return null
    }
    return { explorerWidth: parsed.explorerWidth, terminalHeight: parsed.terminalHeight }
  } catch {
    return null
  }
}

/** Clamp the Explorer's width so the Editor keeps at least
 * `MIN_EDITOR_WIDTH_PX` (design.md §5.2e's hard-clamp pane minimums). */
export function clampExplorerWidth(px: number, totalWidth: number): number {
  const maxWidth = Math.max(MIN_EXPLORER_WIDTH_PX, totalWidth - MIN_EDITOR_WIDTH_PX)
  return Math.min(Math.max(px, MIN_EXPLORER_WIDTH_PX), maxWidth)
}

/** Clamp the Terminal's height so the Editor row keeps at least
 * `minEditorHeight` above it. */
export function clampTerminalHeight(
  px: number,
  totalHeight: number,
  minEditorHeight: number,
): number {
  const maxHeight = Math.max(MIN_TERMINAL_HEIGHT_PX, totalHeight - minEditorHeight)
  return Math.min(Math.max(px, MIN_TERMINAL_HEIGHT_PX), maxHeight)
}

export interface UseWorkspaceSplitResult {
  split: WorkspaceSplit
  isLoaded: boolean
  commitSplit: (next: WorkspaceSplit) => void
}

export function useWorkspaceSplit(sessionID: string): UseWorkspaceSplitResult {
  const [split, setSplit] = useState<WorkspaceSplit>(DEFAULT_WORKSPACE_SPLIT)
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    // Genuinely tied to this effect's own async lifecycle (not a pure
    // function of `sessionID` alone — it resets the instant a new load
    // starts, ahead of the async result), same class of case
    // `components/Listbox.tsx` already documents an identical
    // disable-comment for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoaded(false)
    getWorkspaceSplit(sessionID)
      .then((json) => {
        if (cancelled) return
        setSplit(parseWorkspaceSplit(json) ?? DEFAULT_WORKSPACE_SPLIT)
        setIsLoaded(true)
      })
      .catch((err: unknown) => {
        // coding-standards.md: event/async-handler callbacks must not
        // throw; degrade to the built-in default rather than block the
        // workspace from opening at all.
        console.error('workspace: failed to load persisted split for', sessionID, err)
        if (cancelled) return
        setSplit(DEFAULT_WORKSPACE_SPLIT)
        setIsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [sessionID])

  const commitSplit = useCallback(
    (next: WorkspaceSplit) => {
      setSplit(next)
      setWorkspaceSplit(sessionID, JSON.stringify(next)).catch((err: unknown) => {
        console.error('workspace: failed to persist split for', sessionID, err)
      })
    },
    [sessionID],
  )

  return { split, isLoaded, commitSplit }
}
