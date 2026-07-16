/**
 * features/workspace — the Expanded Workspace (design.md §5, story 5/6):
 * in-place card->workspace view-swap transition, header, resizable
 * split-pane layout (Explorer | Editor, Terminal below), metadata/git/
 * context bar, terminal reuse (same live PTY/xterm instance as the card,
 * via `lib/terminal`), and the File Explorer panel (virtualized tree,
 * lazy expand/watch, git decorations, inline search, WAI-ARIA tree
 * keyboard nav), and the Monaco editor panel (T34: tab strip + overflow,
 * shared editor instance + model-per-tab, find/replace, immediate
 * write-to-disk with a "recently changed" indicator, lazy-loaded via
 * dynamic `import('monaco-editor')` only on workspace-expand, D22).
 *
 * Delivered by T32 (shell) + T33 (File Explorer panel) + T34 (Monaco
 * editor panel) — task-board.md.
 */
export { Workspace, type WorkspaceProps } from './Workspace'
export { WorkspaceHeader, type WorkspaceHeaderProps } from './WorkspaceHeader'
export { MetadataBar, type MetadataBarProps } from './MetadataBar'
export { Splitter, type SplitterProps } from './Splitter'
export { FileExplorer, type FileExplorerProps } from './FileExplorer'
export { useFileTree, type UseFileTreeResult } from './useFileTree'
export {
  buildVisibleRows,
  createIdleDirState,
  isFocusableRow,
  type DirLoadStatus,
  type DirState,
  type FlatRow,
} from './fileTree'
export { EditorPanel, type EditorPanelHandle, type EditorPanelProps } from './EditorPanel'
export { EditorTabStrip, type EditorTabStripProps } from './EditorTabStrip'
export { useEditorTabs, type EditorTab, type UseEditorTabsResult } from './useEditorTabs'
export { languageForPath } from './editorLanguage'
export { partitionVisibleTabs, maxVisibleTabsForWidth } from './editorTabLayout'
export {
  monacoEditorAdapter,
  type EditorAdapter,
  type EditorInstanceHandle,
  type EditorModelHandle,
} from './editorAdapter'
export {
  useWorkspaceSplit,
  parseWorkspaceSplit,
  clampExplorerWidth,
  clampTerminalHeight,
  DEFAULT_WORKSPACE_SPLIT,
  type WorkspaceSplit,
  type UseWorkspaceSplitResult,
} from './useWorkspaceSplit'
export {
  WORKSPACE_TRANSITION_MS,
  DEFAULT_EXPLORER_WIDTH_PX,
  DEFAULT_TERMINAL_HEIGHT_PX,
  MIN_EXPLORER_WIDTH_PX,
  MIN_EDITOR_WIDTH_PX,
  MIN_EDITOR_HEIGHT_PX,
  MIN_TERMINAL_HEIGHT_PX,
  RESIZE_STEP_PX,
  RESIZE_STEP_LARGE_PX,
} from './constants'
