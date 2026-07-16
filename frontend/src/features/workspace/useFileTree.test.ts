/**
 * Tests for the Explorer's stateful data layer (task-board.md T33).
 * Mocks `lib/ipc` per coding-standards.md — never calls a real bound
 * method. Covers the lazy-expand contract (watch/list only on demand),
 * unwatch-on-collapse/unmount, live-refresh via fsys:changed, and the
 * watch-cap "paused" state.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useFileTree } from './useFileTree'
import { listFiles, watchFiles, unwatchFiles, eventRegistry } from '../../lib/ipc'
import type { DirEntryDTO, FsysChangeDTO } from '../../lib/ipc'

vi.mock('../../lib/ipc', () => ({
  listFiles: vi.fn(),
  watchFiles: vi.fn(),
  unwatchFiles: vi.fn(),
  eventRegistry: {
    subscribeFsysChanged: vi.fn(),
  },
}))

const ROOT = '/Users/dev/project'
const SESSION_ID = 'sess-1'

function dirEntry(overrides: Partial<DirEntryDTO> & { name: string; isDir: boolean }): DirEntryDTO {
  return { path: `${ROOT}/${overrides.name}`, ...overrides }
}

let fsysHandler: ((change: FsysChangeDTO) => void) | undefined

beforeEach(() => {
  vi.clearAllMocks()
  fsysHandler = undefined
  vi.mocked(eventRegistry.subscribeFsysChanged).mockImplementation((_sessionId, handler) => {
    fsysHandler = handler
    return vi.fn()
  })
  vi.mocked(listFiles).mockResolvedValue([])
  vi.mocked(watchFiles).mockResolvedValue({ folder: ROOT, watching: true })
  vi.mocked(unwatchFiles).mockResolvedValue(undefined)
})

describe('useFileTree', () => {
  it('fetches and watches the root directory on mount, and only the root', async () => {
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))

    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    expect(listFiles).toHaveBeenCalledTimes(1)
    expect(listFiles).toHaveBeenCalledWith(ROOT)
    expect(watchFiles).toHaveBeenCalledTimes(1)
    expect(watchFiles).toHaveBeenCalledWith(ROOT)
  })

  it('lazy expand: does not call listFiles/watchFiles for a subdirectory until it is expanded', async () => {
    vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    // Only the root has been listed/watched so far — the nested "src"
    // directory has NOT triggered any IPC call yet (task-board.md T33
    // point 2: "never eager-walk the whole tree").
    expect(listFiles).toHaveBeenCalledTimes(1)
    expect(watchFiles).toHaveBeenCalledTimes(1)

    vi.mocked(listFiles).mockResolvedValueOnce([])
    act(() => result.current.expand(`${ROOT}/src`))

    await waitFor(() => expect(listFiles).toHaveBeenCalledWith(`${ROOT}/src`))
    expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`)
    expect(listFiles).toHaveBeenCalledTimes(2)
    expect(watchFiles).toHaveBeenCalledTimes(2)
  })

  it('calls unwatchFiles when a directory collapses', async () => {
    vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    vi.mocked(listFiles).mockResolvedValueOnce([])
    act(() => result.current.expand(`${ROOT}/src`))
    await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`))

    act(() => result.current.collapse(`${ROOT}/src`))
    expect(unwatchFiles).toHaveBeenCalledWith(`${ROOT}/src`)
  })

  it('never unwatches the root on its own collapse call (root is not collapsible)', async () => {
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    act(() => result.current.collapse(ROOT))
    expect(unwatchFiles).not.toHaveBeenCalled()
  })

  it('unwatches every currently-watched directory on unmount', async () => {
    vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
    const { result, unmount } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    vi.mocked(listFiles).mockResolvedValueOnce([])
    act(() => result.current.expand(`${ROOT}/src`))
    await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`))

    unmount()

    expect(unwatchFiles).toHaveBeenCalledWith(ROOT)
    expect(unwatchFiles).toHaveBeenCalledWith(`${ROOT}/src`)
  })

  it('live refresh: refetches a tracked directory when fsys:changed reports a (non-paused) change', async () => {
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))
    expect(listFiles).toHaveBeenCalledTimes(1)

    vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'new-file.ts', isDir: false })])
    act(() => fsysHandler?.({ folder: ROOT, paused: false }))

    await waitFor(() => expect(listFiles).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(result.current.rows.some((r) => r.kind === 'entry' && r.name === 'new-file.ts')).toBe(
        true,
      ),
    )
  })

  it('live refresh: ignores an event for a directory this instance is not tracking', async () => {
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))
    expect(listFiles).toHaveBeenCalledTimes(1)

    act(() => fsysHandler?.({ folder: '/some/other/dir', paused: false }))

    // No refetch triggered for an untracked directory.
    expect(listFiles).toHaveBeenCalledTimes(1)
  })

  it('watch-cap paused: marks the directory paused and stops treating it as watched, without refetching', async () => {
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))
    expect(listFiles).toHaveBeenCalledTimes(1)

    act(() => fsysHandler?.({ folder: ROOT, paused: true }))

    await waitFor(() => expect(result.current.rootState.paused).toBe(true))
    expect(result.current.rootState.watching).toBe(false)
    // A "paused" event is a watch-cap eviction notice, not a content
    // change — it must not trigger a refetch.
    expect(listFiles).toHaveBeenCalledTimes(1)
  })

  it('re-expanding after a paused eviction re-issues watchFiles to resume live updates', async () => {
    vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))

    vi.mocked(listFiles).mockResolvedValueOnce([])
    act(() => result.current.expand(`${ROOT}/src`))
    await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`))
    expect(watchFiles).toHaveBeenCalledTimes(2)

    act(() => fsysHandler?.({ folder: `${ROOT}/src`, paused: true }))
    await waitFor(() =>
      expect(
        result.current.rows.find((r) => r.kind === 'entry' && r.path === `${ROOT}/src`),
      ).toMatchObject({ paused: true }),
    )

    vi.mocked(listFiles).mockResolvedValueOnce([])
    act(() => result.current.collapse(`${ROOT}/src`))
    act(() => result.current.expand(`${ROOT}/src`))

    await waitFor(() => expect(watchFiles).toHaveBeenCalledTimes(3))
  })

  it('sets an error state when the root directory fails to list (folder became inaccessible)', async () => {
    vi.mocked(listFiles).mockReset().mockRejectedValue(new Error('no such directory'))
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))

    await waitFor(() => expect(result.current.rootState.status).toBe('error'))
    expect(result.current.rootState.errorMessage).toContain('no such directory')
  })

  it('setQuery updates the debounced filter used by rows (after the debounce window)', async () => {
    vi.mocked(listFiles).mockResolvedValueOnce([
      dirEntry({ name: 'auth.ts', isDir: false }),
      dirEntry({ name: 'readme.md', isDir: false }),
    ])
    const { result } = renderHook(() => useFileTree(SESSION_ID, ROOT))
    await waitFor(() => expect(result.current.rootState.status).toBe('loaded'))
    expect(result.current.rows).toHaveLength(2)

    act(() => result.current.setQuery('auth'))

    await waitFor(() => expect(result.current.isFiltering).toBe(true))
    await waitFor(() => {
      const names = result.current.rows.filter((r) => r.kind === 'entry').map((r) => r.name)
      expect(names).toEqual(['auth.ts'])
    })
  })
})
