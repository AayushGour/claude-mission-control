/**
 * Metadata / git / context bar (design.md §5.2d) — a single dense strip
 * across the bottom of the workspace: branch chip, git diff-stat, profile
 * chip, context usage, duration. Condenses card elements 4/5/6/8 into one
 * strip using the SAME data source (the same `Session` the card reads) and
 * the SAME `ContextBar` component/thresholds as the card (design.md: "never
 * a second competing visual convention for status/context").
 */
import { useEffect, useState } from 'react'
import { GitBranch } from 'lucide-react'
import type { SessionDTO } from '../../lib/ipc'
import { getGitDiffStat } from '../../lib/ipc'
import { ContextBar } from '../../components/ContextBar'
import { formatAbsoluteTime, formatDuration, formatRelativeTime } from '../../lib/format'
import { TIME_TICK_INTERVAL_MS } from '../session-card/constants'

export interface MetadataBarProps {
  session: SessionDTO
}

export function MetadataBar({ session }: MetadataBarProps) {
  const [diffStat, setDiffStat] = useState<{ added: number; removed: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    getGitDiffStat(session.folderPath)
      .then((stat) => {
        if (!cancelled) setDiffStat(stat)
      })
      .catch((err: unknown) => {
        // Best-effort only (design.md: git metadata degrades to "—", never
        // an error banner) — coding-standards.md: callbacks must not throw.
        console.error('workspace: failed to load diff stat', session.folderPath, err)
        if (!cancelled) setDiffStat(null)
      })
    return () => {
      cancelled = true
    }
  }, [session.folderPath])

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), TIME_TICK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [])

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-hairline bg-surface-soft px-3 py-1.5 text-sm"
      data-testid="workspace-metadata-bar"
    >
      <span
        className="flex shrink-0 items-center gap-1 font-mono text-body"
        data-testid="workspace-branch-chip"
      >
        <GitBranch className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
        {session.branch || '—'}
      </span>

      <span aria-hidden="true" className="text-muted">
        ·
      </span>

      <span className="shrink-0 font-mono text-xs" data-testid="workspace-diffstat">
        {diffStat && (diffStat.added > 0 || diffStat.removed > 0) ? (
          <>
            <span className="text-success-500">+{diffStat.added}</span>{' '}
            <span className="text-danger-500">-{diffStat.removed}</span>
          </>
        ) : (
          <span className="text-muted">—</span>
        )}
      </span>

      <span aria-hidden="true" className="text-muted">
        ·
      </span>

      <span
        className="flex shrink-0 items-center gap-1.5 text-body"
        data-testid="workspace-profile-chip"
      >
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-cream-strong text-xs font-medium text-ink"
          aria-hidden="true"
        >
          {session.profile.charAt(0).toUpperCase() || '?'}
        </span>
        {session.profile || 'Unknown profile'}
      </span>

      <span aria-hidden="true" className="text-muted">
        ·
      </span>

      <span className="min-w-[160px] max-w-[280px] flex-1">
        <ContextBar current={session.contextCurrent} max={session.contextMax} />
      </span>

      <span aria-hidden="true" className="text-muted">
        ·
      </span>

      <span
        className="shrink-0 whitespace-nowrap text-xs text-muted"
        aria-live="polite"
        data-testid="workspace-duration"
      >
        Started{' '}
        <span title={formatAbsoluteTime(session.launchTime)}>
          {formatRelativeTime(session.launchTime, now)}
        </span>{' '}
        · {formatDuration(now - session.launchTime)}
      </span>
    </div>
  )
}
