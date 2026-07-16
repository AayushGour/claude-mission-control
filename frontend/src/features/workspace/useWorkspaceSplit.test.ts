import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import {
  clampExplorerWidth,
  clampTerminalHeight,
  parseWorkspaceSplit,
  useWorkspaceSplit,
  DEFAULT_WORKSPACE_SPLIT,
} from './useWorkspaceSplit'
import { getWorkspaceSplit, setWorkspaceSplit } from '../../lib/ipc'

vi.mock('../../lib/ipc', () => ({
  getWorkspaceSplit: vi.fn(),
  setWorkspaceSplit: vi.fn().mockResolvedValue(undefined),
}))

describe('parseWorkspaceSplit', () => {
  it('returns null for an empty string (never persisted)', () => {
    expect(parseWorkspaceSplit('')).toBeNull()
  })

  it('parses a valid blob', () => {
    expect(parseWorkspaceSplit('{"explorerWidth":300,"terminalHeight":180}')).toEqual({
      explorerWidth: 300,
      terminalHeight: 180,
    })
  })

  it('returns null for malformed JSON rather than throwing', () => {
    expect(parseWorkspaceSplit('not json')).toBeNull()
  })

  it('returns null when the shape does not match (defensive against a future/older schema)', () => {
    expect(parseWorkspaceSplit('{"foo":1}')).toBeNull()
  })
})

describe('clampExplorerWidth', () => {
  it('clamps below the minimum up to MIN_EXPLORER_WIDTH_PX', () => {
    expect(clampExplorerWidth(10, 1000)).toBe(160)
  })

  it('clamps above the max down so the Editor keeps its own minimum width', () => {
    // totalWidth 500, MIN_EDITOR_WIDTH_PX=280 -> explorer max = 220
    expect(clampExplorerWidth(400, 500)).toBe(220)
  })

  it('passes through an in-range value unchanged', () => {
    expect(clampExplorerWidth(240, 1000)).toBe(240)
  })
})

describe('clampTerminalHeight', () => {
  it('clamps below the minimum up to MIN_TERMINAL_HEIGHT_PX', () => {
    expect(clampTerminalHeight(10, 1000, 160)).toBe(120)
  })

  it('clamps above the max down so the Editor row keeps its own minimum height', () => {
    expect(clampTerminalHeight(900, 1000, 160)).toBe(840)
  })

  it('passes through an in-range value unchanged', () => {
    expect(clampTerminalHeight(220, 1000, 160)).toBe(220)
  })
})

describe('useWorkspaceSplit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts with the built-in default before the persisted value loads', () => {
    vi.mocked(getWorkspaceSplit).mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useWorkspaceSplit('sess-1'))
    expect(result.current.split).toEqual(DEFAULT_WORKSPACE_SPLIT)
    expect(result.current.isLoaded).toBe(false)
  })

  it('loads the persisted split for the session', async () => {
    vi.mocked(getWorkspaceSplit).mockResolvedValue('{"explorerWidth":300,"terminalHeight":180}')
    const { result } = renderHook(() => useWorkspaceSplit('sess-1'))

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.split).toEqual({ explorerWidth: 300, terminalHeight: 180 })
    expect(getWorkspaceSplit).toHaveBeenCalledWith('sess-1')
  })

  it('falls back to the default when nothing has ever been persisted', async () => {
    vi.mocked(getWorkspaceSplit).mockResolvedValue('')
    const { result } = renderHook(() => useWorkspaceSplit('sess-1'))

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.split).toEqual(DEFAULT_WORKSPACE_SPLIT)
  })

  it('degrades to the default (not a thrown error) when the load rejects', async () => {
    vi.mocked(getWorkspaceSplit).mockRejectedValue(new Error('boom'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useWorkspaceSplit('sess-1'))

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.split).toEqual(DEFAULT_WORKSPACE_SPLIT)
    errorSpy.mockRestore()
  })

  it('commitSplit updates local state immediately and persists via setWorkspaceSplit', async () => {
    vi.mocked(getWorkspaceSplit).mockResolvedValue('')
    const { result } = renderHook(() => useWorkspaceSplit('sess-1'))
    await waitFor(() => expect(result.current.isLoaded).toBe(true))

    act(() => {
      result.current.commitSplit({ explorerWidth: 320, terminalHeight: 260 })
    })

    expect(result.current.split).toEqual({ explorerWidth: 320, terminalHeight: 260 })
    expect(setWorkspaceSplit).toHaveBeenCalledWith(
      'sess-1',
      JSON.stringify({ explorerWidth: 320, terminalHeight: 260 }),
    )
  })
})
