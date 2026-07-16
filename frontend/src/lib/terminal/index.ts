/**
 * lib/terminal — the single shared xterm.js/PTY-instance-per-session host
 * (T32), reused by `features/session-card` and `features/workspace` so a
 * session is never connected to two live terminal clients at once (§9.2).
 */
export { TerminalView, type TerminalViewProps } from './TerminalView'
export {
  acquireTerminalHost,
  releaseTerminalHost,
  disposeTerminalHost,
  __resetTerminalRegistryForTests,
  type TerminalHostEntry,
} from './terminalHost'
export { useTerminalHostReconciler } from './useTerminalHostReconciler'
export {
  TERMINAL_SCROLLBACK_LINES,
  TERMINAL_MIN_ROWS,
  OFFSCREEN_FLUSH_INTERVAL_MS,
} from './constants'
