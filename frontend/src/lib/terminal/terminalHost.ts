/**
 * Shared terminal-host registry (T32) — the single source of truth for a
 * session's live xterm.js instance + its `pty:data`/write wiring.
 *
 * WHY THIS EXISTS: design.md §5.2c and §9.2's "a Session is unique —
 * nothing ever forks session state" business rule both require that
 * expanding a session card into the full workspace reuses the exact same
 * live PTY/xterm.js instance the card was already using — never a second
 * xterm client subscribed to the same `pty:data:<id>` events (which would
 * duplicate output, duplicate input, and start with empty scrollback).
 * React components unmount/remount when a session moves from the
 * dashboard grid into the workspace layout (and back via "Back"), so the
 * xterm instance itself can't live inside either component's state — it's
 * lifted up into this module-level registry instead, keyed by session ID,
 * and REPARENTED (a real DOM `appendChild` of the same node, never a
 * second `term.open()` call) into whichever consumer currently wants to
 * display it. See `TerminalView.tsx` for the consumer-facing half.
 *
 * Disposal is ALWAYS EXPLICIT, never inferred from "nobody is currently
 * displaying it": `releaseTerminalHost` only ever decrements a refcount —
 * it never tears anything down on its own, even at refCount 0. Two real
 * scenarios both need a session's host to keep running with zero active
 * consumers: (1) the card->workspace (or reverse) swap unmounts the old
 * consumer and mounts the new one for the SAME session — a transient
 * zero-refs window that must never destroy the instance; (2) design.md
 * §5.0's "expanding a workspace swaps the ENTIRE dashboard main region"
 * unmounts EVERY OTHER session's card too, not just the expanded one —
 * those sessions are still running and must not lose scrollback just
 * because nothing currently renders them, for however long the user stays
 * in the other session's workspace. `disposeTerminalHost` is the only
 * thing that ever tears an instance down, and it's called from exactly
 * one place in production: `useTerminalHostReconciler`, when a session ID
 * genuinely disappears from the live session list (ended/removed) —
 * see that file for the reconciliation logic.
 */
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { eventRegistry, writeToSession, resizeSession } from '../ipc'
import {
  OFFSCREEN_FLUSH_INTERVAL_MS,
  TERMINAL_MIN_ROWS,
  TERMINAL_SCROLLBACK_LINES,
} from './constants'

export interface TerminalHostEntry {
  readonly sessionID: string
  readonly term: XTerm
  readonly fitAddon: FitAddon
  /**
   * The real DOM node xterm is attached to via `term.open(hostEl)`.
   * Consumers reparent this single node into whichever wrapper element is
   * currently displaying it (`wrapper.appendChild(hostEl)`) — a plain DOM
   * move, not a remount, so xterm's own rendering surface and scrollback
   * are untouched by the move.
   */
  readonly hostEl: HTMLDivElement
}

interface RegistryRecord {
  entry: TerminalHostEntry
  refCount: number
  teardown: () => void
}

const registry = new Map<string, RegistryRecord>()

function createRecord(sessionID: string): RegistryRecord {
  const hostEl = document.createElement('div')
  hostEl.className = 'h-full w-full'

  const term = new XTerm({
    scrollback: TERMINAL_SCROLLBACK_LINES,
    convertEol: true,
    fontFamily: '"SF Mono", "Cascadia Code", "JetBrains Mono", ui-monospace, monospace',
    fontSize: 13,
    rows: TERMINAL_MIN_ROWS,
    theme: {
      // design.md §1.1 dark-surface family — terminal is dark by
      // convention regardless of which surface (card or workspace) hosts
      // it, or the app's light canvas.
      background: '#181715',
      foreground: '#FAF9F5',
    },
  })
  const fitAddon = new FitAddon()
  term.loadAddon(fitAddon)
  term.open(hostEl)

  // AC-B3 (no keyboard trap): the terminal necessarily captures all
  // keystrokes while focused (that's what makes it a terminal), so
  // `Escape` is wired as the documented, discoverable way out — it blurs
  // the terminal instead of being forwarded to the PTY, handing focus back
  // to normal Tab flow.
  term.attachCustomKeyEventHandler((event) => {
    if (event.type === 'keydown' && event.key === 'Escape') {
      term.blur()
      return false
    }
    return true
  })

  try {
    fitAddon.fit()
  } catch {
    // hostEl isn't attached/measurable yet (created detached, before any
    // consumer has reparented it) — a consumer's own fit() call on mount,
    // or the ResizeObserver below, catches up once it is.
  }

  const dataDisposable = term.onData((input) => {
    writeToSession(sessionID, input).catch((err: unknown) => {
      // coding-standards.md: event-handler callbacks must not throw.
      console.error('lib/terminal: failed to write to session', sessionID, err)
    })
  })

  // Off-screen throttle bookkeeping (memory/perf mitigation, D3, ported
  // from the pre-T32 features/session-card/Terminal.tsx): incoming PTY
  // chunks are always queued in a buffer (no data is ever dropped — that
  // would break terminal fidelity); while hostEl is visible the buffer is
  // flushed to xterm immediately per chunk, while off-screen/unmounted
  // it's coalesced and flushed at most once per
  // OFFSCREEN_FLUSH_INTERVAL_MS.
  let isVisible = true
  let buffer = ''
  let flushTimer: ReturnType<typeof setInterval> | undefined

  const flush = () => {
    if (buffer.length === 0) return
    term.write(buffer)
    buffer = ''
  }
  const startFlushTimer = () => {
    if (flushTimer !== undefined) return
    flushTimer = setInterval(flush, OFFSCREEN_FLUSH_INTERVAL_MS)
  }
  const stopFlushTimer = () => {
    if (flushTimer === undefined) return
    clearInterval(flushTimer)
    flushTimer = undefined
  }

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1]
      isVisible = entry?.isIntersecting ?? true
      if (isVisible) {
        stopFlushTimer()
        flush()
      } else {
        startFlushTimer()
      }
    },
    { threshold: 0 },
  )
  intersectionObserver.observe(hostEl)

  const unsubscribePTYData = eventRegistry.subscribePTYData(sessionID, (data) => {
    buffer += data
    if (isVisible) flush()
  })

  const resizeObserver = new ResizeObserver(() => {
    try {
      fitAddon.fit()
    } catch {
      return
    }
    resizeSession(sessionID, term.cols, term.rows).catch((err: unknown) => {
      console.error('lib/terminal: failed to resize session', sessionID, err)
    })
  })
  resizeObserver.observe(hostEl)

  const teardown = () => {
    unsubscribePTYData()
    dataDisposable.dispose()
    intersectionObserver.disconnect()
    resizeObserver.disconnect()
    stopFlushTimer()
    term.dispose()
    hostEl.remove()
  }

  return {
    entry: { sessionID, term, fitAddon, hostEl },
    refCount: 0,
    teardown,
  }
}

/**
 * Get-or-create the persistent terminal host for `sessionID` and mark it
 * as having one more active consumer. Callers MUST pair this with
 * `releaseTerminalHost` in their own cleanup (see `TerminalView`) — this
 * module never guesses when a consumer is "done" on its own, and
 * `releaseTerminalHost` never disposes anything by itself either (see the
 * file doc comment) — a host with zero active consumers simply keeps
 * running, buffering PTY output, until something explicitly disposes it.
 */
export function acquireTerminalHost(sessionID: string): TerminalHostEntry {
  let record = registry.get(sessionID)
  if (!record) {
    record = createRecord(sessionID)
    registry.set(sessionID, record)
  }
  record.refCount += 1
  return record.entry
}

/**
 * Release a previously-acquired terminal host — decrements the refcount
 * only. NEVER tears anything down, even at refCount 0 (see the file doc
 * comment for why: a card<->workspace swap, or ANY other session's card
 * being unmounted while a different session's workspace is open, both
 * pass through zero-refs transiently or for extended periods without the
 * session actually being gone).
 */
export function releaseTerminalHost(sessionID: string): void {
  const record = registry.get(sessionID)
  if (!record) return
  record.refCount = Math.max(0, record.refCount - 1)
}

/**
 * Dispose `sessionID`'s terminal host immediately, regardless of refcount
 * — the ONLY thing that ever tears an xterm instance/PTY subscription
 * down. Call this exactly when a session is confirmed gone (removed from
 * the live session list), never merely because it's unmounted/off-screen
 * — see `useTerminalHostReconciler`, the sole production caller.
 */
export function disposeTerminalHost(sessionID: string): void {
  const record = registry.get(sessionID)
  if (!record) return
  record.teardown()
  registry.delete(sessionID)
}

/**
 * Test-only: reset the entire registry, disposing everything immediately
 * regardless of refcount. Call from `beforeEach`/`afterEach` in any test
 * that mounts a `TerminalView` (directly or via `SessionCard`/workspace).
 */
export function __resetTerminalRegistryForTests(): void {
  for (const sessionID of Array.from(registry.keys())) {
    disposeTerminalHost(sessionID)
  }
}
