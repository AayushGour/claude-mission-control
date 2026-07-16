/**
 * Monaco editor panel constants (design.md §5.2b, task-board.md T34). No
 * magic strings/numbers inline anywhere else in the editor panel's files
 * (coding-standards.md Non-negotiables). Kept in its own module — same
 * "own constants file per workspace sub-panel" precedent
 * `fileTreeConstants.ts` (T33) already established, rather than fighting
 * over one shared `constants.ts`.
 */

/**
 * Write-to-disk debounce window (project-context.md D25 point 1: "editor
 * immediate-write = DEBOUNCED write (~400ms after last keystroke) + flush
 * on blur/tab-switch/close"). `internal/fsys.WriteFile` (D28 point 6)
 * performs one immediate, synchronous write per call with NO backend-side
 * debounce — this constant is what actually paces how often that call is
 * made, entirely a frontend concern per D25/D28.
 */
export const EDITOR_WRITE_DEBOUNCE_MS = 400

/**
 * How long the tab-strip "recently changed" dot (design.md §5.2b — NOT a
 * dirty/unsaved flag, since nothing in this model is ever unsaved) stays
 * visible after a write lands, before fading via `motion.base`. Design.md
 * explicitly recommends "~2s".
 */
export const EDITOR_RECENTLY_CHANGED_MS = 2000

/**
 * Fallback max-visible-tab count used when the tab strip's real container
 * width hasn't been measured yet (ResizeObserver hasn't fired — true for
 * the first render, and always true under happy-dom in tests, which don't
 * lay out real pixels; same "unmeasured -> fall back to a hard-coded
 * minimum" pattern `Workspace.tsx`'s own `hasMeasuredWidth` already uses
 * for the split panes).
 */
export const EDITOR_TAB_MAX_VISIBLE_FALLBACK = 6

/** Estimated per-tab width in px, used with the strip's measured container
 * width to decide how many tabs fit before the rest collapse into the
 * "N more ▾" overflow dropdown (design.md §5.2b). An estimate, not a
 * per-tab real measurement — mirrors the Explorer's own fixed-row-height
 * virtualization approach (`EXPLORER_ROW_HEIGHT_PX`) rather than
 * layout-thrashing per-tab `getBoundingClientRect` measurement. */
export const EDITOR_TAB_ESTIMATED_WIDTH_PX = 160

/** Hard floor — always show at least one tab in the strip itself, even in
 * a very narrow panel; everything else overflows. */
export const EDITOR_TAB_MIN_VISIBLE = 1

/**
 * A file whose content contains a NUL byte, or exceeds this character
 * count, renders the "Preview not available for this file type" fallback
 * panel instead of a Monaco model (design.md §5.2b "Unsupported files").
 * `internal/fsys.ReadFile` (T26) has no binary/size guard of its own — a
 * NUL byte is the standard cheap binary-content heuristic; ~2M characters
 * (~2-4MB depending on encoding) is comfortably past anything a source
 * file would legitimately be, chosen so Monaco is never handed a payload
 * large enough to visibly stall typing.
 */
export const EDITOR_MAX_FILE_SIZE_CHARS = 2_000_000

/** Monaco theme id CMC registers via `monaco.editor.defineTheme` — sources
 * its colors from design.md §1.1's dark-surface tokens (`color.surface.
 * dark`/`color.on-dark`/`color.on-dark.soft`) rather than Monaco's own
 * default `vs-dark` palette, per design.md §5.2b: "the specific Monaco
 * theme JSON must source its background/foreground from color.surface.
 * dark/color.on-dark ... so the editor doesn't introduce a third dark-
 * surface hex alongside the terminal's." */
export const EDITOR_THEME_NAME = 'cmc-dark'

/** Monaco language id per lowercased file extension (design.md §5.2b:
 * "syntax highlighting via Monaco's theming"). Extensions not listed here
 * fall back to `EDITOR_DEFAULT_LANGUAGE` (still fully editable, just
 * without language-specific highlighting) — never an error/blank editor. */
export const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  go: 'go',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  md: 'markdown',
  mdx: 'markdown',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  sql: 'sql',
  xml: 'xml',
  dockerfile: 'dockerfile',
  graphql: 'graphql',
  gql: 'graphql',
}

/** Fallback Monaco language id for an unrecognized/absent extension —
 * plain text, still fully editable (design.md never asks unsupported
 * *syntax* to become an unsupported *file*; only binary/oversized content
 * gets the "Preview not available" fallback, see
 * `EDITOR_MAX_FILE_SIZE_CHARS` above). */
export const EDITOR_DEFAULT_LANGUAGE = 'plaintext'
