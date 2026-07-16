/**
 * Workspace header (design.md §5.1/§5.2e): "← Back" (sole navigation-back
 * control — deliberately not duplicated as a second icon-only "collapse"
 * button, Nielsen #4), title + folder path, status pill (reuses
 * `StatusIndicator` exactly, same component as the card), trailing
 * overflow `⋯` (reuses the SAME `OverflowMenu` component as the card
 * footer — "one overflow-menu implementation for both surfaces, not two").
 */
import { ChevronLeft } from 'lucide-react'
import type { SessionDTO } from '../../lib/ipc'
import { StatusIndicator } from '../session-card/StatusIndicator'
import { OverflowMenu } from '../session-card/OverflowMenu'

export interface WorkspaceHeaderProps {
  session: SessionDTO
  onBack: () => void
}

/** design.md Assumption #5 fallback — mirrors SessionCard's own
 * displayTitle so a workspace never renders a blank title either. */
function displayTitle(session: SessionDTO): string {
  if (session.title.trim().length > 0) return session.title
  const base = session.folderPath.split('/').filter(Boolean).pop() ?? session.folderPath
  return `Untitled session — ${base}`
}

export function WorkspaceHeader({ session, onBack }: WorkspaceHeaderProps) {
  return (
    <header
      className="flex items-center gap-3 border-b border-hairline bg-surface-card px-4 py-2"
      data-testid="workspace-header"
    >
      <button
        type="button"
        className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-body hover:bg-surface-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        onClick={onBack}
        data-testid="workspace-back-button"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>

      <div className="min-w-0 flex-1">
        <h1
          className="truncate text-md font-medium text-ink"
          title={displayTitle(session)}
          data-testid="workspace-title"
        >
          {displayTitle(session)}
        </h1>
        <div
          dir="rtl"
          className="truncate text-left font-mono text-xs text-muted"
          title={session.folderPath}
          data-testid="workspace-folder-path"
        >
          {session.folderPath}
        </div>
      </div>

      <StatusIndicator status={session.status} />

      <OverflowMenu folderPath={session.folderPath} branch={session.branch} />
    </header>
  )
}
