/**
 * Status bar (design.md §3.1, bottom of the dashboard): live session +
 * profile counts, app version, and update-available indicator (T22).
 */
import { APP_VERSION } from './constants'
import { UpdateIndicator } from './UpdateIndicator'
import type { UpdateAvailableDTO } from '../../lib/ipc'

export interface StatusBarProps {
  sessionCount: number
  profileCount: number
  updateInfo?: UpdateAvailableDTO | null
  onDismissUpdate?: () => void
}

export function StatusBar({
  sessionCount,
  profileCount,
  updateInfo,
  onDismissUpdate,
}: StatusBarProps) {
  return (
    <footer
      className="flex items-center justify-between border-t border-hairline bg-surface-soft px-4 py-1.5 text-xs text-muted"
      data-testid="status-bar"
      aria-live="polite"
    >
      <span>
        Ready · <span data-testid="status-session-count">{sessionCount}</span>{' '}
        {sessionCount === 1 ? 'session' : 'sessions'} ·{' '}
        <span data-testid="status-profile-count">{profileCount}</span>{' '}
        {profileCount === 1 ? 'profile' : 'profiles'} ·{' '}
        <span data-testid="status-app-version">{APP_VERSION}</span>
      </span>
      {updateInfo && onDismissUpdate && (
        <UpdateIndicator updateInfo={updateInfo} onDismiss={onDismissUpdate} />
      )}
    </footer>
  )
}
