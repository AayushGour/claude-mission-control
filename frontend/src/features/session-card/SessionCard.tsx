import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GitBranch, Maximize2, Pin, Square } from 'lucide-react'
import type { SessionDTO } from '../../lib/ipc'
import { closeSession } from '../../lib/ipc'
import { ContextBar } from '../../components/ContextBar'
import { formatAbsoluteTime, formatDuration, formatRelativeTime } from '../../lib/format'
import { StatusIndicator } from './StatusIndicator'
import { NotificationCluster } from './NotificationCluster'
import { OverflowMenu, type MoveToGroupProps } from './OverflowMenu'
import { Terminal } from './Terminal'
import { getStatusMeta, TIME_TICK_INTERVAL_MS } from './constants'
import { parseNotificationTriggers, primaryRingColorClass } from './notifications'

export interface SessionCardProps {
  session: SessionDTO
  /**
   * Phase 2 wires this to the Expanded Workspace view-swap (design.md
   * §5). Phase 1 renders the Expand button but leaves it inert unless a
   * caller supplies a handler — per task spec, a deliberate no-op stub.
   */
  onExpand?: (session: SessionDTO) => void
  /**
   * Wires the footer overflow menu's "Move to Group" item (design.md
   * §8.2, T31 — supersedes the D16-point-5 disabled placeholder).
   * Supplied by `SessionGrid` (which owns the active View's custom
   * groups); absent when no View/group context is available (e.g. a
   * standalone card in a test), in which case the item stays disabled.
   */
  moveToGroup?: MoveToGroupProps
  /**
   * design.md §6.3 — whether the layout engine has this card pinned.
   * Renders the persistent pin badge next to the status dot and flips the
   * overflow menu's "Pin"/"Unpin" label. Supplied by `features/layout-
   * engine`'s `LayoutGrid` (T30); absent outside a layout-engine context
   * (e.g. component tests), in which case no badge renders and the
   * overflow item stays disabled (same "undefined = not wired" precedent
   * as `moveToGroup`).
   */
  pinned?: boolean
  onTogglePin?: () => void
  /**
   * `features/layout-engine` renders the drag-handle grip + keyboard-alt
   * resize trigger (design.md §6.1/§6.2/§6.6) into this slot, positioned at
   * the header's left edge next to the status dot per design.md §6.1.
   * Absent outside a `LayoutGrid` context.
   */
  layoutControls?: React.ReactNode
}

const KILLABLE_STATUSES = new Set(['just-launched', 'running', 'needs-input'])

/** design.md Assumption #5 fallback — a card must never render blank. */
function displayTitle(session: SessionDTO): string {
  if (session.title.trim().length > 0) return session.title
  const base = session.folderPath.split('/').filter(Boolean).pop() ?? session.folderPath
  return `Untitled session — ${base}`
}

/**
 * The Session Card (design.md §2.1) — the primary unit of the dashboard.
 * Composes all 8 required elements + the status and context-usage
 * indicator systems around an embedded `Terminal` (xterm.js/PTY).
 */
export function SessionCard({
  session,
  onExpand,
  moveToGroup,
  pinned = false,
  onTogglePin,
  layoutControls,
}: SessionCardProps) {
  const statusMeta = getStatusMeta(session.status)
  const allTriggers = useMemo(
    () => parseNotificationTriggers(session.notificationState),
    [session.notificationState],
  )

  // Clear-on-focus/expand (design.md §2.3): the badge/ring disappear the
  // instant the card is focused or expanded, but that's a *visual* clear
  // only — re-arms the moment a genuinely new notificationState value
  // arrives from the backend, so a fresh notification isn't silently
  // swallowed by a stale "already cleared" flag.
  const [cleared, setCleared] = useState(false)
  const lastNotificationState = useRef(session.notificationState)
  useEffect(() => {
    if (session.notificationState !== lastNotificationState.current) {
      lastNotificationState.current = session.notificationState
      setCleared(false)
    }
  }, [session.notificationState])

  const clearNotifications = useCallback(() => setCleared(true), [])
  const visibleTriggers = cleared ? [] : allTriggers
  const ringColorClass = primaryRingColorClass(visibleTriggers)

  // Live-ticking relative timestamp + active duration (design.md §2.1
  // items 5/6 — "updates every 30s, not every second").
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), TIME_TICK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [])

  const [killError, setKillError] = useState<string | null>(null)
  const handleKill = useCallback(() => {
    if (!window.confirm(`Kill this session? "${displayTitle(session)}" will stop running.`)) {
      return
    }
    setKillError(null)
    closeSession(session.id).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Could not kill this session.'
      setKillError(message)
    })
  }, [session])

  const handleExpand = useCallback(() => {
    clearNotifications()
    onExpand?.(session)
  }, [clearNotifications, onExpand, session])

  return (
    <article
      className={`flex min-w-[320px] flex-col overflow-hidden rounded-lg border-l-[3px] bg-surface-card shadow-none transition-colors duration-motion-base ease-motion-base ${statusMeta.borderColorClass} ${
        ringColorClass ? `ring-2 ${ringColorClass}` : ''
      }`}
      data-testid="session-card"
      data-status={session.status}
      onFocus={clearNotifications}
    >
      <div className="flex items-center gap-2 px-3 pt-3">
        {layoutControls}
        <StatusIndicator status={session.status} />
        {pinned && (
          <span title="Pinned" data-testid="pin-badge">
            <Pin className="h-3.5 w-3.5 shrink-0 fill-accent-500 text-accent-500" aria-hidden="true" />
            <span className="sr-only">Pinned</span>
          </span>
        )}
        <h3
          className="min-w-0 flex-1 truncate text-md font-medium text-ink"
          title={displayTitle(session)}
        >
          {displayTitle(session)}
        </h3>
        {session.status === 'just-launched' && (
          <span
            className="shrink-0 rounded-full bg-status-justLaunched/10 px-2 py-0.5 text-xs font-medium text-status-justLaunched"
            data-testid="just-launched-pill"
          >
            Just Launched
          </span>
        )}
        <NotificationCluster triggers={visibleTriggers} />
      </div>

      <div
        dir="rtl"
        className="truncate px-3 pt-1 text-left font-mono text-sm text-muted"
        title={session.folderPath}
        data-testid="folder-path"
      >
        {session.folderPath}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 pt-2 text-sm">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-cream-strong text-xs font-medium text-ink"
            aria-hidden="true"
          >
            {session.profile.charAt(0).toUpperCase() || '?'}
          </span>
          <span className="truncate text-sm text-body" data-testid="profile-chip">
            {session.profile || 'Unknown profile'}
          </span>
          <span
            className="flex shrink-0 items-center gap-1 font-mono text-sm text-body"
            data-testid="branch-chip"
          >
            <GitBranch className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            {session.branch || '—'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-xs text-muted" aria-live="polite">
          <span title={formatAbsoluteTime(session.launchTime)} data-testid="launch-timestamp">
            {formatRelativeTime(session.launchTime, now)}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="active-duration">{formatDuration(now - session.launchTime)}</span>
        </div>
      </div>

      <div className="border-t border-hairline px-3 py-2">
        <ContextBar current={session.contextCurrent} max={session.contextMax} />
      </div>

      <Terminal sessionID={session.id} />

      <div className="flex items-center justify-between border-t border-hairline px-3 py-2">
        <button
          type="button"
          className="flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-accent-600 hover:bg-accent-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          onClick={handleExpand}
          data-testid="expand-button"
        >
          Expand
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-1">
          {KILLABLE_STATUSES.has(session.status) && (
            <button
              type="button"
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-danger-50 hover:text-danger-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              aria-label="Kill session"
              title="Kill session"
              onClick={handleKill}
              data-testid="kill-button"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <OverflowMenu
            folderPath={session.folderPath}
            branch={session.branch}
            moveToGroup={moveToGroup}
            pinned={pinned}
            onTogglePin={onTogglePin}
          />
        </div>
      </div>
      {killError && (
        <p className="px-3 pb-2 text-xs text-danger-500" role="alert" data-testid="kill-error">
          {killError}
        </p>
      )}
    </article>
  )
}
