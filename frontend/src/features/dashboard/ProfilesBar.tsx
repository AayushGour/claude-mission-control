/**
 * Profiles bar (design.md §3.1, top of the dashboard): one chip per
 * discovered profile + the primary "+ New Session" CTA — the single
 * canonical entry point for launching a session (Nielsen #4, not
 * duplicated as a second FAB elsewhere).
 *
 * Phase 1 scope: at most one profile (T10 `internal/profile` subset), and
 * no usage%/reset-countdown data exists on `ProfileDTO` yet (that's Phase
 * 3, story 11) — the chip shows name + a derived "N active" session count
 * (computed client-side from the already-fetched session list) instead of
 * fabricating usage/limit data the backend doesn't provide.
 */
import type { ProfileDTO, SessionDTO } from '../../lib/ipc'

export interface ProfilesBarProps {
  profiles: ProfileDTO[]
  sessions: SessionDTO[]
  onNewSession: () => void
}

export function ProfilesBar({ profiles, sessions, onNewSession }: ProfilesBarProps) {
  return (
    <header
      className="flex items-center justify-between gap-4 border-b border-hairline bg-canvas px-4 py-3"
      data-testid="profiles-bar"
    >
      <ul role="list" className="flex flex-wrap items-center gap-2">
        {profiles.map((profile) => {
          const activeCount = sessions.filter((s) => s.profile === profile.name).length
          return (
            <li
              key={profile.name}
              className="flex items-center gap-2 rounded-full bg-surface-soft px-3 py-1.5 text-sm"
              data-testid="profile-chip"
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-cream-strong text-xs font-medium text-ink"
                aria-hidden="true"
              >
                {profile.name.charAt(0).toUpperCase() || '?'}
              </span>
              <span className="font-medium text-ink">{profile.name}</span>
              <span className="text-muted">{activeCount} active</span>
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        onClick={onNewSession}
        className="shrink-0 rounded-md bg-accent-600 px-4 py-2 text-sm font-medium text-white hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        data-testid="new-session-button"
      >
        + New Session
      </button>
    </header>
  )
}
