/**
 * Disposes a session's shared terminal host (real xterm/PTY teardown) the
 * moment its ID disappears from the live session list — the ONLY thing
 * that should ever trigger a real disposal (see `terminalHost.ts`'s file
 * doc comment). `acquireTerminalHost`/`releaseTerminalHost` are pure
 * refcounting; a host with zero active consumers just keeps running,
 * because "nothing currently displays this session's terminal" is a very
 * common, totally normal state — the session is scrolled off the
 * dashboard grid, or the user has a DIFFERENT session's workspace open
 * (design.md §5.0: expanding a workspace unmounts the entire dashboard
 * main region, not just the expanded card) — none of that means the
 * session is gone.
 *
 * Mount this ONCE, fed by the canonical live session list (the same
 * `useSessionsQuery` result the rest of the app treats as the single
 * source of truth, §9.2) — see `features/dashboard/Dashboard.tsx`.
 *
 * `sessionIDs` is `null` while the query has no confirmed-successful data
 * yet (initial load, or a refetch that's currently erroring) — passing
 * `null` skips reconciliation entirely rather than diffing against an
 * empty/stale array, which would otherwise misread "the query hasn't
 * resolved yet" as "every session just ended" and dispose every terminal
 * on a transient network hiccup.
 */
import { useEffect, useRef } from 'react'
import { disposeTerminalHost } from './terminalHost'

export function useTerminalHostReconciler(sessionIDs: readonly string[] | null): void {
  const previousRef = useRef<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (sessionIDs === null) return

    const current = new Set(sessionIDs)
    for (const id of previousRef.current) {
      if (!current.has(id)) disposeTerminalHost(id)
    }
    previousRef.current = current
  }, [sessionIDs])
}
