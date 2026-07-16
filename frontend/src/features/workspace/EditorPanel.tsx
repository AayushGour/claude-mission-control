/**
 * Monaco editor panel (design.md §5.2b, task-board.md T34) — slots into
 * `Workspace.tsx`'s `workspace-editor-slot` placeholder (T32). Owns: the
 * tab strip (`EditorTabStrip.tsx`), the ONE shared Monaco editor instance
 * (model swapped per active tab, never a second instance per tab —
 * design.md's "shared editor instance + model-per-tab" pattern), the
 * immediate-write-to-disk pipeline (`useEditorTabs.ts`), and empty/
 * loading/error/unsupported states. Never talks to `monaco-editor`
 * directly — only to `EditorAdapter` (`editorAdapter.ts`), per the D22
 * fallback note (task-board.md T34 point 9).
 *
 * Exposes an imperative `openFile` handle so `Workspace.tsx` can wire
 * `FileExplorer`'s `onOpenFile` (design.md §5.2a/§5.2b: "Opening files:
 * only from the Explorer") without either component needing to know the
 * other's internal state shape.
 */
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { AlertTriangle, FileWarning } from 'lucide-react'
import { useEditorTabs } from './useEditorTabs'
import { EditorTabStrip } from './EditorTabStrip'
import { monacoEditorAdapter, type EditorAdapter, type EditorInstanceHandle } from './editorAdapter'

export interface EditorPanelHandle {
  /** Opens (or activates, if already open) a file in the editor. Safe to
   * call before Monaco itself has finished loading — the request is
   * queued the same way any other `openFile` call is (`useEditorTabs.ts`
   * tracks load state per tab independently of the shared instance's
   * mount state). */
  openFile: (path: string) => void
}

export interface EditorPanelProps {
  sessionId: string
  /** Test-only injection seam (defaults to the real Monaco adapter) — the
   * same "boundary interface, injectable for tests" convention
   * `useEditorTabs.ts` documents. Production callers never pass this. */
  adapter?: EditorAdapter
  ref?: React.Ref<EditorPanelHandle>
}

export function EditorPanel({ sessionId, adapter = monacoEditorAdapter, ref }: EditorPanelProps) {
  const {
    tabs,
    activePath,
    openFile,
    activateTab,
    closeTab,
    notifyContentChanged,
    flushPendingWrite,
  } = useEditorTabs(sessionId, adapter)

  useImperativeHandle(ref, () => ({ openFile }), [openFile])

  const containerRef = useRef<HTMLDivElement | null>(null)
  const instanceRef = useRef<EditorInstanceHandle | null>(null)
  const [instanceReady, setInstanceReady] = useState(false)

  // Mounts the ONE shared editor instance once, on this panel's own
  // mount (which only ever happens when `Workspace` mounts, i.e. on a
  // real workspace-expand — the D22 lazy-load-on-expand AC). Dynamic
  // `import('monaco-editor')` happens inside `adapter.mount()` — see
  // `editorAdapter.ts`'s own doc comment for the full chunk-splitting
  // reasoning.
  useEffect(() => {
    let cancelled = false
    adapter.mount(containerRef.current as HTMLElement).then((instance) => {
      if (cancelled) {
        adapter.dispose(instance)
        return
      }
      instanceRef.current = instance
      setInstanceReady(true)
    })
    return () => {
      cancelled = true
      if (instanceRef.current) {
        adapter.dispose(instanceRef.current)
        instanceRef.current = null
      }
    }
    // `EditorPanel` is always mounted with `key={session.id}` by its
    // caller (mirrors `FileExplorer`'s D31 point 3 convention) — a
    // session switch is always a genuine unmount+remount, so this effect
    // never needs a `sessionId` dependency to react to it changing in
    // place.
  }, [adapter])

  // Keeps the shared instance's displayed model in sync with the active
  // tab (design.md §5.2b's "shared editor instance + model-per-tab" —
  // this IS the swap). Also (re-)subscribes content-change notifications
  // for the active tab's model, and blur-driven flush (D25 point 1).
  useEffect(() => {
    if (!instanceReady || !instanceRef.current) return
    const instance = instanceRef.current
    const activeTab = tabs.find((tab) => tab.path === activePath)
    const model = activeTab?.model ?? null

    adapter.setModel(instance, model)
    if (model) adapter.focus(instance)

    if (!model || !activeTab) return

    const unsubscribeChange = adapter.onDidChangeContent(model, () => {
      notifyContentChanged(activeTab.path)
    })
    const unsubscribeBlur = adapter.onDidBlurEditorText(instance, () => {
      // D25 point 1: "flush on blur" — `flushPendingWrite` is idempotent
      // (a no-op if nothing's pending for this path), so it's safe to
      // call on every blur regardless of whether an edit is actually
      // in flight.
      flushPendingWrite(activeTab.path)
    })
    return () => {
      unsubscribeChange()
      unsubscribeBlur()
    }
  }, [instanceReady, activePath, tabs, adapter, notifyContentChanged, flushPendingWrite])

  const activeTab = tabs.find((tab) => tab.path === activePath)

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-dark-surface"
      data-testid="workspace-editor-slot"
    >
      <EditorTabStrip
        tabs={tabs}
        activePath={activePath}
        onActivate={activateTab}
        onClose={closeTab}
      />

      <div className="relative min-h-0 flex-1" role="tabpanel" aria-label={activeTab?.name}>
        {tabs.length === 0 && (
          <div
            className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-sm text-on-dark-soft"
            data-testid="editor-empty-state"
          >
            <p>No files open</p>
            <p className="text-xs">Open a file from the Explorer to start editing.</p>
          </div>
        )}

        {activeTab?.loadState === 'loading' && (
          <div
            className="flex h-full items-center justify-center text-sm text-on-dark-soft"
            data-testid="editor-loading-state"
          >
            Loading {activeTab.name}…
          </div>
        )}

        {activeTab?.loadState === 'error' && (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-on-dark"
            data-testid="editor-error-state"
          >
            <AlertTriangle className="h-5 w-5 text-danger-500" aria-hidden="true" />
            <p>{activeTab.errorMessage ?? 'Could not read this file.'}</p>
          </div>
        )}

        {activeTab?.loadState === 'unsupported' && (
          <div
            className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-on-dark-soft"
            data-testid="editor-unsupported-state"
          >
            <FileWarning className="h-5 w-5" aria-hidden="true" />
            <p>Preview not available for this file type.</p>
          </div>
        )}

        {/* The ONE shared Monaco container — always mounted (so
            `adapter.mount()` has a real element to attach to as soon as
            it resolves) but visually hidden unless the active tab is
            actually ready to display it, per the loading/error/
            unsupported/empty states above. */}
        <div
          ref={containerRef}
          className={`absolute inset-0 ${activeTab?.loadState === 'ready' ? '' : 'invisible'}`}
          data-testid="monaco-container"
        />
      </div>
    </div>
  )
}
