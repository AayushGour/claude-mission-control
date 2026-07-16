/**
 * features/session-card — the 8-element session card (design.md §2) with
 * an embedded xterm.js terminal wired to `Session.Write` + `pty:data`
 * events, 5 status states, and the context-usage indicator.
 *
 * Delivered by T12 (task-board.md).
 */
export { SessionCard, type SessionCardProps } from './SessionCard'
export { Terminal, type TerminalProps } from './Terminal'
export { StatusIndicator, type StatusIndicatorProps } from './StatusIndicator'
export { NotificationCluster, type NotificationClusterProps } from './NotificationCluster'
export { OverflowMenu, type OverflowMenuProps, type MoveToGroupProps } from './OverflowMenu'
export {
  STATUS_META,
  getStatusMeta,
  type SessionStatus,
  type StatusMeta,
  NOTIFICATION_TRIGGERS,
  MAX_NOTIFICATION_ICONS,
} from './constants'
export {
  parseNotificationTriggers,
  triggerIconKind,
  primaryRingColorClass,
  type NotificationTrigger,
} from './notifications'
