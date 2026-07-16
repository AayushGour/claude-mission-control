/**
 * Shared time/number formatting helpers (design.md §2.1/§2.4). Pure
 * functions, no React/IPC — used by both `components/` (e.g. `ContextBar`,
 * shared with the Phase 2 Expanded Workspace metadata bar per design.md
 * §5.2) and `features/*` card chrome. Lives in `lib/` rather than a
 * feature folder so it isn't duplicated the second a second consumer
 * needs it (coding-standards.md DRY).
 */

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/**
 * "just now" / "12m ago" / "2h ago" / "3d ago" relative time (design.md
 * §2.1 item 5, launch timestamp). `nowMs` is injectable for deterministic
 * tests; defaults to the real clock.
 */
export function formatRelativeTime(timestampMs: number, nowMs: number = Date.now()): string {
  const deltaMs = Math.max(0, nowMs - timestampMs)
  if (deltaMs < MINUTE_MS) return 'just now'
  if (deltaMs < HOUR_MS) return `${Math.floor(deltaMs / MINUTE_MS)}m ago`
  if (deltaMs < DAY_MS) return `${Math.floor(deltaMs / HOUR_MS)}h ago`
  return `${Math.floor(deltaMs / DAY_MS)}d ago`
}

/**
 * Absolute timestamp for the relative-time tooltip (design.md §2.1 item 5
 * — "absolute on tooltip").
 */
export function formatAbsoluteTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString()
}

/**
 * "42m" / "1h 04m" active-duration display (design.md §2.1 item 6 — rolls
 * to hours, zero-padded minutes once there's an hour component).
 * `nowMs`/`launchTimeMs` are both unix-millisecond timestamps.
 */
export function formatDuration(durationMs: number): string {
  const totalMinutes = Math.max(0, Math.floor(durationMs / MINUTE_MS))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}

/**
 * "82.4K" / "128K" abbreviated token counts (design.md §2.4 context-bar
 * label, e.g. "82.4K / 128K"). Counts under 1000 render as-is.
 */
export function formatTokenCount(count: number): string {
  if (count < 1000) return String(Math.max(0, Math.round(count)))
  const thousands = count / 1000
  const rounded = Math.round(thousands * 10) / 10
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}K`
}

/**
 * Context-usage percentage (0–100), guarding divide-by-zero when `max`
 * hasn't been reported yet (design.md §2.4).
 */
export function computeContextPercent(current: number, max: number): number {
  if (max <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((current / max) * 100)))
}
