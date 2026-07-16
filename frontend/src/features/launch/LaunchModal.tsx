/**
 * New Session flow — two-step modal (design.md §4.1–§4.2)
 * Step 1: Folder selection
 * Step 2: Profile selection
 * Launch action → session appears in dashboard with no manual refresh
 */

import { useEffect, useState } from 'react'
import type { ProfileDTO } from '../../lib/ipc/profile'
import { listProfiles } from '../../lib/ipc/profile'
import { launchSession } from '../../lib/ipc/session'
import { addRecentFolder } from './recentFolders'
import { FolderStep } from './FolderStep'
import { ProfileStep } from './ProfileStep'

export interface LaunchModalProps {
  /** Called when modal should close (success or user cancel) */
  onClose: () => void
  /** Called after successful launch to invalidate session list */
  onSuccess?: () => void
}

type Step = 'folder' | 'profile'

export function LaunchModal({ onClose, onSuccess }: LaunchModalProps) {
  const [step, setStep] = useState<Step>('folder')
  const [folder, setFolder] = useState('')
  const [profiles, setProfiles] = useState<ProfileDTO[]>([])
  const [selectedProfile, setSelectedProfile] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string>('')

  // Load profiles on mount
  useEffect(() => {
    const loadProfiles = async () => {
      try {
        const loaded = await listProfiles()
        setProfiles(loaded)
        // Auto-select the first profile (most-recently-used would be Phase 3)
        if (loaded.length > 0) {
          setSelectedProfile(loaded[0].name)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load profiles'
        setError(`Failed to load profiles: ${message}`)
      }
    }
    loadProfiles()
  }, [])

  function handleFolderChange(value: string) {
    setFolder(value)
    setError('') // Clear error when user changes input
  }

  function handleRecentFolderSelect(recentFolder: string) {
    setFolder(recentFolder)
    setError('')
  }

  function handleProfileChange(profileName: string) {
    setSelectedProfile(profileName)
  }

  function handleNextClick() {
    // Validate folder is not empty
    if (!folder.trim()) {
      setError('Please enter a folder path')
      return
    }
    setStep('profile')
  }

  async function handleLaunchClick() {
    if (!folder.trim() || !selectedProfile) {
      setError('Folder and profile are required')
      return
    }

    setIsLoading(true)
    setError('')

    try {
      await launchSession(folder, selectedProfile)
      // On success, add to recent folders and close modal
      addRecentFolder(folder)
      onSuccess?.()
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      // Show user-friendly error message matching design.md §4.2
      if (message.includes('not found') || message.includes('no such file')) {
        setError("This folder doesn't exist")
      } else if (message.includes('CLI') || message.includes('PATH')) {
        setError("Couldn't start Claude Code — is the CLI installed and on your PATH?")
      } else {
        setError(`Failed to launch session: ${message}`)
      }
      // Stay on the current step, preserve user's choices (Nielsen #9)
    } finally {
      setIsLoading(false)
    }
  }

  function handleCancel() {
    onClose()
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      onClose()
    }
  }

  // Modal backdrop + dialog (design.md §4.1: modal not full-page nav)
  return (
    <>
      {/* Scrim (backdrop) */}
      <div
        className="fixed inset-0 bg-black bg-opacity-50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal dialog (design.md §1.3: radius.xl for modals) */}
      <div
        className="fixed inset-0 flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div
          className="relative w-full max-w-md rounded-xl bg-canvas p-6 shadow-lg"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleKeyDown}
        >
          {/* Header */}
          <div className="mb-6 flex items-center justify-between">
            <h1 id="modal-title" className="text-lg font-medium text-ink">
              New Session
            </h1>
            <button
              type="button"
              onClick={onClose}
              className="text-muted hover:text-body focus:ring-2 focus:ring-focus-ring"
              aria-label="Close modal"
            >
              ✕
            </button>
          </div>

          {/* Step content */}
          <div className="mb-6 min-h-48">
            {step === 'folder' ? (
              <FolderStep
                folder={folder}
                onFolderChange={handleFolderChange}
                error={error}
                onRecentFolderSelect={handleRecentFolderSelect}
                onSubmit={handleNextClick}
              />
            ) : (
              <ProfileStep
                profiles={profiles}
                selectedProfile={selectedProfile}
                onProfileChange={handleProfileChange}
                onSubmit={handleLaunchClick}
              />
            )}
          </div>

          {/* Error banner (shown when launch fails) */}
          {error && step === 'profile' && (
            <div className="mb-4 rounded-md bg-danger-50 px-4 py-3 text-sm text-danger-500" role="alert">
              {error}
            </div>
          )}

          {/* Footer buttons */}
          <div className="flex justify-between gap-3">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-md px-4 py-2 text-body hover:bg-surface-soft focus:ring-2 focus:ring-focus-ring"
            >
              Cancel
            </button>

            {step === 'folder' ? (
              <button
                type="button"
                onClick={handleNextClick}
                disabled={!folder.trim()}
                className="rounded-md bg-accent-600 px-4 py-2 font-medium text-white hover:bg-accent-600 hover:brightness-110 focus:ring-2 focus:ring-focus-ring disabled:opacity-50"
              >
                Next →
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStep('folder')}
                  className="rounded-md px-4 py-2 text-body hover:bg-surface-soft focus:ring-2 focus:ring-focus-ring"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={handleLaunchClick}
                  disabled={isLoading}
                  className="flex items-center gap-2 rounded-md bg-accent-600 px-4 py-2 font-medium text-white hover:bg-accent-600 hover:brightness-110 focus:ring-2 focus:ring-focus-ring disabled:opacity-50"
                >
                  {isLoading ? (
                    <>
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Launching…
                    </>
                  ) : (
                    'Launch'
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
