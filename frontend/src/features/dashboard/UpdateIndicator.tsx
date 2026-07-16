/**
 * Update-available indicator (design.md §3.1, §10.16) — a quiet, non-blocking
 * dot shown on the status bar when a newer version is available.
 *
 * Shows: "update ●" dot (never a modal or toast that interrupts workflow)
 * On hover/click: surfaces version info and install command
 * Dismissible: hides until next update check passes (per-session, doesn't persist)
 *
 * Wired via Dashboard -> StatusBar (T22).
 */

import { useState } from 'react'
import { ChevronDown, Copy, Check } from 'lucide-react'
import type { UpdateAvailableDTO } from '../../lib/ipc'

interface UpdateIndicatorProps {
  updateInfo: UpdateAvailableDTO
  onDismiss: () => void
}

export function UpdateIndicator({ updateInfo, onDismiss }: UpdateIndicatorProps) {
  const [showDetails, setShowDetails] = useState(false)
  const [copiedCommand, setCopiedCommand] = useState(false)

  const installCommand =
    navigator.platform.includes('Win') ||
    navigator.userAgent.includes('Windows')
      ? 'irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex'
      : 'curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.sh | sh'

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(installCommand)
      setCopiedCommand(true)
      setTimeout(() => setCopiedCommand(false), 2000)
    } catch (err) {
      console.error('Failed to copy command:', err)
    }
  }

  const handleOpenReleases = () => {
    window.open(updateInfo.releaseUrl, '_blank')
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowDetails(!showDetails)}
        onBlur={() => setTimeout(() => setShowDetails(false), 200)}
        className="flex items-center gap-1 text-xs text-muted hover:text-ink transition-colors"
        title="New version available"
        aria-label={`Update available: version ${updateInfo.latestVersion}`}
      >
        <span>update</span>
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
        <ChevronDown size={12} className="opacity-50" />
      </button>

      {showDetails && (
        <div
          className="absolute bottom-full right-0 mb-2 w-72 rounded-md border border-hairline bg-surface-card shadow-lg p-3 text-xs text-body z-50"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="space-y-2">
            <div>
              <p className="font-medium text-ink">
                Version {updateInfo.latestVersion} available
              </p>
              <p className="text-muted text-xs">
                Currently running {updateInfo.currentVersion}
              </p>
            </div>

            <div className="border-t border-hairline pt-2">
              <p className="text-body-strong mb-1">To update, run:</p>
              <div className="flex items-start gap-2 bg-surface-soft rounded px-2 py-1.5">
                <code className="flex-1 font-mono text-xs break-all text-body-strong select-all">
                  {installCommand}
                </code>
                <button
                  onClick={handleCopyCommand}
                  className="shrink-0 text-muted hover:text-ink transition-colors"
                  title="Copy command"
                  aria-label="Copy install command"
                >
                  {copiedCommand ? (
                    <Check size={14} className="text-success" />
                  ) : (
                    <Copy size={14} />
                  )}
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-hairline">
              <button
                onClick={handleOpenReleases}
                className="flex-1 px-2 py-1 rounded text-center text-xs font-medium text-primary hover:bg-hairline transition-colors"
              >
                View Release
              </button>
              <button
                onClick={onDismiss}
                className="flex-1 px-2 py-1 rounded text-center text-xs text-muted hover:bg-hairline transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
