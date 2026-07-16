import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useTerminalHostReconciler } from './useTerminalHostReconciler'
import { acquireTerminalHost, __resetTerminalRegistryForTests } from './terminalHost'
import { MockTerminalInstance, resetXtermTestDoubles, stubObserverGlobals } from './testHelpers'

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

describe('useTerminalHostReconciler', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('does nothing while sessionIDs is null (query not yet successful)', () => {
    const a = acquireTerminalHost('sess-a')
    renderHook(() => useTerminalHostReconciler(null))

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(false)
  })

  it('does nothing on the first render even if a tracked session is absent from the initial list (no false "removed" on mount)', () => {
    const a = acquireTerminalHost('sess-a')
    renderHook(() => useTerminalHostReconciler(['sess-b']))

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(false)
  })

  it('disposes a session that disappears between renders', () => {
    const a = acquireTerminalHost('sess-a')
    const b = acquireTerminalHost('sess-b')

    const { rerender } = renderHook(({ ids }) => useTerminalHostReconciler(ids), {
      initialProps: { ids: ['sess-a', 'sess-b'] as string[] | null },
    })

    rerender({ ids: ['sess-a'] })

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(false)
    expect((b.term as unknown as MockTerminalInstance).disposed).toBe(true)
  })

  it('does NOT dispose a session that is merely temporarily absent from a null (loading/error) update', () => {
    const a = acquireTerminalHost('sess-a')

    const { rerender } = renderHook(({ ids }) => useTerminalHostReconciler(ids), {
      initialProps: { ids: ['sess-a'] as string[] | null },
    })

    // Query enters an error/loading state — sessionIDs becomes null, NOT
    // an empty array. Must never be misread as "sess-a ended".
    rerender({ ids: null })

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(false)
  })

  it('does not dispose sessions that remain present across renders', () => {
    const a = acquireTerminalHost('sess-a')

    const { rerender } = renderHook(({ ids }) => useTerminalHostReconciler(ids), {
      initialProps: { ids: ['sess-a'] as string[] | null },
    })
    rerender({ ids: ['sess-a'] })
    rerender({ ids: ['sess-a'] })

    expect((a.term as unknown as MockTerminalInstance).disposed).toBe(false)
  })
})
