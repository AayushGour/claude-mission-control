import { useLayoutEffect, useRef } from 'react'
import { acquireTerminalHost, releaseTerminalHost } from './terminalHost'

export interface TerminalViewProps {
  sessionID: string
  /** Container styling — callers (card vs. workspace) each apply their own
   * surface treatment; the shared `hostEl` inside just fills whatever
   * space this wrapper gives it (`h-full w-full`, set in terminalHost.ts). */
  className?: string
}

/**
 * Renders the SHARED terminal host for `sessionID` into this component's
 * own wrapper element. The underlying xterm.js instance/PTY subscription
 * is NOT owned by this component — it's owned by `lib/terminal/terminalHost`
 * and merely reparented (a real DOM `appendChild`, never a remount) into
 * whichever consumer currently renders a `TerminalView` for that session.
 *
 * This is what lets `features/session-card`'s embedded terminal and
 * `features/workspace`'s expanded terminal panel be the exact same live
 * PTY/xterm instance (design.md §5.2c, §9.2 "nothing ever forks session
 * state") — swapping from one to the other never loses scrollback, never
 * re-subscribes to `pty:data` from scratch, and is never a second live
 * terminal client for the same session.
 */
export function TerminalView({ sessionID, className }: TerminalViewProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return

    const host = acquireTerminalHost(sessionID)
    wrapper.appendChild(host.hostEl)
    try {
      host.fitAddon.fit()
    } catch {
      // Not measurable yet (e.g. still mid-layout) — the host's own
      // ResizeObserver fits again once it is.
    }

    return () => {
      releaseTerminalHost(sessionID)
    }
    // sessionID is the only reactive value this effect reads; a consumer
    // is never re-pointed at a different session in place (mirrors the
    // one-terminal-per-session invariant, design.md §5.2c).
  }, [sessionID])

  return (
    <div
      ref={wrapperRef}
      role="group"
      aria-label="Embedded terminal"
      className={className}
      data-testid="session-terminal"
    />
  )
}
