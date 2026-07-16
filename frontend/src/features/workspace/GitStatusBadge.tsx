/**
 * Git decoration badge (design.md §5.2a, AC-A5): a single uppercase letter
 * (M/U/D/R) — redundant-coded, letter differs per state, never color
 * alone. `D` additionally strikes through the row's filename (applied by
 * the caller, `FileExplorer.tsx`, not here) so the removal reads even in
 * grayscale.
 *
 * AC-A5-vs-shipped-shell note: design.md's AC-A5 assumes the Explorer
 * "sits on color.surface.dark, not canvas" and asks for its warning/
 * success/danger/muted pairings to be recomputed against a dark
 * background. T32 (which built the actual Workspace shell this panel
 * slots into) styled the Explorer's panel background as `bg-surface-soft`
 * (the light cream surface), not a dark one — and `MetadataBar.tsx`,
 * built in that same task, already applies `text-success-500`/
 * `text-danger-500` directly against that same `bg-surface-soft` with no
 * adjustment. Rather than invent a second, differently-computed color
 * pairing that would contradict the one already shipped one panel over
 * (coding-standards.md Non-negotiable: "one way to do a thing per
 * project"), this badge follows T32's established precedent and applies
 * the standard light-surface tokens. Flagged for ux-designer/reviewer to
 * confirm during T35's Phase 2 close-out review — if the Explorer's
 * background is later changed to a dark surface, this is the one file
 * that needs its color classes revisited.
 */
import { GIT_STATUS_COLOR_CLASS, GIT_STATUS_LABELS } from './fileTreeConstants'

export interface GitStatusBadgeProps {
  status: string
}

export function GitStatusBadge({ status }: GitStatusBadgeProps) {
  const label = GIT_STATUS_LABELS[status] ?? status
  const colorClass = GIT_STATUS_COLOR_CLASS[status] ?? 'text-muted'
  const isRenamed = status === 'R'

  return (
    <span
      className={`ml-1.5 shrink-0 rounded-xs px-1 text-xs font-medium ${colorClass} ${
        isRenamed ? 'bg-surface-cream-strong' : ''
      }`}
      title={label}
      aria-label={label}
      data-testid="git-status-badge"
      data-status={status}
    >
      {status}
    </span>
  )
}
