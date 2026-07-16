/**
 * Recent folders management — localStorage-backed list for Phase 1.
 * Keeps the 5 most-recently-launched folders client-side (Nielsen #6).
 */

const RECENT_FOLDERS_KEY = 'cmc:recent-folders'
const MAX_RECENT = 5

/**
 * Get the list of recent folders from localStorage, most-recent first.
 */
export function getRecentFolders(): string[] {
  try {
    const stored = localStorage.getItem(RECENT_FOLDERS_KEY)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

/**
 * Add a folder to the recent list (deduplicated, most-recent first).
 * Call this after a successful launch.
 */
export function addRecentFolder(folder: string): void {
  if (!folder.trim()) return

  try {
    let recent = getRecentFolders()
    // Remove if already present (will re-add at top)
    recent = recent.filter((f) => f !== folder)
    // Add to front, limit to MAX_RECENT
    recent.unshift(folder)
    recent = recent.slice(0, MAX_RECENT)
    localStorage.setItem(RECENT_FOLDERS_KEY, JSON.stringify(recent))
  } catch {
    // Silently fail if localStorage is unavailable
  }
}

/**
 * Clear all recent folders (for testing only).
 */
export function clearRecentFolders(): void {
  try {
    localStorage.removeItem(RECENT_FOLDERS_KEY)
  } catch {
    // Silently fail
  }
}
