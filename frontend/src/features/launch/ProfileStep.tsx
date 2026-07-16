/**
 * Step 2 — Choose Profile (design.md §4.2)
 * Radio-button list, single-select, auto-discovered profiles only.
 * Default selection = most-recently-used (Nielsen #7 efficiency).
 * Phase 1: typically one profile; still build per spec since Phase 3 adds more.
 */

import { useEffect, useRef } from 'react'
import type { ProfileDTO } from '../../lib/ipc/profile'

export interface ProfileStepProps {
  /** List of discovered profiles */
  profiles: ProfileDTO[]
  /** Currently selected profile name */
  selectedProfile: string
  /** Called when user selects a different profile */
  onProfileChange: (profileName: string) => void
  /** Usage warning message, if profile is near/at limit (optional) */
  usageWarning?: string
  /** Called when user presses Enter (submits the modal) */
  onSubmit: () => void
}

export function ProfileStep({
  profiles,
  selectedProfile,
  onProfileChange,
  usageWarning,
  onSubmit,
}: ProfileStepProps) {
  const firstRadioRef = useRef<HTMLInputElement>(null)

  // Auto-focus first profile radio on mount for keyboard-first navigation
  useEffect(() => {
    firstRadioRef.current?.focus()
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onSubmit()
    }
  }

  if (profiles.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-body">
          No Claude profiles found. Check that <code className="font-mono">~/.claude</code> exists.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Label */}
      <label className="block text-base font-medium text-ink">Profile</label>

      {/* Radio list */}
      <fieldset className="space-y-2">
        {profiles.map((profile, idx) => (
          <div key={profile.name}>
            <label className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-accent-100">
              <input
                ref={idx === 0 ? firstRadioRef : null}
                type="radio"
                name="profile"
                value={profile.name}
                checked={selectedProfile === profile.name}
                onChange={(e) => onProfileChange(e.target.value)}
                onKeyDown={handleKeyDown}
                className="h-4 w-4 cursor-pointer"
                aria-label={`Profile: ${profile.name}`}
              />
              <span className="text-sm text-body">{profile.name}</span>
            </label>
          </div>
        ))}
      </fieldset>

      {/* Usage warning (informational, not blocking) */}
      {usageWarning && (
        <div
          className="rounded-md bg-warning-500 bg-opacity-10 px-3 py-2 text-sm text-warning-500"
          role="status"
        >
          ⚠ {usageWarning}
        </div>
      )}
    </div>
  )
}
