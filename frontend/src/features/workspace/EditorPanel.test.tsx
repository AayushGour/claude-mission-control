import { useRef } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorPanel, type EditorPanelHandle } from './EditorPanel'
import { readFile, writeFile } from '../../lib/ipc'
import type { EditorAdapter, EditorInstanceHandle, EditorModelHandle } from './editorAdapter'
import { EDITOR_RECENTLY_CHANGED_MS, EDITOR_WRITE_DEBOUNCE_MS } from './editorConstants'

/**
 * Mocks Monaco at the exact boundary this task's own adapter draws
 * (`editorAdapter.ts`) — Monaco itself doesn't run under happy-dom (no
 * canvas/real layout), same "mock the heavy library at its boundary"
 * precedent T29/T30 (react-grid-layout) and T33 (@tanstack/react-virtual)
 * already established. `lib/ipc` is mocked per coding-standards.md (never
 * call a real bound method in a unit test).
 */
vi.mock('../../lib/ipc', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
}))

interface FakeModelState {
  content: string
  changeListeners: Set<() => void>
}

function createFakeAdapter() {
  let modelSeq = 0
  const modelState = new Map<EditorModelHandle, FakeModelState>()
  const mountedInstances: EditorInstanceHandle[] = []
  const setModelCalls: (EditorModelHandle | null)[] = []
  let blurCallback: (() => void) | null = null

  const adapter: EditorAdapter = {
    mount: vi.fn(async () => {
      const instance = { id: 'instance' } as EditorInstanceHandle
      mountedInstances.push(instance)
      return instance
    }),
    createModel: vi.fn(async (_path: string, content: string) => {
      modelSeq += 1
      const handle = { id: modelSeq } as EditorModelHandle
      modelState.set(handle, { content, changeListeners: new Set() })
      return handle
    }),
    disposeModel: vi.fn((model: EditorModelHandle) => {
      modelState.delete(model)
    }),
    setModel: vi.fn((_instance, model) => {
      setModelCalls.push(model)
    }),
    getValue: vi.fn((model: EditorModelHandle) => modelState.get(model)?.content ?? ''),
    onDidChangeContent: vi.fn((model: EditorModelHandle, cb: () => void) => {
      modelState.get(model)?.changeListeners.add(cb)
      return () => modelState.get(model)?.changeListeners.delete(cb)
    }),
    onDidBlurEditorText: vi.fn((_instance, cb: () => void) => {
      blurCallback = cb
      return () => {
        blurCallback = null
      }
    }),
    focus: vi.fn(),
    triggerFind: vi.fn(),
    dispose: vi.fn(),
  }

  return {
    adapter,
    mountedInstances,
    setModelCalls,
    /** Simulates the user actually typing — fires the model's registered
     * onDidChangeContent listener(s), exactly like Monaco would. */
    typeInModel(model: EditorModelHandle, newContent: string) {
      const state = modelState.get(model)
      if (!state) return
      state.content = newContent
      state.changeListeners.forEach((cb) => cb())
    },
    fireBlur() {
      blurCallback?.()
    },
  }
}

/** Harness exposing the imperative `openFile` handle, mirroring how
 * `Workspace.tsx` actually wires `FileExplorer`'s `onOpenFile` through a
 * ref (task-board.md T34 point 7's integration point). */
function Harness({ adapter }: { adapter: EditorAdapter }) {
  const ref = useRef<EditorPanelHandle | null>(null)
  return (
    <div>
      <button onClick={() => ref.current?.openFile('/repo/a.ts')}>open a</button>
      <button onClick={() => ref.current?.openFile('/repo/b.ts')}>open b</button>
      <EditorPanel ref={ref} sessionId="sess-1" adapter={adapter} />
    </div>
  )
}

describe('EditorPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(readFile).mockImplementation((path: string) => Promise.resolve(`content of ${path}`))
    vi.mocked(writeFile).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows the empty state with no files open', () => {
    const { adapter } = createFakeAdapter()
    render(<EditorPanel sessionId="sess-1" adapter={adapter} />)
    expect(screen.getByTestId('editor-empty-state')).toBeInTheDocument()
  })

  it('mounts exactly ONE shared editor instance regardless of how many files are opened', async () => {
    const { adapter, mountedInstances } = createFakeAdapter()
    const user = userEvent.setup()
    render(<Harness adapter={adapter} />)

    await user.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByTestId('monaco-container')).not.toHaveClass('invisible'))
    await user.click(screen.getByText('open b'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'b.ts' })).toBeInTheDocument())

    expect(adapter.mount).toHaveBeenCalledTimes(1)
    expect(mountedInstances).toHaveLength(1)
  })

  it('opening a file from the Explorer integration point (ref.openFile) creates and focuses the right tab', async () => {
    const { adapter } = createFakeAdapter()
    const user = userEvent.setup()
    render(<Harness adapter={adapter} />)

    await user.click(screen.getByText('open a'))

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'a.ts' })).toHaveAttribute('aria-selected', 'true')
    })
    expect(readFile).toHaveBeenCalledWith('/repo/a.ts')
  })

  it('multiple files open correctly as separate tabs', async () => {
    const { adapter } = createFakeAdapter()
    const user = userEvent.setup()
    render(<Harness adapter={adapter} />)

    await user.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'a.ts' })).toBeInTheDocument())
    await user.click(screen.getByText('open b'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'b.ts' })).toBeInTheDocument())

    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(screen.getByRole('tab', { name: 'b.ts' })).toHaveAttribute('aria-selected', 'true')
  })

  it('tab switching swaps the MODEL on the one shared instance, not the instance itself', async () => {
    const { adapter, setModelCalls, mountedInstances } = createFakeAdapter()
    const user = userEvent.setup()
    render(<Harness adapter={adapter} />)

    await user.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'a.ts' })).toBeInTheDocument())
    await user.click(screen.getByText('open b'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'b.ts' })).toBeInTheDocument())

    await user.click(screen.getByRole('tab', { name: 'a.ts' }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'a.ts' })).toHaveAttribute('aria-selected', 'true')
    })

    // Still exactly one mounted instance throughout every tab switch.
    expect(adapter.mount).toHaveBeenCalledTimes(1)
    expect(mountedInstances).toHaveLength(1)
    // setModel was called with at least 2 DISTINCT model handles over the
    // course of opening a, opening b, and switching back to a.
    const distinctModels = new Set(setModelCalls.filter(Boolean))
    expect(distinctModels.size).toBeGreaterThanOrEqual(2)
  })

  describe('write-to-disk + recently-changed indicator', () => {
    // Open the file and let it reach `loadState: 'ready'` under REAL
    // timers first (readFile/createModel are genuine Promise chains —
    // fake timers only fake macrotasks, but testing-library's `waitFor`
    // itself polls via `setTimeout`, which fake timers WOULD freeze) —
    // then switch to fake timers only for the debounce-timing assertions
    // themselves. Same "fake timers only for the timing-sensitive part"
    // shape `Workspace.test.tsx` (T32) already established.

    it('an edit debounces a writeFile call, which then shows the recently-changed indicator, which then clears', async () => {
      const { adapter, typeInModel } = createFakeAdapter()
      render(<Harness adapter={adapter} />)

      fireEvent.click(screen.getByText('open a'))
      await waitFor(() =>
        expect(screen.getByTestId('monaco-container')).not.toHaveClass('invisible'),
      )
      const model = await vi.mocked(adapter.createModel).mock.results[0].value

      vi.useFakeTimers()
      act(() => typeInModel(model, 'edited content'))
      expect(writeFile).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_WRITE_DEBOUNCE_MS)
      })
      expect(writeFile).toHaveBeenCalledWith('/repo/a.ts', 'edited content')
      expect(screen.getByTestId('editor-tab-recently-changed-/repo/a.ts')).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(EDITOR_RECENTLY_CHANGED_MS)
      })
      expect(screen.queryByTestId('editor-tab-recently-changed-/repo/a.ts')).not.toBeInTheDocument()
    })

    it('blurring the editor flushes a pending debounced write immediately', async () => {
      const { adapter, typeInModel, fireBlur } = createFakeAdapter()
      render(<Harness adapter={adapter} />)

      fireEvent.click(screen.getByText('open a'))
      await waitFor(() =>
        expect(screen.getByTestId('monaco-container')).not.toHaveClass('invisible'),
      )
      const model = await vi.mocked(adapter.createModel).mock.results[0].value

      vi.useFakeTimers()
      act(() => typeInModel(model, 'edited before blur'))
      expect(writeFile).not.toHaveBeenCalled()

      act(() => fireBlur())
      expect(writeFile).toHaveBeenCalledWith('/repo/a.ts', 'edited before blur')
    })
  })

  it('shows the error state when reading a file fails', async () => {
    const { adapter } = createFakeAdapter()
    vi.mocked(readFile).mockRejectedValueOnce(new Error('nope'))
    render(<Harness adapter={adapter} />)

    fireEvent.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByTestId('editor-error-state')).toBeInTheDocument())
  })

  it('shows the unsupported-file state for binary content, never mounting a model for it', async () => {
    const { adapter } = createFakeAdapter()
    vi.mocked(readFile).mockResolvedValueOnce(`bin${String.fromCharCode(0)}ary`)
    render(<Harness adapter={adapter} />)

    fireEvent.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByTestId('editor-unsupported-state')).toBeInTheDocument())
    expect(adapter.createModel).not.toHaveBeenCalled()
  })

  it('closing the only open tab returns to the empty state', async () => {
    const { adapter } = createFakeAdapter()
    render(<Harness adapter={adapter} />)

    fireEvent.click(screen.getByText('open a'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'a.ts' })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Close a.ts' }))
    expect(screen.getByTestId('editor-empty-state')).toBeInTheDocument()
  })
})
