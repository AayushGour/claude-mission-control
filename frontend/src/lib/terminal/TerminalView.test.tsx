import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { TerminalView } from './TerminalView'
import { __resetTerminalRegistryForTests } from './terminalHost'
import { eventRegistry, writeToSession, resizeSession } from '../ipc'
import { OFFSCREEN_FLUSH_INTERVAL_MS, TERMINAL_SCROLLBACK_LINES } from './constants'
import {
  MockTerminalInstance,
  MockIntersectionObserver,
  MockResizeObserver,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from './testHelpers'

/**
 * Component-level tests for `TerminalView` — the consumer-facing half of
 * the shared terminal host (T32). Mocks `@xterm/xterm`/`@xterm/addon-fit`
 * (external rendering deps, no canvas under happy-dom) and the `lib/ipc`
 * seam per coding-standards.md ("never call real bound methods in unit
 * tests"). Most of these were ported 1:1 from the pre-T32
 * `features/session-card/Terminal.test.tsx` (same behavior, just now
 * exercised through the shared host instead of a component-owned effect).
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

describe('TerminalView', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('opens an xterm instance with a bounded scrollback', () => {
    render(<TerminalView sessionID="sess-1" />)
    expect(MockTerminalInstance.instances).toHaveLength(1)
    expect(MockTerminalInstance.instances[0].options.scrollback).toBe(TERMINAL_SCROLLBACK_LINES)
  })

  it('subscribes to pty:data for the given session ID', () => {
    render(<TerminalView sessionID="sess-42" />)
    expect(eventRegistry.subscribePTYData).toHaveBeenCalledWith('sess-42', expect.any(Function))
  })

  it('writes incoming PTY output to xterm immediately while visible', () => {
    render(<TerminalView sessionID="sess-1" />)
    const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
    handler('hello from the pty\n')
    expect(MockTerminalInstance.instances[0].writeCalls).toEqual(['hello from the pty\n'])
  })

  it('forwards user keystrokes to writeToSession', () => {
    render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]
    term.onDataHandler?.('ls -la\n')
    expect(writeToSession).toHaveBeenCalledWith('sess-1', 'ls -la\n')
  })

  it('logs, but does not throw, when writeToSession rejects', () => {
    vi.mocked(writeToSession).mockRejectedValueOnce(new Error('write failed'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]
    expect(() => term.onDataHandler?.('x')).not.toThrow()
    errorSpy.mockRestore()
  })

  it('coalesces PTY output while off-screen and flushes on the throttle interval', () => {
    vi.useFakeTimers()
    render(<TerminalView sessionID="sess-1" />)
    const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
    const term = MockTerminalInstance.instances[0]
    const observer = MockIntersectionObserver.instances[0]

    observer.trigger(false)
    handler('chunk-1 ')
    handler('chunk-2 ')
    expect(term.writeCalls).toEqual([])

    vi.advanceTimersByTime(OFFSCREEN_FLUSH_INTERVAL_MS)
    expect(term.writeCalls).toEqual(['chunk-1 chunk-2 '])
  })

  it('flushes immediately again once back on-screen', () => {
    vi.useFakeTimers()
    render(<TerminalView sessionID="sess-1" />)
    const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
    const term = MockTerminalInstance.instances[0]
    const observer = MockIntersectionObserver.instances[0]

    observer.trigger(false)
    handler('buffered ')
    expect(term.writeCalls).toEqual([])

    observer.trigger(true)
    expect(term.writeCalls).toEqual(['buffered '])

    handler('live')
    expect(term.writeCalls).toEqual(['buffered ', 'live'])
  })

  it('blurs and swallows Escape instead of forwarding it to the PTY (AC-B3)', () => {
    render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]
    const result = term.customKeyHandler?.({ type: 'keydown', key: 'Escape' } as KeyboardEvent)
    expect(result).toBe(false)
    expect(term.blurred).toBe(true)
  })

  it('lets non-Escape keys pass through to the PTY as normal', () => {
    render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]
    const result = term.customKeyHandler?.({ type: 'keydown', key: 'a' } as KeyboardEvent)
    expect(result).toBe(true)
  })

  it('calls resizeSession with the terminal cols/rows when the container resizes', () => {
    render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]
    const resizeObserver = MockResizeObserver.instances[0]

    resizeObserver.trigger()

    expect(resizeSession).toHaveBeenCalledWith('sess-1', term.cols, term.rows)
  })

  it('does NOT dispose xterm on unmount — disposal is always explicit (T32, useTerminalHostReconciler), never inferred from an unmount', () => {
    const { unmount } = render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]

    unmount()

    expect(term.disposed).toBe(false)
  })

  it('THE CRITICAL CASE: content written before an unmount+remount (simulating card->workspace expand) is still there after — scrollback survives, no second xterm client is created', () => {
    const first = render(<TerminalView sessionID="sess-1" />)
    const term = MockTerminalInstance.instances[0]

    const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
    handler('$ ls\nREADME.md\n')
    expect(term.writeCalls).toEqual(['$ ls\nREADME.md\n'])

    // Simulate the workspace swap: the card's TerminalView unmounts and,
    // in its place, a workspace TerminalView for the SAME session mounts.
    first.unmount()
    render(<TerminalView sessionID="sess-1" />)

    // Still exactly one xterm instance ever created for this session — not
    // a second live client subscribed to the same session's pty:data.
    expect(MockTerminalInstance.instances).toHaveLength(1)
    expect(eventRegistry.subscribePTYData).toHaveBeenCalledTimes(1)
    // Prior output survived the swap untouched (real scrollback continuity
    // — the mock's writeCalls array was never reset/recreated).
    expect(term.writeCalls).toEqual(['$ ls\nREADME.md\n'])
    expect(term.disposed).toBe(false)
  })
})
