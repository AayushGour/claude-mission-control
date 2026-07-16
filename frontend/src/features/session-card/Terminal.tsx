import { TerminalView } from '../../lib/terminal'

export interface TerminalProps {
  sessionID: string
}

/**
 * Embedded PTY terminal (design.md §2.1 item 9) — the card's card-styled
 * slot around the SHARED `lib/terminal` host (T32). The actual xterm.js
 * creation, `pty:data` wiring, off-screen throttle, and Escape-to-blur
 * keyboard-trap escape hatch (AC-B3) all live in `lib/terminal/terminalHost`
 * now (moved there, not duplicated, once `features/workspace`'s terminal
 * panel needed the exact same live instance — §9.2 "nothing ever forks
 * session state", design.md §5.2c). This component contributes only the
 * card's own container styling; see `lib/terminal/terminalHost.test.ts`
 * for the underlying data-flow/lifecycle tests.
 */
export function Terminal({ sessionID }: TerminalProps) {
  return (
    <TerminalView
      sessionID={sessionID}
      className="min-h-[132px] flex-1 overflow-hidden rounded-b-lg bg-dark-surface p-2"
    />
  )
}
