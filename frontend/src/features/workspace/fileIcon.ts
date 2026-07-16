/**
 * Pure extension -> icon-kind mapping (design.md §5.2a). No React/lucide
 * import here on purpose — `FileTreeIcon.tsx` maps `FileIconKind` to an
 * actual lucide-react component; keeping this half pure makes the lookup
 * table trivially unit-testable without a DOM.
 */
import {
  ARCHIVE_EXTENSIONS,
  CODE_EXTENSIONS,
  DATA_EXTENSIONS,
  IMAGE_EXTENSIONS,
  TEXT_EXTENSIONS,
} from './fileTreeConstants'

export type FileIconKind = 'folder' | 'code' | 'data' | 'text' | 'image' | 'archive' | 'generic'

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  // No extension, or a dotfile like ".gitignore" (dot at index 0 — treat
  // the whole thing as the "extension" so e.g. ".gitignore" still maps to
  // something reasonable rather than falling through to "generic").
  if (dot <= 0) return dot === 0 ? name.slice(1).toLowerCase() : ''
  return name.slice(dot + 1).toLowerCase()
}

/** Returns the icon kind for a file/directory entry name. Directories
 * always return `'folder'` regardless of name. */
export function getFileIconKind(name: string, isDir: boolean): FileIconKind {
  if (isDir) return 'folder'

  const ext = extensionOf(name)
  if (CODE_EXTENSIONS.has(ext)) return 'code'
  if (DATA_EXTENSIONS.has(ext)) return 'data'
  if (TEXT_EXTENSIONS.has(ext)) return 'text'
  if (IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'archive'
  return 'generic'
}
