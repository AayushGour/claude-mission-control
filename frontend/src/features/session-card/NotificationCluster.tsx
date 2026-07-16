import { Bell, Zap } from 'lucide-react'
import { MAX_NOTIFICATION_ICONS } from './constants'
import { triggerIconKind, type NotificationTrigger } from './notifications'

export interface NotificationClusterProps {
  triggers: NotificationTrigger[]
}

/**
 * Notification icon cluster, top-right of the title row (design.md §2.1
 * item 10, §2.3). Renders nothing once cleared (caller passes `[]` — see
 * `SessionCard`'s clear-on-focus/expand handling). Multiple simultaneous
 * trigger types stack as distinct icons, capped at `MAX_NOTIFICATION_ICONS`
 * with a "+N" overflow chip rather than collapsing to one generic bell
 * (design.md §2.3 — "the type must stay legible").
 */
export function NotificationCluster({ triggers }: NotificationClusterProps) {
  if (triggers.length === 0) return null

  const visible = triggers.slice(0, MAX_NOTIFICATION_ICONS)
  const overflowCount = triggers.length - visible.length

  return (
    <div
      className="flex shrink-0 items-center gap-1"
      data-testid="notification-cluster"
      role="status"
      aria-label={`${triggers.length} notification${triggers.length === 1 ? '' : 's'} pending`}
    >
      {visible.map((trigger) =>
        triggerIconKind(trigger) === 'bolt' ? (
          <Zap
            key={trigger}
            className="h-3.5 w-3.5 fill-status-needsInput text-status-needsInput"
            aria-hidden="true"
            data-testid={`notification-icon-${trigger}`}
          />
        ) : (
          <Bell
            key={trigger}
            className="h-3.5 w-3.5 fill-status-needsInput text-status-needsInput"
            aria-hidden="true"
            data-testid={`notification-icon-${trigger}`}
          />
        ),
      )}
      {overflowCount > 0 && (
        <span
          className="rounded-full bg-status-needsInput/10 px-1 text-xs font-medium text-status-needsInput"
          data-testid="notification-overflow-chip"
        >
          +{overflowCount}
        </span>
      )}
    </div>
  )
}
