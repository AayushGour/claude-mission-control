/**
 * Thin adapter/interface boundary around "the editor" (design.md §5.2b,
 * task-board.md T34 point 9 / D22's fallback note). `EditorPanel.tsx` and
 * `useEditorTabs.ts` talk ONLY to the `EditorAdapter` interface below —
 * neither imports `monaco-editor` or references its types at the value
 * level — so a later swap to the D22 CodeMirror 6 fallback (only if T36's
 * real-Linux-hardware check triggers it) means writing a new module that
 * implements this same interface, not rewriting the panel/tab logic.
 * Deliberately NOT a bigger abstraction (no plugin registry, no DI
 * container) — one interface, one production implementation — per the
 * task's own "reasonable middle ground, don't over-engineer" instruction.
 *
 * Lazy-load (D22 AC, reviewer-enforced): Monaco's own JS is fetched via a
 * dynamic `import('monaco-editor')`, cached in a module-level promise so
 * repeated `mount()`/`createModel()` calls after the first don't re-import.
 * `EditorPanel` only mounts once `Workspace` does (i.e. only on a real
 * workspace-expand), and nothing else reachable from the app's initial
 * chunk graph (`main.tsx` -> `App.tsx` -> `Dashboard.tsx`) imports
 * `monaco-editor` at the top level — so its ~972KB-gzip `editor.main`
 * payload is fetched only then, never bundled into the entry chunk.
 * Verified for real against `pnpm build`'s actual chunk output, not just
 * assumed from the dynamic-import syntax (see task-board.md T34's log).
 *
 * No manual `self.MonacoEnvironment`/`getWorkerUrl` wiring here, per D22's
 * verdict: "Vite 7 statically analyses monaco's own `new Worker(new
 * URL(...))` ESM calls and auto-emits the 4 worker chunks ... with ZERO
 * manual config." Building to that verdict, not re-litigating it here —
 * whether the worker genuinely instantiates under `wails://` on real
 * WebKitGTK/Linux hardware (vs. falling back to Monaco's own main-thread
 * mode) is an explicit T36 real-hardware gap D22 already carries, not
 * something this task can verify in this sandboxed environment.
 */
import type * as Monaco from 'monaco-editor'
import { EDITOR_THEME_NAME } from './editorConstants'

/** Opaque handles — callers never introspect these, only pass them back
 * into the adapter's own methods. Keeps every real `monaco-editor` type
 * out of every file except this one. */
export type EditorModelHandle = object
export type EditorInstanceHandle = object

export interface EditorAdapter {
  /** Mounts a new editor instance into `container`. Resolves once
   * Monaco's module has loaded and the instance is created — callers
   * await this before creating/attaching any model. */
  mount(container: HTMLElement): Promise<EditorInstanceHandle>
  /** Creates a model for one open file. One model per tab (design.md
   * §5.2b: "each open file keeps its own Monaco model — switching tabs
   * preserves scroll position, cursor position, and undo history"). */
  createModel(path: string, content: string, languageId: string): Promise<EditorModelHandle>
  /** Disposes a model — called when its tab closes, never before. */
  disposeModel(model: EditorModelHandle): void
  /** Swaps which model the ONE shared editor instance is currently
   * displaying (design.md §5.2b's "shared editor instance + model-per-tab"
   * pattern — never a second `mount()` per tab). `null` clears the editor
   * (zero tabs open). */
  setModel(instance: EditorInstanceHandle, model: EditorModelHandle | null): void
  /** Current text content of a model. */
  getValue(model: EditorModelHandle): string
  /** Subscribes to content edits on a model (keystrokes, paste, etc.) —
   * returns an unsubscribe function. */
  onDidChangeContent(model: EditorModelHandle, callback: () => void): () => void
  /** Subscribes to the editor INSTANCE losing focus (design.md/D25 point
   * 1: "flush on blur") — returns an unsubscribe function. */
  onDidBlurEditorText(instance: EditorInstanceHandle, callback: () => void): () => void
  /** Focuses the editor instance (e.g. after opening/activating a tab). */
  focus(instance: EditorInstanceHandle): void
  /** Triggers Monaco's built-in Find widget (design.md §5.2b: "reuse
   * Monaco's own built-in widget, don't rebuild one" — `Cmd/Ctrl+F` also
   * reaches this natively once the editor has focus; exposed here too so
   * a toolbar affordance can trigger it without requiring focus first). */
  triggerFind(instance: EditorInstanceHandle): void
  /** Disposes the editor instance itself (workspace/panel unmount). */
  dispose(instance: EditorInstanceHandle): void
}

let monacoModulePromise: Promise<typeof Monaco> | null = null
function loadMonaco(): Promise<typeof Monaco> {
  monacoModulePromise ??= import('monaco-editor')
  return monacoModulePromise
}

let themeRegistered = false
function ensureTheme(monaco: typeof Monaco): void {
  if (themeRegistered) return
  // design.md §5.2b: source the theme's colors from design.md §1.1's own
  // dark-surface tokens (color.surface.dark / color.on-dark /
  // color.on-dark.soft) rather than Monaco's default `vs-dark` palette,
  // so the editor doesn't introduce a third dark-surface hex alongside
  // the terminal's (`lib/terminal` already renders on the same
  // `bg-dark-surface` Tailwind token, tailwind.config.js).
  monaco.editor.defineTheme(EDITOR_THEME_NAME, {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#181715',
      'editor.foreground': '#FAF9F5',
      'editorLineNumber.foreground': '#A09D96',
      'editorLineNumber.activeForeground': '#FAF9F5',
      'editorCursor.foreground': '#FAF9F5',
      'editor.selectionBackground': '#33302B',
    },
  })
  themeRegistered = true
}

export const monacoEditorAdapter: EditorAdapter = {
  async mount(container) {
    const monaco = await loadMonaco()
    ensureTheme(monaco)
    const editor = monaco.editor.create(container, {
      theme: EDITOR_THEME_NAME,
      automaticLayout: true,
      lineNumbers: 'on',
      minimap: { enabled: false },
      // design.md §1.4 font.mono — the same monospace stack the embedded
      // terminal uses, so code/terminal text reads consistently.
      fontFamily: '"SF Mono", "Cascadia Code", "JetBrains Mono", ui-monospace, monospace',
      fontSize: 13,
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
    })
    return editor as unknown as EditorInstanceHandle
  },

  async createModel(path, content, languageId) {
    const monaco = await loadMonaco()
    // `monaco.Uri.file` gives every model a stable, path-derived identity
    // — required by Monaco (two `createModel` calls for the same URI
    // throw) and it's what makes "one model per open file path" hold.
    const model = monaco.editor.createModel(content, languageId, monaco.Uri.file(path))
    return model as unknown as EditorModelHandle
  },

  disposeModel(model) {
    ;(model as Monaco.editor.ITextModel).dispose()
  },

  setModel(instance, model) {
    ;(instance as Monaco.editor.IStandaloneCodeEditor).setModel(
      (model as Monaco.editor.ITextModel | null) ?? null,
    )
  },

  getValue(model) {
    return (model as Monaco.editor.ITextModel).getValue()
  },

  onDidChangeContent(model, callback) {
    const disposable = (model as Monaco.editor.ITextModel).onDidChangeContent(callback)
    return () => disposable.dispose()
  },

  onDidBlurEditorText(instance, callback) {
    const disposable = (instance as Monaco.editor.IStandaloneCodeEditor).onDidBlurEditorText(
      callback,
    )
    return () => disposable.dispose()
  },

  focus(instance) {
    ;(instance as Monaco.editor.IStandaloneCodeEditor).focus()
  },

  triggerFind(instance) {
    ;(instance as Monaco.editor.IStandaloneCodeEditor).getAction('actions.find')?.run()
  },

  dispose(instance) {
    ;(instance as Monaco.editor.IStandaloneCodeEditor).dispose()
  },
}
