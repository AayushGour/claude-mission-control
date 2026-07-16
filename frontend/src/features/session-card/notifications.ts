import { NOTIFICATION_TRIGGERS, NOTIFICATION_RING_PRIORITY } from './constants'

export type NotificationTrigger = (typeof NOTIFICATION_TRIGGERS)[keyof typeof NOTIFICATION_TRIGGERS]

const VALID_TRIGGERS: ReadonlySet<string> = new Set(Object.values(NOTIFICATION_TRIGGERS))

/**
 * Parse `SessionDTO.notificationState`'s comma-separated trigger-key wire
 * format (see constants.ts's doc comment for the contract) into a
 * de-duplicated, order-preserving list of known trigger keys. Unknown or
 * malformed tokens are dropped defensively rather than crashing the card
 * on an unexpected backend value.
 */
export function parseNotificationTriggers(notificationState: string): NotificationTrigger[] {
  if (!notificationState) return []
  const seen = new Set<string>()
  const result: NotificationTrigger[] = []
  for (const raw of notificationState.split(',')) {
    const token = raw.trim()
    if (token && VALID_TRIGGERS.has(token) && !seen.has(token)) {
      seen.add(token)
      result.push(token as NotificationTrigger)
    }
  }
  return result
}

/**
 * Bell vs bolt icon classification (design.md §2.3: "bell = needs-input/
 * finished/crash notification pending; bolt = context-nearing-limit").
 */
export function triggerIconKind(trigger: NotificationTrigger): 'bell' | 'bolt' {
  return trigger === NOTIFICATION_TRIGGERS.CONTEXT_LIMIT ? 'bolt' : 'bell'
}

/**
 * The highest-priority trigger's ring color class, or `undefined` when
 * there's nothing to ring (design.md §3.3 notification highlight state).
 */
export function primaryRingColorClass(triggers: NotificationTrigger[]): string | undefined {
  if (triggers.length === 0) return undefined
  const triggerSet = new Set<string>(triggers)
  const match = NOTIFICATION_RING_PRIORITY.find((entry) => triggerSet.has(entry.trigger))
  return match?.ringColorClass
}
