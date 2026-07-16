/**
 * Loading state for the session grid (design.md §3.4): a plausible-count
 * grid of skeleton cards rather than a spinner-only blank screen —
 * communicates "structured content incoming" and avoids layout jump when
 * real cards resolve.
 */
import { SKELETON_CARD_COUNT } from './constants'
import { SessionCardSkeleton } from './SessionCardSkeleton'

export function SessionGridSkeleton() {
  return (
    <div
      className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3"
      data-testid="session-grid-skeleton"
      aria-busy="true"
      aria-label="Loading sessions"
    >
      {Array.from({ length: SKELETON_CARD_COUNT }).map((_, index) => (
        <SessionCardSkeleton key={index} />
      ))}
    </div>
  )
}
