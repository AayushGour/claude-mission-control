import { getContextBand } from '../lib/constants'
import { computeContextPercent, formatTokenCount } from '../lib/format'

export interface ContextBarProps {
  /** Current context tokens used (`SessionDTO.contextCurrent`). */
  current: number
  /** Context window size in tokens (`SessionDTO.contextMax`). */
  max: number
}

/** Band -> Tailwind fill class. Band *thresholds* come from `lib/constants`
 * (design.md §2.4) — this map only adds the presentation layer on top,
 * never re-derives the 60/80/93 breakpoints. */
const BAND_FILL_CLASS: Record<ReturnType<typeof getContextBand>, string> = {
  green: 'bg-context-green',
  yellow: 'bg-context-yellow',
  orange: 'bg-context-orange',
  red: 'bg-context-red',
}

/**
 * Context-usage indicator (design.md §2.4): horizontal bar (`radius-sm`,
 * 6px tall) + a numeric label that is always rendered alongside the bar
 * (color is reinforcement, never the sole signal — a11y AC-A2). At the
 * red band the label additionally goes `font-medium` so it stays legible
 * in grayscale/high-contrast modes (design.md §2.4 "Visual rendering").
 *
 * Lives in `components/` (shared, presentational-only, no IPC) rather
 * than `features/session-card/` because the Expanded Workspace's
 * metadata bar (Phase 2, design.md §5.2) reuses this exact same
 * data/threshold source — "never a second competing display convention".
 */
export function ContextBar({ current, max }: ContextBarProps) {
  const percent = computeContextPercent(current, max)
  const band = getContextBand(percent)
  const isRed = band === 'red'

  return (
    <div className="flex items-center gap-2" data-testid="context-bar" data-band={band}>
      <span className="shrink-0 text-xs text-muted">Context</span>
      <div
        className="h-[6px] flex-1 overflow-hidden rounded-sm bg-hairline"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Context usage ${percent}%`}
      >
        <div
          className={`h-full rounded-sm transition-[width] duration-motion-base ease-motion-base ${BAND_FILL_CLASS[band]}`}
          style={{ width: `${percent}%` }}
          data-testid="context-bar-fill"
        />
      </div>
      <span
        className={`shrink-0 whitespace-nowrap text-xs text-muted ${isRed ? 'font-medium' : ''}`}
        aria-live="polite"
        data-testid="context-bar-label"
      >
        {percent}% · {formatTokenCount(current)}/{formatTokenCount(max)}
      </span>
    </div>
  )
}
