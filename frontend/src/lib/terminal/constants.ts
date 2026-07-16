/**
 * Shared terminal-host constants (`lib/terminal`). The single xterm.js/PTY
 * instance per session lives here (T32) — reused by both
 * `features/session-card` (the card's embedded terminal) and
 * `features/workspace` (the expanded workspace's terminal split-pane) so
 * a session is never connected to two live xterm clients at once (§9.2
 * business rule: "nothing ever forks session state"). Moved out of
 * `features/session-card/constants.ts` (T12) now that a second feature
 * depends on them — coding-standards.md DRY: single source once a real
 * second consumer exists.
 */

/** Bounded xterm.js scrollback (memory mitigation, project-context
 * Constraints D3 — caps buffer growth regardless of session lifetime). */
export const TERMINAL_SCROLLBACK_LINES = 2000

/** Minimum visible terminal rows at default (card) size (design.md §2.1
 * item 9). The workspace's terminal panel (design.md §5.2c) gets
 * materially more room by default but is never initialized below this
 * floor either — one shared xterm config, not a second one per surface. */
export const TERMINAL_MIN_ROWS = 6

/** While a terminal host's element is scrolled off-screen (dashboard grid)
 * or not currently mounted anywhere (mid card<->workspace transition),
 * buffered PTY output is flushed at this reduced cadence instead of
 * per-chunk (memory/perf mitigation, D3). A visible/mounted consumer
 * flushes immediately, per chunk. */
export const OFFSCREEN_FLUSH_INTERVAL_MS = 1000
