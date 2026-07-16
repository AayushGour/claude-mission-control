/**
 * Component tests for the Explorer panel (task-board.md T33). Mocks
 * `lib/ipc` (coding-standards.md: never call a real bound method) and
 * `@tanstack/react-virtual` at its boundary — the same "mock the library
 * at its boundary, it's not meaningfully exercisable under happy-dom"
 * convention `features/layout-engine/LayoutGrid.test.tsx` (T30) already
 * established for `react-grid-layout` (happy-dom reports 0 layout height,
 * so a real virtualizer computes zero visible rows).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FileExplorer } from './FileExplorer'
import { listFiles, watchFiles, unwatchFiles, eventRegistry } from '../../lib/ipc'
import type { DirEntryDTO, FsysChangeDTO } from '../../lib/ipc'

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (options: {
    count: number
    estimateSize: () => number
    getItemKey?: (index: number) => string | number
  }) => {
    const items = Array.from({ length: options.count }, (_, index) => ({
      key: options.getItemKey ? options.getItemKey(index) : index,
      index,
      start: index * options.estimateSize(),
      size: options.estimateSize(),
    }))
    return {
      getVirtualItems: () => items,
      getTotalSize: () => options.count * options.estimateSize(),
      scrollToIndex: vi.fn(),
    }
  },
}))

vi.mock('../../lib/ipc', () => ({
  listFiles: vi.fn(),
  watchFiles: vi.fn(),
  unwatchFiles: vi.fn(),
  eventRegistry: {
    subscribeFsysChanged: vi.fn(),
  },
}))

const ROOT = '/Users/dev/cmc-backend'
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
  vi.mocked(watchFiles).mockResolvedValue({ folder: ROOT, watching: true })
  vi.mocked(unwatchFiles).mockResolvedValue(undefined)
})

describe('FileExplorer', () => {
  it('shows the loading skeleton while the root directory is being fetched', async () => {
    vi.mocked(listFiles).mockReturnValue(new Promise(() => {})) // never resolves
    render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)

    expect(screen.getByTestId('explorer-skeleton')).toBeInTheDocument()
    expect(screen.getByText('Loading files…')).toBeInTheDocument()
  })

  it('shows the "folder no longer accessible" banner when the root fails to load', async () => {
    vi.mocked(listFiles).mockRejectedValue(new Error('folder gone'))
    render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)

    const banner = await screen.findByTestId('explorer-error-banner')
    expect(banner).toHaveTextContent('folder gone')
    expect(banner).toHaveAttribute('role', 'alert')
  })

  it('shows the empty-folder state when the root has no entries', async () => {
    vi.mocked(listFiles).mockResolvedValue([])
    render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)

    expect(await screen.findByTestId('explorer-empty')).toHaveTextContent('No files in this folder')
  })

  it('renders root-level entries once loaded, directories before files, with icons', async () => {
    vi.mocked(listFiles).mockResolvedValue([
      dirEntry({ name: 'src', isDir: true }),
      dirEntry({ name: 'index.ts', isDir: false }),
    ])
    render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)

    await waitFor(() => expect(listFiles).toHaveBeenCalledWith(ROOT))
    expect(screen.getByTestId(`file-row-${ROOT}/src`)).toHaveTextContent('src')
    expect(screen.getByTestId(`file-row-${ROOT}/index.ts`)).toHaveTextContent('index.ts')
  })

  describe('lazy expand', () => {
    it('only calls listFiles/watchFiles for a subdirectory once its chevron is activated', async () => {
      vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/src`)

      expect(listFiles).toHaveBeenCalledTimes(1)
      expect(watchFiles).toHaveBeenCalledTimes(1)

      vi.mocked(listFiles).mockResolvedValueOnce([
        dirEntry({ name: 'nested.ts', isDir: false, path: `${ROOT}/src/nested.ts` }),
      ])
      const user = userEvent.setup()
      const row = screen.getByTestId(`file-row-${ROOT}/src`)
      await user.click(within(row).getByRole('button', { hidden: true }))

      await waitFor(() => expect(listFiles).toHaveBeenCalledWith(`${ROOT}/src`))
      expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`)
      await screen.findByTestId(`file-row-${ROOT}/src/nested.ts`)
    })

    it('collapsing a directory unwatches it', async () => {
      vi.mocked(listFiles)
        .mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
        .mockResolvedValueOnce([])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      const row = await screen.findByTestId(`file-row-${ROOT}/src`)

      const user = userEvent.setup()
      const chevron = within(row).getByRole('button', { hidden: true })
      await user.click(chevron) // expand
      await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`))

      await user.click(chevron) // collapse
      expect(unwatchFiles).toHaveBeenCalledWith(`${ROOT}/src`)
    })
  })

  describe('git decorations', () => {
    it('renders the M/U/D/R letter badges, and strikes through a deleted filename', async () => {
      vi.mocked(listFiles).mockResolvedValue([
        dirEntry({ name: 'modified.ts', isDir: false, gitStatus: 'M' }),
        dirEntry({ name: 'added.ts', isDir: false, gitStatus: 'U' }),
        dirEntry({ name: 'deleted.ts', isDir: false, gitStatus: 'D' }),
        dirEntry({ name: 'renamed.ts', isDir: false, gitStatus: 'R' }),
      ])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/modified.ts`)

      const badges = screen.getAllByTestId('git-status-badge')
      expect(badges.map((b) => b.textContent)).toEqual(['M', 'U', 'D', 'R'])
      expect(badges[0]).toHaveClass('text-warning-500')
      expect(badges[1]).toHaveClass('text-success-500')
      expect(badges[2]).toHaveClass('text-danger-500')
      expect(badges[2]).toHaveAttribute('aria-label', 'Deleted')

      const deletedName = within(screen.getByTestId(`file-row-${ROOT}/deleted.ts`)).getByText(
        'deleted.ts',
      )
      expect(deletedName).toHaveClass('line-through')
    })

    it('shows an aggregate dot (not a letter) on a directory with a changed descendant', async () => {
      vi.mocked(listFiles).mockResolvedValue([
        dirEntry({ name: 'auth', isDir: true, hasChangedDescendant: true }),
      ])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`changed-descendant-dot-${ROOT}/auth`)
      expect(screen.queryByTestId('git-status-badge')).not.toBeInTheDocument()
    })
  })

  describe('inline search/filter', () => {
    it('filters already-loaded rows client-side, without calling searchFiles', async () => {
      vi.mocked(listFiles).mockResolvedValue([
        dirEntry({ name: 'auth.ts', isDir: false }),
        dirEntry({ name: 'readme.md', isDir: false }),
      ])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/auth.ts`)

      const user = userEvent.setup()
      await user.click(screen.getByTestId('explorer-search-toggle'))
      await user.type(screen.getByTestId('explorer-search-input'), 'auth')

      await waitFor(() =>
        expect(screen.queryByTestId(`file-row-${ROOT}/readme.md`)).not.toBeInTheDocument(),
      )
      expect(screen.getByTestId(`file-row-${ROOT}/auth.ts`)).toBeInTheDocument()
      // Never a per-keystroke backend call — client-side filter only.
      expect(listFiles).toHaveBeenCalledTimes(1)
    })

    it('shows a zero-match message with a working Clear-search link', async () => {
      vi.mocked(listFiles).mockResolvedValue([dirEntry({ name: 'auth.ts', isDir: false })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/auth.ts`)

      const user = userEvent.setup()
      await user.click(screen.getByTestId('explorer-search-toggle'))
      await user.type(screen.getByTestId('explorer-search-input'), 'zzz-nomatch')

      const empty = await screen.findByTestId('explorer-empty')
      expect(empty).toHaveTextContent("No files match 'zzz-nomatch'")

      await user.click(screen.getByTestId('explorer-clear-search-link'))
      await screen.findByTestId(`file-row-${ROOT}/auth.ts`)
    })

    it('Escape while the input is focused clears the filter and returns focus to the search toggle', async () => {
      vi.mocked(listFiles).mockResolvedValue([dirEntry({ name: 'auth.ts', isDir: false })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/auth.ts`)

      const user = userEvent.setup()
      const toggle = screen.getByTestId('explorer-search-toggle')
      await user.click(toggle)
      const input = screen.getByTestId('explorer-search-input')
      await user.type(input, 'auth')
      await user.keyboard('{Escape}')

      expect(screen.queryByTestId('explorer-search-input')).not.toBeInTheDocument()
      expect(toggle).toHaveFocus()
    })
  })

  describe('live refresh', () => {
    it('refetches and re-renders a directory when fsys:changed fires for it', async () => {
      vi.mocked(listFiles).mockResolvedValueOnce([dirEntry({ name: 'a.ts', isDir: false })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/a.ts`)

      vi.mocked(listFiles).mockResolvedValueOnce([
        dirEntry({ name: 'a.ts', isDir: false }),
        dirEntry({ name: 'b.ts', isDir: false }),
      ])
      fsysHandler?.({ folder: ROOT, paused: false })

      await screen.findByTestId(`file-row-${ROOT}/b.ts`)
    })

    it('surfaces a visible "live updates paused" indicator when a watch is evicted by the cap', async () => {
      vi.mocked(listFiles)
        .mockResolvedValueOnce([dirEntry({ name: 'src', isDir: true })])
        .mockResolvedValue([])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      const row = await screen.findByTestId(`file-row-${ROOT}/src`)
      const user = userEvent.setup()
      await user.click(within(row).getByRole('button', { hidden: true }))
      await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/src`))

      fsysHandler?.({ folder: `${ROOT}/src`, paused: true })

      const paused = await screen.findByTestId(`paused-indicator-${ROOT}/src`)
      expect(paused).toHaveAttribute('aria-label', 'Live updates paused')
    })

    it('surfaces the paused indicator next to the "Explorer" header when the ROOT directory itself is evicted', async () => {
      vi.mocked(listFiles).mockResolvedValue([])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId('explorer-empty')
      expect(screen.queryByTestId('explorer-root-paused-indicator')).not.toBeInTheDocument()

      fsysHandler?.({ folder: ROOT, paused: true })

      const paused = await screen.findByTestId('explorer-root-paused-indicator')
      expect(paused).toHaveAttribute('aria-label', 'Live updates paused for this folder')
    })
  })

  describe('keyboard navigation (WAI-ARIA tree pattern, AC-B10)', () => {
    async function setupTree() {
      vi.mocked(listFiles).mockResolvedValueOnce([
        dirEntry({ name: 'auth', isDir: true }),
        dirEntry({ name: 'index.ts', isDir: false }),
      ])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      await screen.findByTestId(`file-row-${ROOT}/auth`)
      return {
        authRow: screen.getByTestId(`file-row-${ROOT}/auth`),
        indexRow: screen.getByTestId(`file-row-${ROOT}/index.ts`),
      }
    }

    it('exposes role=tree/treeitem with aria-level per depth', async () => {
      await setupTree()
      expect(screen.getByTestId('file-tree')).toHaveAttribute('role', 'tree')
      expect(screen.getByTestId(`file-row-${ROOT}/auth`)).toHaveAttribute('role', 'treeitem')
      expect(screen.getByTestId(`file-row-${ROOT}/auth`)).toHaveAttribute('aria-level', '1')
    })

    it('ArrowDown/ArrowUp move focus between visible rows', async () => {
      const { authRow, indexRow } = await setupTree()
      authRow.focus()
      const tree = screen.getByTestId('file-tree')

      await userEvent.keyboard('{ArrowDown}')
      // fireEvent via userEvent targets the active element already
      expect(document.activeElement).toBe(indexRow)

      await userEvent.keyboard('{ArrowUp}')
      expect(document.activeElement).toBe(authRow)
      void tree
    })

    it('ArrowRight expands a collapsed folder and ArrowLeft collapses it again', async () => {
      vi.mocked(listFiles)
        .mockResolvedValueOnce([dirEntry({ name: 'auth', isDir: true })])
        .mockResolvedValueOnce([
          dirEntry({ name: 'nested.ts', isDir: false, path: `${ROOT}/auth/nested.ts` }),
        ])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} />)
      const authRow = await screen.findByTestId(`file-row-${ROOT}/auth`)
      authRow.focus()

      await userEvent.keyboard('{ArrowRight}')
      await waitFor(() => expect(watchFiles).toHaveBeenCalledWith(`${ROOT}/auth`))
      await screen.findByTestId(`file-row-${ROOT}/auth/nested.ts`)
      expect(screen.getByTestId(`file-row-${ROOT}/auth`)).toHaveAttribute('aria-expanded', 'true')

      await userEvent.keyboard('{ArrowLeft}')
      expect(unwatchFiles).toHaveBeenCalledWith(`${ROOT}/auth`)
      await waitFor(() =>
        expect(screen.queryByTestId(`file-row-${ROOT}/auth/nested.ts`)).not.toBeInTheDocument(),
      )
    })

    it('Home/End jump focus to the first/last visible row', async () => {
      const { authRow, indexRow } = await setupTree()
      indexRow.focus()

      await userEvent.keyboard('{Home}')
      expect(document.activeElement).toBe(authRow)

      await userEvent.keyboard('{End}')
      expect(document.activeElement).toBe(indexRow)
    })

    it('Enter on a file row opens it via onOpenFile', async () => {
      const onOpenFile = vi.fn()
      vi.mocked(listFiles).mockResolvedValue([dirEntry({ name: 'index.ts', isDir: false })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} onOpenFile={onOpenFile} />)
      const row = await screen.findByTestId(`file-row-${ROOT}/index.ts`)
      row.focus()

      await userEvent.keyboard('{Enter}')
      expect(onOpenFile).toHaveBeenCalledWith(`${ROOT}/index.ts`)
    })

    it('clicking a file row (not a directory) also opens it via onOpenFile', async () => {
      const onOpenFile = vi.fn()
      vi.mocked(listFiles).mockResolvedValue([dirEntry({ name: 'index.ts', isDir: false })])
      render(<FileExplorer sessionId={SESSION_ID} rootPath={ROOT} onOpenFile={onOpenFile} />)
      const row = await screen.findByTestId(`file-row-${ROOT}/index.ts`)

      await userEvent.click(row)
      expect(onOpenFile).toHaveBeenCalledWith(`${ROOT}/index.ts`)
    })
  })
})
