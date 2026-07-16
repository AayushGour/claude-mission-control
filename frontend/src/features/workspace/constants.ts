/**
 * features/workspace constants (design.md §5). No magic strings/numbers
 * inline anywhere else in this feature — coding-standards.md
 * Non-negotiables.
 */

/**
 * Card->workspace "grow" transition duration (design.md §5.2e: "motion.slow
 * (260ms ease-in-out)"). Mirrors `tailwind.config.js`'s `motion-slow`
 * `transitionDuration`/`transitionTimingFunction` tokens exactly (used via
 * the `duration-motion-slow`/`ease-motion-slow` Tailwind classes below) —
 * this numeric constant exists only for the one non-Tailwind-class use
 * (driving the JS-side enter/exit animation lifecycle), never a second,
 * independently-tunable value.
 */
export const WORKSPACE_TRANSITION_MS = 260

/** Split-pane default sizes in px, used until a session has ever persisted
 * its own split (design.md §5.2e's minimums + a reasonable starting
 * layout matching the §5.1 wireframe's proportions). */
export const DEFAULT_EXPLORER_WIDTH_PX = 240
export const DEFAULT_TERMINAL_HEIGHT_PX = 220

/** Split-pane hard clamps (design.md §5.2e: "hard clamp, not a squish into
 * unreadable content — consistent with the card's own minimum-size
 * philosophy"). */
export const MIN_EXPLORER_WIDTH_PX = 160
export const MIN_EDITOR_WIDTH_PX = 280
export const MIN_TERMINAL_HEIGHT_PX = 120

/** Minimum height reserved for the Editor row (tab strip + a few visible
 * lines) so dragging the horizontal splitter can never squeeze the editor
 * itself out of existence while still respecting `MIN_TERMINAL_HEIGHT_PX`. */
export const MIN_EDITOR_HEIGHT_PX = 160

/** Keyboard-resize step sizes (design.md §5.2e / §6.6 — "the exact same
 * keyboard-resize convention used for card resize", `space.4`/16px per
 * press, `space.16`/64px with Shift). */
export const RESIZE_STEP_PX = 16
export const RESIZE_STEP_LARGE_PX = 64
