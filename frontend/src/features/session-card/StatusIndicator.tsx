import { AlertTriangle } from 'lucide-react'
import { getStatusMeta } from './constants'

export interface StatusIndicatorProps {
  status: string
}

/**
 * Status dot/icon + text label (design.md §2.1 item 7, §2.2 state
 * machine). Redundant coding beyond color alone (a11y AC-A2):
 *  - the text label is always rendered next to the dot, never color-only;
 *  - `needs-input`/`crashed` additionally render a colored left border on
 *    the card (applied by the caller via `getStatusMeta(status).borderColorClass`);
 *  - `crashed` swaps the plain dot for a triangle-alert icon so it's
 *    distinguishable from `needs-input` by *shape*, not just hue, for
 *    colorblind users.
 * `data-status` (AC-D2) and `aria-live`/`aria-label` (AC-A4) expose the
 * state to assistive tech beyond a CSS class swap.
 *
 * `just-launched` is the one exception to "text label next to the dot":
 * design.md §2.2's state table places that status's label as a pill next
 * to the *title* instead (rendered by `SessionCard`), not in this
 * left-aligned slot — so only the dot renders here for that status, to
 * avoid the same text appearing twice on one card. The dot's `aria-label`
 * still carries the full status text for assistive tech either way.
 */
export function StatusIndicator({ status }: StatusIndicatorProps) {
  const meta = getStatusMeta(status)
  const showInlineLabel = status !== 'just-launched'

  return (
    <div
      className="flex min-w-0 shrink-0 items-center gap-1.5"
      data-status={status}
      data-testid="status-indicator"
      aria-live={meta.ariaLive}
      aria-label={`Session status: ${meta.label}`}
    >
      {meta.useAlertIcon ? (
        <AlertTriangle
          className="h-3.5 w-3.5 shrink-0 text-status-crashed"
          aria-hidden="true"
          data-testid="status-alert-icon"
        />
      ) : (
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotColorClass}`}
          aria-hidden="true"
          data-testid="status-dot"
        />
      )}
      {showInlineLabel && (
        <span className="whitespace-nowrap text-sm font-medium text-ink">{meta.label}</span>
      )}
    </div>
  )
}
