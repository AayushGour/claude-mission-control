/**
 * Session Card feature-local constants (design.md §2). Global/shared
 * constants (context-usage thresholds, IPC event names) already live in
 * `lib/constants.ts` / `lib/ipc/events.ts` and are imported where needed
 * rather than redeclared here (coding-standards.md Non-negotiables — no
 * magic strings/numbers, single source per literal).
 */

/** SessionDTO.status's known values (internal/config.SessionStatus,
 * design.md §2.2). Kept as a local literal union rather than importing a
 * generated type — `SessionDTO.status` itself is `string` on the wire
 * (see lib/ipc/session.ts), so callers go through `getStatusMeta()` below
 * which safely falls back for anything unrecognized. */
export type SessionStatus = 'just-launched' | 'running' | 'needs-input' | 'finished' | 'crashed'

export interface StatusMeta {
  label: string
  /** Tailwind class for the status dot/icon fill. */
  dotColorClass: string
  /** Tailwind class for the redundant left-border coding (§2.2 — only
   * needs-input/crashed get a visible border; others stay transparent so
   * the card's width never shifts on a status change). */
  borderColorClass: string
  /** Crashed uses a triangle-alert icon instead of a plain dot — a11y
   * AC-A2 redundant *shape* coding (crash vs needs-input), not color alone. */
  useAlertIcon: boolean
  /** AC-A4: crash/needs-input are time-sensitive, so their live region is
   * assertive; everything else is polite. */
  ariaLive: 'polite' | 'assertive'
}

/** design.md §2.2 status state-machine table, transcribed 1:1. */
export const STATUS_META: Record<SessionStatus, StatusMeta> = {
  'just-launched': {
    label: 'Just Launched',
    dotColorClass: 'bg-status-justLaunched',
    borderColorClass: 'border-transparent',
    useAlertIcon: false,
    ariaLive: 'polite',
  },
  running: {
    label: 'Running',
    dotColorClass: 'bg-status-running',
    borderColorClass: 'border-transparent',
    useAlertIcon: false,
    ariaLive: 'polite',
  },
  'needs-input': {
    label: 'Needs Input',
    dotColorClass: 'bg-status-needsInput',
    borderColorClass: 'border-status-needsInput',
    useAlertIcon: false,
    ariaLive: 'assertive',
  },
  finished: {
    label: 'Finished',
    dotColorClass: 'bg-status-finished',
    borderColorClass: 'border-transparent',
    useAlertIcon: false,
    ariaLive: 'polite',
  },
  crashed: {
    label: 'Crashed',
    dotColorClass: 'bg-status-crashed',
    borderColorClass: 'border-status-crashed',
    useAlertIcon: true,
    ariaLive: 'assertive',
  },
}

/** Defensive fallback for a status string CMC doesn't recognize (e.g. a
 * future backend enum value not yet known to the frontend) — the card
 * must never crash or render blank on an unexpected value. */
const FALLBACK_STATUS_META: StatusMeta = STATUS_META.running

/** Look up a status's display metadata, falling back safely for any
 * value outside the known `SessionStatus` union. */
export function getStatusMeta(status: string): StatusMeta {
  return STATUS_META[status as SessionStatus] ?? FALLBACK_STATUS_META
}

/** Live-tick interval for relative-timestamp/active-duration re-renders
 * (design.md §2.1 item 6 — "updates every 30s, not every second, avoids
 * needless re-render/flicker per perf budget"). */
export const TIME_TICK_INTERVAL_MS = 30_000

// Terminal-specific constants (scrollback bound, min rows, off-screen
// flush interval) moved to `lib/terminal/constants.ts` (T32) — the
// embedded terminal itself is now a shared `lib/terminal` concern (reused
// by `features/workspace`), not session-card-local. Import from
// `lib/terminal` instead of here.

/** Notification trigger keys (session-scoped subset of design.md
 * §10.12/§2.3's triggers — profile-nearing-limit is profile-scoped and
 * surfaces on the Profile bar instead, per §2.3).
 *
 * Wire contract (frontend decision, see project-context.md): the backend
 * `SessionDTO.notificationState` field is a comma-separated list of these
 * keys (e.g. "needs-input,context-limit"); an empty string means no
 * pending notification. Phase 1 excludes the notification-trigger system
 * itself (task-board.md) — the backend currently always sends "" — so
 * this contract is defined here for the card to build against and should
 * be revisited by whichever task implements real triggers (Phase 3). */
export const NOTIFICATION_TRIGGERS = {
  NEEDS_INPUT: 'needs-input',
  FINISHED: 'finished',
  CRASHED: 'crashed',
  CONTEXT_LIMIT: 'context-limit',
} as const

/** Max distinct notification icons shown before collapsing into a "+N"
 * overflow chip (design.md §2.3). */
export const MAX_NOTIFICATION_ICONS = 2

/** Notification-ring color class per triggering state, highest priority
 * first (design.md §3.3 — "ring uses the triggering state's color").
 * `crashed` and `needs-input` are the two truly urgent triggers; a
 * context-limit warning is next; a finished-only notification gets the
 * lowest-emphasis neutral ring. */
export const NOTIFICATION_RING_PRIORITY: ReadonlyArray<{
  trigger: string
  ringColorClass: string
}> = [
  { trigger: NOTIFICATION_TRIGGERS.CRASHED, ringColorClass: 'ring-status-crashed' },
  { trigger: NOTIFICATION_TRIGGERS.NEEDS_INPUT, ringColorClass: 'ring-status-needsInput' },
  { trigger: NOTIFICATION_TRIGGERS.CONTEXT_LIMIT, ringColorClass: 'ring-context-orange' },
  { trigger: NOTIFICATION_TRIGGERS.FINISHED, ringColorClass: 'ring-status-finished' },
]
