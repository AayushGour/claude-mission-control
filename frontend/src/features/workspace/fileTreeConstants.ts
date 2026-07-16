/**
 * File Explorer constants (design.md §5.2a, task-board.md T33). No magic
 * strings/numbers inline anywhere else in the Explorer panel's files —
 * coding-standards.md Non-negotiables. Kept in a dedicated module (rather
 * than folded into the shared `features/workspace/constants.ts`) since
 * these are Explorer-specific and T34 (Monaco editor panel, same
 * directory) will need its own equivalent without the two tasks fighting
 * over one shared file.
 */

/** Row height in px (design.md §5.2a: "28px height ... exceeds AC-B4's
 * 24px minimum"). Also the virtualizer's fixed `estimateSize` — every row
 * kind (entry/loading/error/empty placeholder) renders at this height. */
export const EXPLORER_ROW_HEIGHT_PX = 28

/** Indent per tree depth level (design.md §5.2a: "indent space.4 (16px)
 * per depth" — matches `tailwind.config.js`'s `space.4` token). */
export const EXPLORER_INDENT_PX = 16

/** Base left padding at depth 0, before any per-depth indent is added
 * (matches the header/search-input's own `px-2`/`px-3` horizontal rhythm
 * so depth-0 rows line up with the rest of the panel). */
export const EXPLORER_ROW_BASE_PADDING_PX = 8

/** Search input debounce (design.md §5.2a: "~150ms debounce"). */
export const EXPLORER_SEARCH_DEBOUNCE_MS = 150

/** Number of skeleton rows shown for the Explorer's initial (root) loading
 * state (design.md §5.2a: "6 skeleton rows at depth 0, same shimmer token/
 * treatment as §3.4's dashboard skeleton"). */
export const EXPLORER_SKELETON_ROW_COUNT = 6

/** Virtualizer overscan — extra rows rendered above/below the viewport so
 * fast scrolling/keyboard nav doesn't show blank gaps before the next
 * frame measures in. */
export const EXPLORER_VIRTUALIZER_OVERSCAN = 8

/** Panel width bounds — mirror `constants.ts`'s workspace-level split
 * clamps; re-exported here only for Explorer-internal readability, not a
 * second source of truth (the actual clamp logic lives in
 * `useWorkspaceSplit.ts`, owned by T32). */
export const EXPLORER_MIN_WIDTH_PX = 160

/** Git decoration letters (design.md §5.2a) — the ONLY values
 * internal/git ever produces (git.go `uiStatus` assignments), matching
 * `git.FileStatusDTO.Status` / `DirEntryDTO.gitStatus` exactly. */
export const GIT_STATUS_MODIFIED = 'M'
export const GIT_STATUS_UNTRACKED = 'U'
export const GIT_STATUS_DELETED = 'D'
export const GIT_STATUS_RENAMED = 'R'

/** Full-word labels for each git decoration letter — used as the badge's
 * `aria-label` so screen readers announce more than a single ambiguous
 * letter (redundant coding beyond just letter+color, AC-A5). */
export const GIT_STATUS_LABELS: Record<string, string> = {
  [GIT_STATUS_MODIFIED]: 'Modified',
  [GIT_STATUS_UNTRACKED]: 'Untracked',
  [GIT_STATUS_DELETED]: 'Deleted',
  [GIT_STATUS_RENAMED]: 'Renamed',
}

/** Badge text-color Tailwind class per git decoration letter (design.md
 * §5.2a: M=color.warning.500, U=color.success.500, D=color.danger.500,
 * R=color.muted — "deliberately neutral rather than reusing a danger/
 * warning/success hue"). Applied on `bg-surface-soft`/`bg-surface-card`,
 * the same surfaces `MetadataBar.tsx` (T32) already applies
 * `text-success-500`/`text-danger-500` against with no adjustment — see
 * `GitStatusBadge.tsx`'s doc comment for the full AC-A5-vs-shipped-shell
 * reconciliation note. */
export const GIT_STATUS_COLOR_CLASS: Record<string, string> = {
  [GIT_STATUS_MODIFIED]: 'text-warning-500',
  [GIT_STATUS_UNTRACKED]: 'text-success-500',
  [GIT_STATUS_DELETED]: 'text-danger-500',
  [GIT_STATUS_RENAMED]: 'text-muted',
}

/** Extension groups mapped to lucide-react file icons (design.md §5.2a:
 * "extension-mapped icon for files, generic file icon fallback for
 * unrecognized extensions ... MUST draw only from the one approved icon
 * library" — lucide-react, per design.md §1.7, the same set every other
 * Phase 1/2 component already imports from). Lookup table lives here (a
 * senior-dev implementation artifact per design.md §5.2a — not enumerated
 * line-by-line in the design doc itself). */
export const CODE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'go',
  'py',
  'rb',
  'java',
  'c',
  'cc',
  'cpp',
  'h',
  'hpp',
  'rs',
  'php',
  'sh',
  'bash',
  'zsh',
  'swift',
  'kt',
  'cs',
  'sql',
  'css',
  'scss',
  'html',
  'vue',
])

export const DATA_EXTENSIONS = new Set(['json', 'yaml', 'yml', 'toml', 'xml'])

export const TEXT_EXTENSIONS = new Set(['md', 'mdx', 'txt', 'rst', 'log'])

export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp'])

export const ARCHIVE_EXTENSIONS = new Set(['zip', 'tar', 'gz', 'tgz', 'rar', '7z'])
