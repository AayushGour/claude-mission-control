import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  acquireTerminalHost,
  releaseTerminalHost,
  disposeTerminalHost,
  __resetTerminalRegistryForTests,
} from './terminalHost'
import { MockTerminalInstance, resetXtermTestDoubles, stubObserverGlobals } from './testHelpers'

/**
 * Core continuity tests for the shared terminal-host registry (T32). This
 * is the single most important correctness bar for the workspace shell
 * (task-board.md T32): a session's live PTY/xterm instance must survive
 * being handed off between consumers (card <-> workspace) WITHOUT being
 * destroyed and recreated — that would lose scrollback and, worse, briefly
 * leave two consumers subscribed to the same session's `pty:data` if a
 * naive implementation double-created it. Disposal is always explicit
 * (`disposeTerminalHost`, driven by `useTerminalHostReconciler` in
 * production) — `releaseTerminalHost` only ever decrements a refcount, it
 * never tears anything down on its own, even at refCount 0 (see
 * `terminalHost.ts`'s file doc comment for why: design.md §5.0's
 * "expanding a workspace unmounts the ENTIRE dashboard main region" means
 * every OTHER still-running session's card goes to zero refs too, for as
 * long as the user stays in a different session's workspace — none of
 * them should lose scrollback for that).
 */

vi.mock('@xterm/xterm', async () => {
  const { MockTerminalInstance } = await import('./testHelpers')
  return { Terminal: MockTerminalInstance }
})

vi.mock('@xterm/addon-fit', async () => {
  const { MockFitAddonInstance } = await import('./testHelpers')
  return { FitAddon: MockFitAddonInstance }
})

vi.mock('../ipc', () => ({
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribePTYData: vi.fn(() => vi.fn()),
  },
}))

describe('terminalHost registry', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('creates exactly one xterm instance per session ID', () => {
    acquireTerminalHost('sess-1')
    expect(MockTerminalInstance.instances).toHaveLength(1)
  })

  it('returns the SAME entry (same xterm instance, same host element) on a second acquire for the same session', () => {
    const first = acquireTerminalHost('sess-1')
    const second = acquireTerminalHost('sess-1')

    expect(second.term).toBe(first.term)
    expect(second.hostEl).toBe(first.hostEl)
    expect(MockTerminalInstance.instances).toHaveLength(1)
  })

  it('re-parenting: appending hostEl into a new wrapper does not create a second xterm instance or lose prior output', () => {
    const entry = acquireTerminalHost('sess-1')
    entry.term.write('hello from the card\n')

    const cardWrapper = document.createElement('div')
    cardWrapper.appendChild(entry.hostEl)
    expect(cardWrapper.contains(entry.hostEl)).toBe(true)

    // Simulate the card->workspace swap: a different wrapper reparents the
    // SAME hostEl.
    const workspaceWrapper = document.createElement('div')
    workspaceWrapper.appendChild(entry.hostEl)

    expect(cardWrapper.contains(entry.hostEl)).toBe(false)
    expect(workspaceWrapper.contains(entry.hostEl)).toBe(true)
    expect(MockTerminalInstance.instances).toHaveLength(1)
    // The mock terminal's writeCalls record everything written since
    // creation — reparenting the DOM node never touched the instance, so
    // prior output is still there (scrollback continuity).
    expect((entry.term as unknown as MockTerminalInstance).writeCalls).toContain(
      'hello from the card\n',
    )
  })

  it('does NOT dispose the terminal when release is immediately followed by a re-acquire for the same session (the card<->workspace swap case)', () => {
    const entry = acquireTerminalHost('sess-1')

    // Card's TerminalView unmounts...
    releaseTerminalHost('sess-1')
    // ...and, within the same React commit, workspace's TerminalView mounts.
    const reacquired = acquireTerminalHost('sess-1')

    expect(reacquired.term).toBe(entry.term)
    expect((entry.term as unknown as MockTerminalInstance).disposed).toBe(false)
  })

  it('does NOT dispose the terminal even at zero refs with nothing re-acquiring it — only an explicit disposeTerminalHost tears it down', () => {
    const entry = acquireTerminalHost('sess-1')

    releaseTerminalHost('sess-1')

    // Still alive indefinitely — e.g. a different session's workspace is
    // open, so nothing currently displays this one, but it's still
    // running (design.md §5.0).
    expect((entry.term as unknown as MockTerminalInstance).disposed).toBe(false)

    // Re-acquiring later (e.g. the user comes back to the dashboard) still
    // returns the SAME instance, scrollback intact.
    const reacquired = acquireTerminalHost('sess-1')
    expect(reacquired.term).toBe(entry.term)
  })

  it('disposeTerminalHost tears down immediately regardless of refcount', () => {
    const entry = acquireTerminalHost('sess-1')
    acquireTerminalHost('sess-1') // refCount = 2

    disposeTerminalHost('sess-1')

    expect((entry.term as unknown as MockTerminalInstance).disposed).toBe(true)
  })

  it('disposeTerminalHost at zero refs tears down cleanly (the real "session ended" path)', () => {
    const entry = acquireTerminalHost('sess-1')
    releaseTerminalHost('sess-1')

    disposeTerminalHost('sess-1')

    expect((entry.term as unknown as MockTerminalInstance).disposed).toBe(true)
  })

  it('a fresh acquire after disposal creates a brand-new xterm instance', () => {
    acquireTerminalHost('sess-1')
    disposeTerminalHost('sess-1')
    expect(MockTerminalInstance.instances).toHaveLength(1)

    acquireTerminalHost('sess-1')
    expect(MockTerminalInstance.instances).toHaveLength(2)
  })

  it('__resetTerminalRegistryForTests disposes every tracked session regardless of refcount', () => {
    const a = acquireTerminalHost('sess-a')
    const b = acquireTerminalHost('sess-b')
    releaseTerminalHost('sess-b')

    __resetTerminalRegistryForTests()

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(true)
    expect((b.term as unknown as MockTerminalInstance).disposed).toBe(true)
  })

  it('two different session IDs never share a terminal instance', () => {
    const a = acquireTerminalHost('sess-a')
    const b = acquireTerminalHost('sess-b')

    expect(a.term).not.toBe(b.term)
    expect(a.hostEl).not.toBe(b.hostEl)
    expect(MockTerminalInstance.instances).toHaveLength(2)
  })
})
