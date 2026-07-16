/**
 * Typed wrappers over FileTreeService bound methods (internal/fsys, T26).
 *
 * Events emitted by FileTreeService (subscribe via `lib/ipc/registry.ts`):
 *   fsys:changed:<sessionID> (payload: FsysChangeDTO) — filesystem changed in a session's folder
 *
 * See: internal/fsys/service.go, internal/config/fsys.go, internal/app/app.go (service registration)
 */

import * as AppBinding from '../../../wailsjs/go/app/App'

/**
 * DirEntryDTO — matches internal/fsys.DirEntryDTO exactly (Go `json` tags).
 * Represents a single file or directory in a listing.
 */
export interface DirEntryDTO {
  name: string
  path: string
  isDir: boolean
  gitStatus?: string // M/A-U/D/R decoration (empty if not a git repo or no changes)
  hasChangedDescendant?: boolean // true if any descendant has git changes (directories only)
}

/**
 * WatchStateDTO — matches internal/fsys.WatchStateDTO exactly (Go `json` tags).
 * Returned by watchFiles to confirm the watch was added.
 */
export interface WatchStateDTO {
  folder: string
  watching: boolean
}

/**
 * FsysChangeDTO — matches internal/fsys.FsysChangeDTO exactly (Go `json`
 * tags). Payload for fsys:changed:<sessionID> events.
 *
 * NOTE (fixed T33, was drifted from the real Go shape since T28): the Go
 * struct is `{Folder string; Paused bool}` — this previously omitted
 * `folder` (so a consumer with more than one watched directory couldn't
 * tell which one changed) and had a phantom `paths` field that doesn't
 * exist on the Go side. Corrected to match internal/fsys/dto.go verbatim.
 */
export interface FsysChangeDTO {
  folder: string // the absolute path of the affected directory
  paused: boolean // true if watch-cap exceeded and this directory is now unmonitored (D23 "paused" state); false = the directory's contents actually changed
}

/**
 * List files and directories in a folder. Returns immediate results.
 * Includes git-status decorations (M/U/D/R) if the folder is in a git repo.
 *
 * @param folder the absolute path to list
 * @returns array of DirEntryDTOs (files and directories)
 * @throws if folder is outside a session's cwd (trust boundary)
 */
export async function listFiles(folder: string): Promise<DirEntryDTO[]> {
  const entries = await AppBinding.ListFiles(folder)
  return entries as DirEntryDTO[]
}

/**
 * Search for files in a folder by a case-insensitive substring query.
 * Returns results from the same directory listing as listFiles,
 * filtered client-side by the backend.
 *
 * @param folder the absolute path to search in
 * @param query the substring to match (case-insensitive)
 * @returns filtered array of DirEntryDTOs
 * @throws if folder is outside a session's cwd (trust boundary)
 */
export async function searchFiles(folder: string, query: string): Promise<DirEntryDTO[]> {
  const entries = await AppBinding.SearchFiles(folder, query)
  return entries as DirEntryDTO[]
}

/**
 * Read the full contents of a file.
 *
 * @param filePath the absolute path to read
 * @returns the file contents as a string (UTF-8 assumed for text files)
 * @throws if filePath is outside a session's cwd (trust boundary)
 * @throws if the file cannot be read
 */
export async function readFile(filePath: string): Promise<string> {
  return AppBinding.ReadFile(filePath)
}

/**
 * Write contents to a file. If the file doesn't exist, it is created.
 * Writes are immediate (not debounced at this layer — backend handles debounce internally).
 * Backend echo-suppresses its own fsnotify events for this write.
 *
 * @param filePath the absolute path to write
 * @param content the new contents (UTF-8)
 * @throws if filePath is outside a session's cwd (trust boundary)
 * @throws if the write fails
 */
export async function writeFile(filePath: string, content: string): Promise<void> {
  return AppBinding.WriteFile(filePath, content)
}

/**
 * Start watching a directory for filesystem changes.
 * Changes are emitted as fsys:changed:<sessionID> events.
 * If the watch-cap (MaxWatchedDirs) is exceeded, the least-recently-expanded
 * directory is evicted and a "paused" event is emitted for that directory.
 *
 * @param folder the absolute path to watch
 * @returns WatchStateDTO confirming the watch was registered
 * @throws if folder is outside a session's cwd (trust boundary)
 */
export async function watchFiles(folder: string): Promise<WatchStateDTO> {
  const state = await AppBinding.WatchFiles(folder)
  return state as WatchStateDTO
}

/**
 * Stop watching a directory for filesystem changes.
 * Has no effect if the folder was not previously watched.
 *
 * @param folder the absolute path to stop watching
 */
export async function unwatchFiles(folder: string): Promise<void> {
  return AppBinding.UnwatchFiles(folder)
}
