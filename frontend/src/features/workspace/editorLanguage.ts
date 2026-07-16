/**
 * Pure filename -> Monaco-language-id mapping (design.md §5.2b). No
 * Monaco/React import here on purpose — mirrors `fileIcon.ts`'s "keep the
 * lookup half pure so it's trivially unit-testable without a DOM/heavy
 * library" precedent (T33).
 */
import { EDITOR_DEFAULT_LANGUAGE, LANGUAGE_BY_EXTENSION } from './editorConstants'

/** Returns the file's base name (last path segment), forward-slash only —
 * `internal/fsys` paths are always OS-native, but every caller of this
 * function so far only ever passes the already-forward-slash paths
 * `DirEntryDTO.path`/session `folderPath`-relative joins produce (same
 * assumption `fileIcon.ts`'s callers make). */
function baseName(path: string): string {
  const idx = path.lastIndexOf('/')
  return idx === -1 ? path : path.slice(idx + 1)
}

/** Returns the Monaco language id for a file path, by extension
 * (case-insensitive). Falls back to `EDITOR_DEFAULT_LANGUAGE` for
 * extension-less files, dotfiles (e.g. `.gitignore`), and any extension
 * CMC doesn't have a mapping for — never throws, never blocks opening the
 * file. */
export function languageForPath(path: string): string {
  const name = baseName(path)
  const dot = name.lastIndexOf('.')
  // No extension, or a dotfile (dot at index 0, e.g. ".gitignore") — no
  // language-specific highlighting, but still fully editable.
  if (dot <= 0) {
    if (name.toLowerCase() === 'dockerfile') return LANGUAGE_BY_EXTENSION.dockerfile
    return EDITOR_DEFAULT_LANGUAGE
  }
  const ext = name.slice(dot + 1).toLowerCase()
  return LANGUAGE_BY_EXTENSION[ext] ?? EDITOR_DEFAULT_LANGUAGE
}
