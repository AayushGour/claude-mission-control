/**
 * Skeleton card placeholder (design.md §3.4) — shown while the initial
 * `listSessions()` query is in flight, instead of a blank spinner screen.
 * `motion-reduce:animate-none` respects `prefers-reduced-motion` (AC-B6).
 */
export function SessionCardSkeleton() {
  return (
    <div
      className="h-64 min-w-[320px] animate-pulse rounded-lg border border-hairline bg-surface-card motion-reduce:animate-none"
      data-testid="session-card-skeleton"
      aria-hidden="true"
    />
  )
}
