/**
 * Context-usage thresholds — UX decision from design.md §2.4
 * These thresholds determine the context-usage indicator color bands
 * on session cards and define when notifications fire.
 *
 * Used by: SessionCard context-usage indicator, notification system,
 * and any component that needs to classify context usage.
 *
 * NEVER inline these values in component files — import from here only.
 */

export const CONTEXT_THRESHOLDS = {
  /**
   * Green band: 0–59% — plenty of headroom, no action needed.
   */
  GREEN: { min: 0, max: 59 },

  /**
   * Yellow band: 60–79% — worth noticing; start wrapping up a sub-task,
   * but no urgency.
   */
  YELLOW: { min: 60, max: 79 },

  /**
   * Orange band: 80–92% — actionable warning; user should plan a context
   * reset/compaction/new-session soon. First notification fires at 80%.
   */
  ORANGE: { min: 80, max: 92 },

  /**
   * Red band: 93–100% — critical; session may truncate/compact imminently.
   * Notification re-fires once (not continuously) if user dismissed orange
   * warning and usage kept climbing.
   */
  RED: { min: 93, max: 100 },
} as const

/**
 * Determine context-usage band from a percentage (0–100).
 * Used to select the appropriate color and notification logic.
 */
export function getContextBand(percentUsed: number): 'green' | 'yellow' | 'orange' | 'red' {
  if (percentUsed >= CONTEXT_THRESHOLDS.RED.min) return 'red'
  if (percentUsed >= CONTEXT_THRESHOLDS.ORANGE.min) return 'orange'
  if (percentUsed >= CONTEXT_THRESHOLDS.YELLOW.min) return 'yellow'
  return 'green'
}
