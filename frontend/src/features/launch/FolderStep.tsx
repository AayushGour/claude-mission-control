/**
 * Step 1 — Choose Folder (design.md §4.2)
 * Native OS folder picker (TODO: if available) + manual path text field +
 * recent folders list for recognition-not-recall (Nielsen #6).
 */

import { useEffect, useRef } from 'react'
import { getRecentFolders } from './recentFolders'

export interface FolderStepProps {
  /** Current folder path value */
  folder: string
  /** Called when folder value changes */
  onFolderChange: (folder: string) => void
  /** Error message, if any (e.g., folder doesn't exist after submit attempt) */
  error?: string
  /** Called when user clicks a recent folder */
  onRecentFolderSelect: (folder: string) => void
  /** Called when user presses Enter in the folder field */
  onSubmit: () => void
}

export function FolderStep({
  folder,
  onFolderChange,
  error,
  onRecentFolderSelect,
  onSubmit,
}: FolderStepProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const recentFolders = getRecentFolders()

  // Auto-focus on mount for keyboard-first navigation
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onSubmit()
    }
    // Let Escape bubble up to modal handler
  }

  return (
    <div className="space-y-4">
      {/* Label */}
      <label className="block text-base font-medium text-ink">Folder</label>

      {/* Folder input field + native picker button */}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={folder}
          onChange={(e) => onFolderChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="~/dev/my-project"
          aria-label="Folder path"
          className={`flex-1 rounded-md bg-surface-card px-3 py-2 text-base text-body outline-none transition-colors focus:ring-2 focus:ring-focus-ring ${
            error ? 'ring-2 ring-danger-500' : ''
          }`}
        />
        {/* Native folder picker button — TODO: wire when Wails dialog available */}
        <button
          type="button"
          className="rounded-md bg-surface-card px-3 py-2 text-body hover:bg-surface-soft focus:ring-2 focus:ring-focus-ring disabled:opacity-50"
          title="Open folder picker (TODO)"
          disabled
          aria-label="Open folder picker"
        >
          📁
        </button>
      </div>

      {/* Error message (inline validation per design.md §4.2) */}
      {error && (
        <div className="rounded-md bg-danger-50 px-3 py-2 text-sm text-danger-500" role="alert">
          {error}
        </div>
      )}

      {/* Recent folders list (Nielsen #6: recognition not recall) */}
      {recentFolders.length > 0 && (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-body">Recent folders:</label>
          <ul className="space-y-1">
            {recentFolders.map((recentFolder) => (
              <li key={recentFolder}>
                <button
                  type="button"
                  onClick={() => onRecentFolderSelect(recentFolder)}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm text-body hover:bg-accent-100 focus:ring-2 focus:ring-focus-ring"
                >
                  • {recentFolder}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
