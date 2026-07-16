import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useEditorTabs } from './useEditorTabs'
import { readFile, writeFile } from '../../lib/ipc'
import type { EditorAdapter, EditorModelHandle } from './editorAdapter'
import { EDITOR_RECENTLY_CHANGED_MS, EDITOR_WRITE_DEBOUNCE_MS } from './editorConstants'

vi.mock('../../lib/ipc', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
}))

/**
 * Fake `EditorAdapter` (the same "inject the boundary interface, no real
 * Monaco under happy-dom" pattern `editorAdapter.ts`'s own doc comment
 * documents). Tracks model content/dispose/setModel calls so tests can
 * assert against them directly instead of against real Monaco internals.
 */
function createFakeAdapter() {
  let modelSeq = 0
  const contentByModel = new Map<EditorModelHandle, string>()
  const disposedModels: EditorModelHandle[] = []
  const setModelCalls: (EditorModelHandle | null)[] = []

  const adapter: EditorAdapter = {
    mount: vi.fn().mockResolvedValue({}),
    createModel: vi.fn(async (_path: string, content: string) => {
      modelSeq += 1
      const handle = { id: modelSeq } as EditorModelHandle
      contentByModel.set(handle, content)
      return handle
    }),
    disposeModel: vi.fn((model: EditorModelHandle) => {
      disposedModels.push(model)
      contentByModel.delete(model)
    }),
    setModel: vi.fn((_instance, model) => {
      setModelCalls.push(model)
    }),
    getValue: vi.fn((model: EditorModelHandle) => contentByModel.get(model) ?? ''),
    onDidChangeContent: vi.fn(() => () => {}),
    onDidBlurEditorText: vi.fn(() => () => {}),
    focus: vi.fn(),
    triggerFind: vi.fn(),
    dispose: vi.fn(),
  }

  return {
    adapter,
    setModelContent(model: EditorModelHandle, content: string) {
      contentByModel.set(model, content)
    },
    disposedModels,
    setModelCalls,
  }
}

describe('useEditorTabs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(readFile).mockResolvedValue('hello world')
    vi.mocked(writeFile).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opening a file creates a tab and reads its content into a model', async () => {
    const { adapter } = createFakeAdapter()
    const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

    act(() => result.current.openFile('/repo/index.ts'))

    expect(result.current.tabs).toHaveLength(1)
    expect(result.current.tabs[0]).toMatchObject({ path: '/repo/index.ts', loadState: 'loading' })
    expect(result.current.activePath).toBe('/repo/index.ts')

    await waitFor(() => {
      expect(result.current.tabs[0].loadState).toBe('ready')
    })
    expect(readFile).toHaveBeenCalledWith('/repo/index.ts')
    expect(adapter.createModel).toHaveBeenCalledWith('/repo/index.ts', 'hello world', 'typescript')
  })

  it('opening an already-open file re-activates it instead of duplicating the tab', async () => {
    const { adapter } = createFakeAdapter()
    const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

    act(() => result.current.openFile('/repo/a.ts'))
    await waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))

    act(() => result.current.openFile('/repo/b.ts'))
    await waitFor(() => expect(result.current.tabs).toHaveLength(2))

    act(() => result.current.openFile('/repo/a.ts'))

    expect(result.current.tabs).toHaveLength(2)
    expect(result.current.activePath).toBe('/repo/a.ts')
    expect(readFile).toHaveBeenCalledTimes(2)
  })

  it('multiple files open correctly, each with its own model', async () => {
    const { adapter } = createFakeAdapter()
    vi.mocked(readFile).mockImplementation((path: string) => Promise.resolve(`content of ${path}`))
    const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

    act(() => result.current.openFile('/repo/a.ts'))
    act(() => result.current.openFile('/repo/b.ts'))
    act(() => result.current.openFile('/repo/c.ts'))

    await waitFor(() => {
      expect(result.current.tabs.every((t) => t.loadState === 'ready')).toBe(true)
    })

    expect(result.current.tabs.map((t) => t.path)).toEqual([
      '/repo/a.ts',
      '/repo/b.ts',
      '/repo/c.ts',
    ])
    expect(adapter.createModel).toHaveBeenCalledTimes(3)
    const models = result.current.tabs.map((t) => t.model)
    expect(new Set(models).size).toBe(3) // three distinct models
  })

  it('a read failure marks the tab errored, not crashed', async () => {
    const { adapter } = createFakeAdapter()
    vi.mocked(readFile).mockRejectedValueOnce(new Error('boom'))
    const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

    act(() => result.current.openFile('/repo/broken.ts'))

    await waitFor(() => expect(result.current.tabs[0].loadState).toBe('error'))
    expect(result.current.tabs[0].errorMessage).toBeTruthy()
  })

  it('a binary/NUL-containing file is marked unsupported, never handed to the adapter', async () => {
    const { adapter } = createFakeAdapter()
    vi.mocked(readFile).mockResolvedValueOnce(`abc${String.fromCharCode(0)}def`)
    const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

    act(() => result.current.openFile('/repo/binary.bin'))

    await waitFor(() => expect(result.current.tabs[0].loadState).toBe('unsupported'))
    expect(adapter.createModel).not.toHaveBeenCalled()
  })

  describe('write-to-disk debounce + recently-changed indicator', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('does not write immediately on a content-change notification — waits the debounce window', async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync() // let the readFile microtask resolve
      })
      await vi.waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))

      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      expect(writeFile).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS - 1)
      })
      expect(writeFile).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2)
      })
      expect(writeFile).toHaveBeenCalledTimes(1)
    })

    it('rapid successive edits reschedule the debounce — only one write fires', async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await vi.waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))

      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS - 50)
      })
      act(() => result.current.notifyContentChanged('/repo/a.ts')) // resets the timer
      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS - 50)
      })
      expect(writeFile).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60)
      })
      expect(writeFile).toHaveBeenCalledTimes(1)
    })

    it('the "recently changed" indicator appears after a write lands, then clears — not a persistent dirty flag', async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await vi.waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))

      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS)
      })
      // Let the writeFile() promise's .then() microtask flush.
      await act(async () => {
        await Promise.resolve()
      })
      expect(result.current.tabs.find((t) => t.path === '/repo/a.ts')?.recentlyChanged).toBe(true)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_RECENTLY_CHANGED_MS)
      })
      expect(result.current.tabs.find((t) => t.path === '/repo/a.ts')?.recentlyChanged).toBe(false)
    })

    it('flushPendingWrite performs the write immediately, cancelling the debounce timer', async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await vi.waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))

      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      act(() => result.current.flushPendingWrite('/repo/a.ts'))
      expect(writeFile).toHaveBeenCalledTimes(1)

      // The now-cancelled debounce timer must not fire a second write.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS + 100)
      })
      expect(writeFile).toHaveBeenCalledTimes(1)
    })

    it("activating a different tab flushes the previously-active tab's pending write", async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await act(async () => {
        result.current.openFile('/repo/b.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await vi.waitFor(() =>
        expect(result.current.tabs.every((t) => t.loadState === 'ready')).toBe(true),
      )

      // Active tab is now b.ts; simulate a pending edit on a.ts (as if the
      // user had it active a moment ago) by directly calling notify.
      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      act(() => result.current.activateTab('/repo/a.ts'))
      // activateTab flushes the PREVIOUSLY active tab (b.ts had nothing
      // pending) — a.ts's own pending write is untouched by activating it.
      expect(writeFile).not.toHaveBeenCalled()

      // Now switch away from a.ts (which has a pending write) to b.ts.
      act(() => result.current.activateTab('/repo/b.ts'))
      expect(writeFile).toHaveBeenCalledTimes(1)
      expect(writeFile).toHaveBeenCalledWith('/repo/a.ts', expect.any(String))
    })

    it('closing a tab flushes its pending write and disposes its model', async () => {
      const { adapter, disposedModels } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      await act(async () => {
        result.current.openFile('/repo/a.ts')
        await vi.runOnlyPendingTimersAsync()
      })
      await vi.waitFor(() => expect(result.current.tabs[0].loadState).toBe('ready'))
      const model = result.current.tabs[0].model!

      act(() => result.current.notifyContentChanged('/repo/a.ts'))
      act(() => result.current.closeTab('/repo/a.ts'))

      expect(writeFile).toHaveBeenCalledTimes(1)
      expect(disposedModels).toContain(model)
      expect(result.current.tabs).toHaveLength(0)
      expect(result.current.activePath).toBeNull()
    })

    it('closing the active tab activates a sensible neighbor, not just the first tab', async () => {
      const { adapter } = createFakeAdapter()
      const { result } = renderHook(() => useEditorTabs('sess-1', adapter))

      for (const path of ['/repo/a.ts', '/repo/b.ts', '/repo/c.ts']) {
        await act(async () => {
          result.current.openFile(path)
          await vi.runOnlyPendingTimersAsync()
        })
      }
      await vi.waitFor(() =>
        expect(result.current.tabs.every((t) => t.loadState === 'ready')).toBe(true),
      )

      // Active is c.ts (last opened). Closing it should fall back to b.ts.
      act(() => result.current.closeTab('/repo/c.ts'))
      expect(result.current.activePath).toBe('/repo/b.ts')
    })
  })
})
