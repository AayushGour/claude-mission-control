/**
 * Expanded Workspace shell (design.md §5, story 5; task-board.md T32).
 *
 * Owns: the card->workspace view-swap transition, the header, the
 * resizable split-pane layout (Explorer | Editor, Terminal below), and the
 * metadata/git/context bar. The Explorer's tree (T33, `FileExplorer`) and
 * the Monaco editor (T34, `EditorPanel`) are built and wired in below —
 * this file owns only the surrounding split/resize/layout plumbing.
 *
 * CRITICAL correctness requirement (§9.2 business rule, design.md §5.2c):
 * the terminal panel below reuses the EXACT SAME live xterm.js/PTY
 * instance as the session's card — via `TerminalView` (`lib/terminal`,
 * T32), which reparents the shared instance rather than creating a second
 * one. Nothing here ever calls `new Terminal(...)`/subscribes to
 * `pty:data` directly.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionDTO } from '../../lib/ipc'
import { TerminalView } from '../../lib/terminal'
import { WorkspaceHeader } from './WorkspaceHeader'
import { MetadataBar } from './MetadataBar'
import { Splitter } from './Splitter'
import { FileExplorer } from './FileExplorer'
import { EditorPanel, type EditorPanelHandle } from './EditorPanel'
import { clampExplorerWidth, clampTerminalHeight, useWorkspaceSplit } from './useWorkspaceSplit'
import {
  MIN_EDITOR_HEIGHT_PX,
  MIN_EDITOR_WIDTH_PX,
  MIN_EXPLORER_WIDTH_PX,
  MIN_TERMINAL_HEIGHT_PX,
  WORKSPACE_TRANSITION_MS,
} from './constants'

export interface WorkspaceProps {
  session: SessionDTO
  /**
   * Called once the reverse (workspace->dashboard) transition has finished
   * — the caller (design.md §5.0: whatever renders the dashboard's main
   * content region) should unmount `Workspace` and restore the dashboard's
   * prior scroll position at that point, not before (Nielsen #6, "the
   * user doesn't lose their place").
   */
  onBack: () => void
}

/**
 * Renders the full-content-region Expanded Workspace for one session
 * (design.md §5.0: replaces Profiles bar + Sidebar + Session grid; the
 * app-level Status bar persists unchanged — that's the caller's chrome,
 * outside this component, D25 point 7). Only one Workspace is ever
 * mounted at a time by construction (single `session` prop, no internal
 * list) — a caller switching `session` to a different one in place
 * replaces the view without stacking, matching design.md §5.0.
 */
export function Workspace({ session, onBack }: WorkspaceProps) {
  const { split, commitSplit } = useWorkspaceSplit(session.id)

  // T34 integration point: FileExplorer's `onOpenFile` (design.md §5.2a/
  // §5.2b — "Opening files: only from the Explorer") calls this ref's
  // `openFile`, which activates/creates the right tab in the Monaco
  // panel. An imperative handle (rather than lifting open-file state up
  // into `Workspace`) keeps the Explorer and Editor from needing to know
  // anything about each other's internal shape.
  const editorPanelRef = useRef<EditorPanelHandle | null>(null)
  const handleOpenFile = useCallback((path: string) => {
    editorPanelRef.current?.openFile(path)
  }, [])

  // `liveSplit` is the VISUAL size shown while dragging/keying a splitter —
  // it re-syncs from `split` (the persisted value) whenever that changes
  // (session switch, or the initial async load resolving), but a
  // Splitter's `onLiveChange` only ever updates this local state, never
  // `commitSplit` — persistence happens exclusively in `onCommit`
  // (design.md §5.2e: "commit ... only on drag-end, never on every
  // pointer-move frame", the same rule D24 already applies to the
  // layout-engine's own drag handling). Re-synced via the React-docs
  // "adjust state during render" pattern (a conditional setState call
  // during render, comparing against the last-seen `split`) rather than a
  // `useEffect` + setState, which the React Compiler's `set-state-in-effect`
  // rule flags for exactly this "reset local state when a prop changes"
  // case — `features/layout-engine/LayoutGrid.tsx` documents the same
  // rule/reasoning for its own draft-state handling.
  const [liveSplit, setLiveSplit] = useState(split)
  const [prevSplit, setPrevSplit] = useState(split)
  if (split !== prevSplit) {
    setPrevSplit(split)
    setLiveSplit(split)
  }

  // Card->workspace grow transition (design.md §5.2e: motion.slow, 260ms
  // ease-in-out). `isEntered` flips true one frame after mount so the
  // initial scale-95/opacity-0 state actually paints before transitioning
  // (a same-frame class change wouldn't animate). Back navigation reverses
  // this locally (`isExiting`) and only calls the real `onBack` once the
  // reverse transition has actually finished, so the caller never unmounts
  // mid-animation.
  const [isEntered, setIsEntered] = useState(false)
  const [isExiting, setIsExiting] = useState(false)
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsEntered(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  // Cancel a pending exit timer if the whole Workspace unmounts for some
  // other reason before it fires (e.g. the caller force-swaps sessions) —
  // never call `onBack` against a component that's already gone.
  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== undefined) clearTimeout(exitTimerRef.current)
    }
  }, [])

  const handleBack = useCallback(() => {
    if (isExiting) return
    setIsExiting(true)
    setIsEntered(false)
    exitTimerRef.current = setTimeout(onBack, WORKSPACE_TRANSITION_MS)
  }, [isExiting, onBack])

  // AC-B3-equivalent for the workspace level (design.md §5.2e "Back
  // navigation"): Esc is a secondary path back to the Dashboard, but ONLY
  // when focus is outside the terminal — the terminal keeps Esc for
  // whatever it already does with it (blur-to-escape, Terminal.tsx/
  // terminalHost.ts), so this must never fire while the terminal has
  // focus.
  const terminalPanelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const active = document.activeElement
      if (terminalPanelRef.current && active && terminalPanelRef.current.contains(active)) {
        return
      }
      handleBack()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleBack])

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [contentSize, setContentSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      setContentSize({ width: el.clientWidth, height: el.clientHeight })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Until the container has actually been measured (ResizeObserver hasn't
  // fired yet — true for the first render, and always true under jsdom/
  // happy-dom in tests, which don't lay out real pixels), clamp only
  // against the hard-coded minimums, not an unknown/zero "total" size —
  // otherwise a `contentSize` of 0 would (via clampExplorerWidth's
  // `totalWidth - MIN_EDITOR_WIDTH_PX` math) wrongly cap the max at the
  // CURRENT value, making the splitter undraggable until a real resize
  // event happens to fire.
  const hasMeasuredWidth = contentSize.width > 0
  const hasMeasuredHeight = contentSize.height > 0

  const explorerWidth = hasMeasuredWidth
    ? clampExplorerWidth(liveSplit.explorerWidth, contentSize.width)
    : Math.max(liveSplit.explorerWidth, MIN_EXPLORER_WIDTH_PX)
  const explorerMaxWidth = hasMeasuredWidth
    ? Math.max(MIN_EXPLORER_WIDTH_PX, contentSize.width - MIN_EDITOR_WIDTH_PX)
    : Number.MAX_SAFE_INTEGER

  const terminalHeight = hasMeasuredHeight
    ? clampTerminalHeight(liveSplit.terminalHeight, contentSize.height, MIN_EDITOR_HEIGHT_PX)
    : Math.max(liveSplit.terminalHeight, MIN_TERMINAL_HEIGHT_PX)
  const terminalMaxHeight = hasMeasuredHeight
    ? Math.max(MIN_TERMINAL_HEIGHT_PX, contentSize.height - MIN_EDITOR_HEIGHT_PX)
    : Number.MAX_SAFE_INTEGER

  return (
    <div
      ref={containerRef}
      className={`flex h-full min-h-0 flex-col overflow-hidden bg-canvas transition-all duration-motion-slow ease-motion-slow ${
        isEntered ? 'scale-100 opacity-100' : 'scale-[0.98] opacity-0'
      }`}
      data-testid="workspace"
      data-session-id={session.id}
    >
      <WorkspaceHeader session={session} onBack={handleBack} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/*
          T33: File Explorer panel (design.md §5.2a) — virtualized tree,
          lazy expand/watch, git decorations, inline search, a11y tree
          keyboard nav, empty/loading/error states. `key={session.id}` so
          a session switch is a genuine unmount+remount (FileExplorer's own
          doc comment / useFileTree.ts rely on this — a session switch
          fully tears down that session's watches rather than needing to
          reset tree state in place). The width/resize/layout plumbing
          around it (below) is T32's and stays as-is.
        */}
        <div
          style={{ width: explorerWidth }}
          className="flex shrink-0 flex-col overflow-hidden border-r border-hairline bg-surface-soft"
          data-testid="workspace-explorer-slot"
        >
          <FileExplorer
            key={session.id}
            sessionId={session.id}
            rootPath={session.folderPath}
            onOpenFile={handleOpenFile}
          />
        </div>

        <Splitter
          orientation="vertical"
          value={explorerWidth}
          min={MIN_EXPLORER_WIDTH_PX}
          max={explorerMaxWidth}
          onLiveChange={(next) => setLiveSplit((prev) => ({ ...prev, explorerWidth: next }))}
          onCommit={(next) => commitSplit({ ...liveSplit, explorerWidth: next })}
          label="Resize Explorer panel"
          data-testid="workspace-vertical-splitter"
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/*
            T34: Monaco editor panel (design.md §5.2b) — tab strip + the
            ONE shared Monaco instance (model-per-tab), immediate-write-
            to-disk, "recently changed" indicator. `key={session.id}` so a
            session switch is a genuine unmount+remount (same D31 point 3
            convention `FileExplorer` already follows — `EditorPanel`'s
            own mount effect relies on this rather than reacting to
            `sessionId` changing in place). The height/resize/layout
            plumbing around it (below) is T32's and stays as-is.
          */}
          <EditorPanel key={session.id} ref={editorPanelRef} sessionId={session.id} />

          <Splitter
            orientation="horizontal"
            value={terminalHeight}
            min={MIN_TERMINAL_HEIGHT_PX}
            max={terminalMaxHeight}
            onLiveChange={(next) => setLiveSplit((prev) => ({ ...prev, terminalHeight: next }))}
            onCommit={(next) => commitSplit({ ...liveSplit, terminalHeight: next })}
            label="Resize Terminal panel"
            data-testid="workspace-horizontal-splitter"
          />

          <div
            ref={terminalPanelRef}
            style={{ height: terminalHeight }}
            className="shrink-0 overflow-hidden bg-dark-surface"
            data-testid="workspace-terminal-panel"
          >
            <TerminalView sessionID={session.id} className="h-full w-full p-2" />
          </div>
        </div>
      </div>

      <MetadataBar session={session} />
    </div>
  )
}
