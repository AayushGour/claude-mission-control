/**
 * Open-tabs state + immediate-write-to-disk data layer for the Monaco
 * editor panel (design.md §5.2b, task-board.md T34). Owns: opening files
 * (dedupe an already-open path, create its Monaco model via
 * `EditorAdapter`), tab activation/close, the debounced write-to-disk
 * pipeline (D25 point 1: ~400ms after the last keystroke + flush on
 * blur/tab-switch/close), and the transient "recently changed" (not
 * dirty) indicator per tab.
 *
 * Takes `adapter` as a parameter (defaulting to the real
 * `monacoEditorAdapter`) purely so `EditorPanel.test.tsx`/this hook's own
 * tests can inject a fake — the same "boundary interface, injectable for
 * tests" convention every backend-facing hook/service in this codebase
 * already follows (`internal/pty`'s `ptyStarter`, `internal/discovery`'s
 * `processLister`, etc., mirrored here on the frontend).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { readFile, writeFile } from '../../lib/ipc'
import { languageForPath } from './editorLanguage'
import { monacoEditorAdapter, type EditorAdapter, type EditorModelHandle } from './editorAdapter'
import {
  EDITOR_MAX_FILE_SIZE_CHARS,
  EDITOR_RECENTLY_CHANGED_MS,
  EDITOR_WRITE_DEBOUNCE_MS,
} from './editorConstants'

export type EditorTabLoadState = 'loading' | 'ready' | 'error' | 'unsupported'

export interface EditorTab {
  path: string
  name: string
  language: string
  loadState: EditorTabLoadState
  errorMessage?: string
  model: EditorModelHandle | null
  /** design.md §5.2b: a transient "yes, that reached disk" confirmation,
   * NEVER a dirty/unsaved flag (AC-C5) — true only for the
   * `EDITOR_RECENTLY_CHANGED_MS` window right after a write lands. */
  recentlyChanged: boolean
  /** Higher = more recently opened/activated — drives the tab-overflow
   * LRU partition (`editorTabLayout.ts`). */
  lastActivatedAt: number
}

export interface UseEditorTabsResult {
  tabs: EditorTab[]
  activePath: string | null
  /** Opens `path` (design.md §5.2b: "only from the Explorer"). Re-opening
   * an already-open path just activates its existing tab — never a
   * duplicate. */
  openFile: (path: string) => void
  activateTab: (path: string) => void
  closeTab: (path: string) => void
  /** Wired to the adapter's `onDidChangeContent` for the currently active
   * tab's model — schedules/reschedules the debounced write. */
  notifyContentChanged: (path: string) => void
  /** Cancels `path`'s pending debounce timer (if any) and performs the
   * write immediately — called on blur/tab-switch/close per D25 point 1. */
  flushPendingWrite: (path: string) => void
}

function baseName(path: string): string {
  const idx = path.lastIndexOf('/')
  return idx === -1 ? path : path.slice(idx + 1)
}

/** design.md §5.2b "Unsupported files": a NUL byte (built via
 * `String.fromCharCode(0)` rather than an inline literal/escape -- some
 * tooling in this pipeline mangles an embedded NUL character) is the
 * standard cheap heuristic for "this is binary content, not text" -- no
 * legitimate text file contains one. An oversized file gets the same
 * fallback so Monaco is never handed a payload large enough to visibly
 * stall typing. */
const NUL_CHAR = String.fromCharCode(0)
function looksBinaryOrOversized(content: string): boolean {
  return content.includes(NUL_CHAR) || content.length > EDITOR_MAX_FILE_SIZE_CHARS
}

export function useEditorTabs(
  sessionId: string,
  adapter: EditorAdapter = monacoEditorAdapter,
): UseEditorTabsResult {
  const [tabs, setTabs] = useState<EditorTab[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)

  // Ref mirror so callbacks/timers (closures created at schedule-time)
  // always read the LATEST tabs array rather than a stale one captured
  // when the timer was set — standard "ref mirrors state for use inside
  // async callbacks" idiom, same rationale `Splitter.tsx`'s `liveRef`
  // documents for its own pointer-listener callbacks.
  const tabsRef = useRef<EditorTab[]>(tabs)
  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  const seqRef = useRef(0)
  const nextSeq = useCallback(() => {
    seqRef.current += 1
    return seqRef.current
  }, [])

  const debounceTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const recentlyChangedTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const pendingWrite = useRef(new Set<string>())

  const performWrite = useCallback(
    (path: string, model: EditorModelHandle) => {
      pendingWrite.current.delete(path)
      const content = adapter.getValue(model)
      writeFile(path, content)
        .then(() => {
          setTabs((prev) =>
            prev.map((tab) => (tab.path === path ? { ...tab, recentlyChanged: true } : tab)),
          )
          const existingTimer = recentlyChangedTimers.current.get(path)
          if (existingTimer) clearTimeout(existingTimer)
          const timer = setTimeout(() => {
            recentlyChangedTimers.current.delete(path)
            setTabs((prev) =>
              prev.map((tab) => (tab.path === path ? { ...tab, recentlyChanged: false } : tab)),
            )
          }, EDITOR_RECENTLY_CHANGED_MS)
          recentlyChangedTimers.current.set(path, timer)
        })
        .catch((err: unknown) => {
          // coding-standards.md: event-handler callbacks must not throw —
          // log and continue. A failed write leaves the file's on-disk
          // content stale but never crashes the editor.
          console.error('editor: failed to write file', path, err)
        })
    },
    [adapter],
  )

  const flushPendingWrite = useCallback(
    (path: string) => {
      const timer = debounceTimers.current.get(path)
      if (timer) {
        clearTimeout(timer)
        debounceTimers.current.delete(path)
      }
      if (!pendingWrite.current.has(path)) return
      const tab = tabsRef.current.find((t) => t.path === path)
      if (tab?.model) performWrite(path, tab.model)
      else pendingWrite.current.delete(path)
    },
    [performWrite],
  )

  const notifyContentChanged = useCallback(
    (path: string) => {
      pendingWrite.current.add(path)
      const existing = debounceTimers.current.get(path)
      if (existing) clearTimeout(existing)
      const timer = setTimeout(() => {
        debounceTimers.current.delete(path)
        const tab = tabsRef.current.find((t) => t.path === path)
        if (tab?.model) performWrite(path, tab.model)
        else pendingWrite.current.delete(path)
      }, EDITOR_WRITE_DEBOUNCE_MS)
      debounceTimers.current.set(path, timer)
    },
    [performWrite],
  )

  const openFile = useCallback(
    (path: string) => {
      const alreadyOpen = tabsRef.current.some((t) => t.path === path)
      const seq = nextSeq()

      setTabs((prev) => {
        if (alreadyOpen) {
          return prev.map((tab) => (tab.path === path ? { ...tab, lastActivatedAt: seq } : tab))
        }
        return [
          ...prev,
          {
            path,
            name: baseName(path),
            language: languageForPath(path),
            loadState: 'loading',
            model: null,
            recentlyChanged: false,
            lastActivatedAt: seq,
          },
        ]
      })
      setActivePath(path)

      if (alreadyOpen) return

      readFile(path)
        .then(async (content) => {
          if (looksBinaryOrOversized(content)) {
            setTabs((prev) =>
              prev.map((tab) => (tab.path === path ? { ...tab, loadState: 'unsupported' } : tab)),
            )
            return
          }
          const language = languageForPath(path)
          const model = await adapter.createModel(path, content, language)
          setTabs((prev) =>
            prev.map((tab) => (tab.path === path ? { ...tab, loadState: 'ready', model } : tab)),
          )
        })
        .catch((err: unknown) => {
          console.error('editor: failed to read file', path, err)
          setTabs((prev) =>
            prev.map((tab) =>
              tab.path === path
                ? { ...tab, loadState: 'error', errorMessage: 'Could not read this file.' }
                : tab,
            ),
          )
        })
    },
    [adapter, nextSeq],
  )

  const activateTab = useCallback(
    (path: string) => {
      if (activePath && activePath !== path) flushPendingWrite(activePath)
      setActivePath(path)
      const seq = nextSeq()
      setTabs((prev) =>
        prev.map((tab) => (tab.path === path ? { ...tab, lastActivatedAt: seq } : tab)),
      )
    },
    [activePath, flushPendingWrite, nextSeq],
  )

  const closeTab = useCallback(
    (path: string) => {
      flushPendingWrite(path)

      const tab = tabsRef.current.find((t) => t.path === path)
      if (tab?.model) adapter.disposeModel(tab.model)

      const rcTimer = recentlyChangedTimers.current.get(path)
      if (rcTimer) {
        clearTimeout(rcTimer)
        recentlyChangedTimers.current.delete(path)
      }

      const idx = tabsRef.current.findIndex((t) => t.path === path)
      const next = tabsRef.current.filter((t) => t.path !== path)
      setTabs(next)
      setActivePath((current) => {
        if (current !== path) return current
        if (next.length === 0) return null
        const neighborIdx = Math.min(idx, next.length - 1)
        return next[neighborIdx].path
      })
    },
    [adapter, flushPendingWrite],
  )

  // Session teardown (component unmount, or `sessionId` genuinely changes
  // — `Workspace.tsx` mounts `EditorPanel` with `key={session.id}`, same
  // convention `FileExplorer`/`useFileTree` already use, D31 point 3):
  // flush every still-pending write and dispose every model this hook
  // ever created — never leak a Monaco model, and never lose an edit that
  // was mid-debounce when the workspace closed.
  useEffect(() => {
    // Snapshot the ref-backed Maps at effect-setup time — the cleanup
    // below runs on unmount/re-run, by which point `debounceTimers.
    // current`/`recentlyChangedTimers.current` could in principle already
    // point somewhere else; capturing the same Map instances here (not
    // re-reading `.current` inside the cleanup) is what `react-hooks/
    // exhaustive-deps` flags as unsafe otherwise.
    const debounceTimersSnapshot = debounceTimers.current
    const recentlyChangedTimersSnapshot = recentlyChangedTimers.current
    return () => {
      debounceTimersSnapshot.forEach((timer, path) => {
        clearTimeout(timer)
        const tab = tabsRef.current.find((t) => t.path === path)
        if (tab?.model) performWrite(path, tab.model)
      })
      debounceTimersSnapshot.clear()
      recentlyChangedTimersSnapshot.forEach((timer) => clearTimeout(timer))
      recentlyChangedTimersSnapshot.clear()
      tabsRef.current.forEach((tab) => {
        if (tab.model) adapter.disposeModel(tab.model)
      })
    }
    // sessionId is intentionally in the dep array even though unused in
    // the body — it's what forces this cleanup to re-run on a genuine
    // session switch, mirroring `useFileTree.ts`'s own mount-lifetime
    // effect shape.
  }, [sessionId, adapter, performWrite])

  return {
    tabs,
    activePath,
    openFile,
    activateTab,
    closeTab,
    notifyContentChanged,
    flushPendingWrite,
  }
}
