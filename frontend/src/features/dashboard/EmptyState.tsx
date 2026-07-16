/**
 * Shared empty-state panel (design.md §3.2) — one pattern reused for both
 * the "no sessions" and "no profiles" cases (Nielsen #4, one pattern per
 * thing), each supplying its own icon/copy/optional action.
 */
import type { LucideIcon } from 'lucide-react'

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  testId: string
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  testId,
}: EmptyStateProps) {
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 px-6 py-16 text-center"
      data-testid={testId}
    >
      <Icon className="h-8 w-8 text-muted" aria-hidden="true" />
      <h2 className="text-md font-medium text-ink">{title}</h2>
      <p className="max-w-sm text-sm text-muted">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 rounded-md bg-accent-600 px-4 py-2 text-sm font-medium text-white hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          data-testid="empty-state-action"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
