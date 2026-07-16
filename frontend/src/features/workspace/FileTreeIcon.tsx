/**
 * Explorer row icon (design.md §5.2a: "folder icon for directories,
 * extension-mapped icon for files, generic file icon fallback ... MUST
 * draw only from the one approved icon library" — lucide-react, design.md
 * §1.7, the exact set every other Phase 1/2 component already imports
 * from — never a second icon set introduced for file types).
 */
import {
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
} from 'lucide-react'
import { getFileIconKind } from './fileIcon'

const ICON_BY_KIND = {
  folder: Folder,
  code: FileCode,
  data: FileJson,
  text: FileText,
  image: FileImage,
  archive: FileArchive,
  generic: File,
} as const

export interface FileTreeIconProps {
  name: string
  isDir: boolean
  /** Directories swap to an "open" glyph while expanded (standard file-
   * explorer convention — one more redundant cue, alongside the chevron,
   * that a folder's contents are currently showing). */
  isExpanded?: boolean
  className?: string
}

export function FileTreeIcon({ name, isDir, isExpanded, className }: FileTreeIconProps) {
  const kind = getFileIconKind(name, isDir)
  const Icon = kind === 'folder' && isExpanded ? FolderOpen : ICON_BY_KIND[kind]
  return <Icon className={className ?? 'h-3.5 w-3.5 shrink-0'} aria-hidden="true" />
}
