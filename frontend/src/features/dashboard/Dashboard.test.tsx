import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Dashboard } from './Dashboard'
import {
  eventRegistry,
  listProfiles,
  listSessions,
  listViews,
  type ProfileDTO,
  type SessionDTO,
  type UpdateAvailableDTO,
  type ViewDTO,
} from '../../lib/ipc'
import * as profileSubmodule from '../../lib/ipc/profile'
import * as sessionSubmodule from '../../lib/ipc/session'
import {
  MockTerminalInstance,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from '../../lib/terminal/testHelpers'
import { __resetTerminalRegistryForTests } from '../../lib/terminal/terminalHost'

/**
 * Dashboard integration tests (design.md §3, task-board.md T14). Mocks
 * `lib/ipc` (barrel — consumed by `queries/` and `SessionCard`) and the
 * two submodules `LaunchModal` (T13) imports directly, plus `@xterm/xterm`
 * / `@xterm/addon-fit` (real `SessionCard`s render a real `Terminal`) —
 * coding-standards.md: never call a real bound method in a unit test.
 */

vi.mock('@xterm/xterm', async () => {
  const { MockTerminalInstance } = await import('../../lib/terminal/testHelpers')
  return { Terminal: MockTerminalInstance }
})

vi.mock('@xterm/addon-fit', async () => {
  const { MockFitAddonInstance } = await import('../../lib/terminal/testHelpers')
  return { FitAddon: MockFitAddonInstance }
})

vi.mock('../../lib/ipc', () => ({
  listSessions: vi.fn(),
  listProfiles: vi.fn(),
  closeSession: vi.fn().mockResolvedValue(undefined),
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  listViews: vi.fn(),
  createView: vi.fn(),
  renameView: vi.fn(),
  deleteView: vi.fn(),
  reorderViews: vi.fn(),
  updateViewLayout: vi.fn().mockResolvedValue(undefined),
  updateViewGrouping: vi.fn().mockResolvedValue(undefined),
  updateViewSort: vi.fn().mockResolvedValue(undefined),
  updateViewFilters: vi.fn().mockResolvedValue(undefined),
  createGroup: vi.fn(),
  renameGroup: vi.fn().mockResolvedValue(undefined),
  deleteGroup: vi.fn().mockResolvedValue(undefined),
  reorderGroups: vi.fn().mockResolvedValue(undefined),
  setGroupCollapsed: vi.fn().mockResolvedValue(undefined),
  moveToGroup: vi.fn().mockResolvedValue(undefined),
  getWorkspaceSplit: vi.fn().mockResolvedValue(''),
  setWorkspaceSplit: vi.fn().mockResolvedValue(undefined),
  getGitDiffStat: vi.fn().mockResolvedValue({ added: 0, removed: 0 }),
  // T33's FileExplorer/useFileTree render inside the Workspace this suite
  // expands into — needs these to mount without throwing (coding-
  // standards.md: never call a real bound method in a unit test). Real
  // Explorer behavior is covered by FileExplorer.test.tsx/useFileTree.test.ts.
  listFiles: vi.fn().mockResolvedValue([]),
  searchFiles: vi.fn().mockResolvedValue([]),
  readFile: vi.fn().mockResolvedValue(''),
  writeFile: vi.fn().mockResolvedValue(undefined),
  watchFiles: vi.fn().mockResolvedValue({ folder: '', watching: true }),
  unwatchFiles: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribeSessionChanged: vi.fn(() => vi.fn()),
    subscribeSessionEnded: vi.fn(() => vi.fn()),
    subscribeSessionDiscovered: vi.fn(() => vi.fn()),
    subscribePTYData: vi.fn(() => vi.fn()),
    subscribeUpdateAvailable: vi.fn(() => vi.fn()),
    subscribeViewChanged: vi.fn(() => vi.fn()),
    subscribeGroupChanged: vi.fn(() => vi.fn()),
    subscribeFsysChanged: vi.fn(() => vi.fn()),
  },
}))

// LaunchModal (T13) imports these two submodules directly, not the
// barrel — must be mocked separately (same pattern as LaunchModal.test.tsx).
vi.mock('../../lib/ipc/profile')
vi.mock('../../lib/ipc/session')

// T34's EditorPanel renders inside the Workspace this suite expands into,
// mounting the ONE shared editor instance on its own mount — mocking
// `monacoEditorAdapter` at this exact boundary (same "mock the heavy
// library at its boundary" precedent this suite already applies to
// `@xterm/xterm`/`@tanstack/react-virtual`) keeps this suite fast/
// deterministic and never dependent on a real dynamic
// `import('monaco-editor')` resolving under happy-dom. Real editor
// behavior is covered by EditorPanel.test.tsx/useEditorTabs.test.ts.
vi.mock('../workspace/editorAdapter', () => ({
  monacoEditorAdapter: {
    mount: vi.fn().mockResolvedValue({}),
    createModel: vi.fn().mockResolvedValue({}),
    disposeModel: vi.fn(),
    setModel: vi.fn(),
    getValue: vi.fn().mockReturnValue(''),
    onDidChangeContent: vi.fn(() => () => {}),
    onDidBlurEditorText: vi.fn(() => () => {}),
    focus: vi.fn(),
    triggerFind: vi.fn(),
    dispose: vi.fn(),
  },
}))

const baseProfile: ProfileDTO = { name: 'work', configPath: '~/.claude' }

const baseView: ViewDTO = {
  id: 'default',
  name: 'All Sessions',
  position: 0,
  groupingMode: 'folder',
  sortMode: 'recent',
  filtersJson: '',
  layoutJson: '',
  groups: [],
}

const baseSession: SessionDTO = {
  id: 'sess-1',
  title: 'Refactor auth middleware',
  folderPath: '/Users/dev/cmc-backend',
  repo: 'cmc-backend',
  profile: 'work',
  launchTime: Date.now() - 42 * 60_000,
  status: 'running',
  contextCurrent: 10,
  contextMax: 100,
  branch: 'main',
  notificationState: '',
}

function makeSession(overrides: Partial<SessionDTO> = {}): SessionDTO {
  return { ...baseSession, ...overrides }
}

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Dashboard />
    </QueryClientProvider>,
  )
}

describe('Dashboard', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
    vi.mocked(listSessions).mockResolvedValue([])
    vi.mocked(listProfiles).mockResolvedValue([baseProfile])
    vi.mocked(listViews).mockResolvedValue([baseView])
    vi.mocked(profileSubmodule.listProfiles).mockResolvedValue([baseProfile])
    vi.mocked(sessionSubmodule.launchSession).mockResolvedValue(makeSession({ id: 'sess-new' }))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows skeleton cards while the initial session list is loading', () => {
    vi.mocked(listSessions).mockReturnValue(new Promise(() => {}))
    vi.mocked(listProfiles).mockReturnValue(new Promise(() => {}))

    renderDashboard()

    expect(screen.getByTestId('session-grid-skeleton')).toBeInTheDocument()
    expect(screen.getAllByTestId('session-card-skeleton')).toHaveLength(3)
  })

  it('renders sessions grouped by folder', async () => {
    vi.mocked(listSessions).mockResolvedValue([
      makeSession({ id: 'sess-1', folderPath: '/Users/dev/cmc-backend' }),
      makeSession({ id: 'sess-2', folderPath: '/Users/dev/cmc-backend' }),
      makeSession({ id: 'sess-3', folderPath: '/Users/dev/side-project' }),
    ])

    renderDashboard()

    await waitFor(() => expect(screen.getAllByTestId('session-group')).toHaveLength(2))

    const groups = screen.getAllByTestId('session-group')
    expect(groups[0]).toHaveTextContent('cmc-backend/')
    expect(groups[0]).toHaveTextContent('(2)')
    expect(groups[1]).toHaveTextContent('side-project/')
    expect(groups[1]).toHaveTextContent('(1)')
    expect(screen.getAllByTestId('session-card')).toHaveLength(3)
  })

  it('shows the "no sessions yet" empty state when there are profiles but no sessions', async () => {
    vi.mocked(listSessions).mockResolvedValue([])
    vi.mocked(listProfiles).mockResolvedValue([baseProfile])

    renderDashboard()

    expect(await screen.findByTestId('empty-no-sessions')).toBeInTheDocument()
    expect(screen.getByText('No sessions yet')).toBeInTheDocument()
    expect(screen.queryByTestId('empty-no-profiles')).not.toBeInTheDocument()
  })

  it('shows the "no profiles found" empty state when zero profiles are discoverable', async () => {
    vi.mocked(listSessions).mockResolvedValue([])
    vi.mocked(listProfiles).mockResolvedValue([])

    renderDashboard()

    expect(await screen.findByTestId('empty-no-profiles')).toBeInTheDocument()
    expect(screen.getByText('No Claude profiles found')).toBeInTheDocument()
    expect(screen.queryByTestId('empty-no-sessions')).not.toBeInTheDocument()
  })

  it('opens the launch modal from the "+ New Session" button', async () => {
    const user = userEvent.setup()
    vi.mocked(listSessions).mockResolvedValue([])
    renderDashboard()

    await screen.findByTestId('empty-no-sessions')
    await user.click(screen.getByTestId('new-session-button'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('New Session')).toBeInTheDocument()
  })

  it("also opens the launch modal from the empty state's inline CTA", async () => {
    const user = userEvent.setup()
    vi.mocked(listSessions).mockResolvedValue([])
    renderDashboard()

    await screen.findByTestId('empty-no-sessions')
    // Two "+ New Session" triggers exist (top bar + empty-state CTA,
    // design.md §3.2 "duplicated inline so a first-time user isn't forced
    // to hunt for the top-bar button") — this exercises the second one.
    await user.click(screen.getByTestId('empty-state-action'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('invalidates the session list after a successful launch, so the new session appears with no manual refresh', async () => {
    const user = userEvent.setup()
    vi.mocked(listSessions).mockResolvedValue([])
    renderDashboard()

    await screen.findByTestId('empty-no-sessions')
    const callsBeforeLaunch = vi.mocked(listSessions).mock.calls.length

    await user.click(screen.getByTestId('new-session-button'))
    const folderInput = await screen.findByLabelText('Folder path')
    await user.type(folderInput, '~/dev/project')
    await user.click(screen.getByRole('button', { name: /Next →/ }))
    await screen.findByLabelText('Profile: work')
    await user.click(screen.getByRole('button', { name: /Launch/ }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(vi.mocked(listSessions).mock.calls.length).toBeGreaterThan(callsBeforeLaunch),
    )
  })

  it('shows live session and profile counts in the status bar', async () => {
    vi.mocked(listSessions).mockResolvedValue([
      makeSession({ id: 'sess-1' }),
      makeSession({ id: 'sess-2' }),
    ])
    vi.mocked(listProfiles).mockResolvedValue([baseProfile])

    renderDashboard()

    await waitFor(() => expect(screen.getByTestId('status-session-count')).toHaveTextContent('2'))
    expect(screen.getByTestId('status-profile-count')).toHaveTextContent('1')
    expect(screen.getByTestId('status-app-version')).toHaveTextContent('v0.1.0')
  })

  it('subscribes to session:changed/ended/discovered so the grid stays live without a manual refresh', async () => {
    renderDashboard()
    await waitFor(() => expect(listSessions).toHaveBeenCalled())

    expect(eventRegistry.subscribeSessionChanged).toHaveBeenCalled()
    expect(eventRegistry.subscribeSessionEnded).toHaveBeenCalled()
    expect(eventRegistry.subscribeSessionDiscovered).toHaveBeenCalled()
  })

  it('renders the sidebar with the default "All Sessions" View active and inert placeholder nav items', async () => {
    renderDashboard()
    await waitFor(() => expect(listSessions).toHaveBeenCalled())

    await waitFor(() =>
      expect(screen.getByTestId('view-row-default')).toHaveAttribute('aria-current', 'true'),
    )
    expect(screen.getByTestId('view-row-default')).toHaveTextContent('All Sessions')
    expect(screen.getByTestId('nav-history')).toBeInTheDocument()
    expect(screen.getByTestId('nav-notifications')).toBeInTheDocument()
    expect(screen.getByTestId('nav-settings')).toBeInTheDocument()
  })

  it('renders multiple Views in the sidebar and switches the active View + toolbar on click', async () => {
    const user = userEvent.setup()
    vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-1' })])
    vi.mocked(listViews).mockResolvedValue([
      baseView,
      { ...baseView, id: 'view-2', name: 'Backend', position: 1 },
    ])
    renderDashboard()

    await screen.findByTestId('view-row-view-2')
    await user.click(screen.getByTestId('view-row-view-2'))

    await waitFor(() =>
      expect(screen.getByTestId('view-row-view-2')).toHaveAttribute('aria-current', 'true'),
    )
    expect(screen.getByTestId('view-switcher-trigger')).toHaveTextContent('Backend')
  })

  it('renders the View toolbar (Group/Sort controls) once Views and sessions are loaded', async () => {
    vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-1' })])
    renderDashboard()

    await screen.findByTestId('view-toolbar')
    expect(screen.getByTestId('group-dropdown-trigger')).toHaveTextContent('Group: Folder')
    expect(screen.getByTestId('sort-dropdown-trigger')).toHaveTextContent('Sort: Recent')
  })

  it('renders real PTY output through a live session card (no separate mock terminal path)', async () => {
    vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-live' })])

    renderDashboard()

    await waitFor(() => expect(screen.getAllByTestId('session-card')).toHaveLength(1))
    expect(eventRegistry.subscribePTYData).toHaveBeenCalledWith('sess-live', expect.any(Function))
    expect(MockTerminalInstance.instances).toHaveLength(1)
  })

  it('subscribes to update:available event when Dashboard mounts', async () => {
    renderDashboard()

    expect(eventRegistry.subscribeUpdateAvailable).toHaveBeenCalled()
  })

  it('does not show update indicator when no update is available', async () => {
    renderDashboard()

    await waitFor(() => expect(listSessions).toHaveBeenCalled())
    expect(screen.queryByText('update')).not.toBeInTheDocument()
  })

  it('shows update indicator when update:available event fires', async () => {
    let updateHandler: ((info: UpdateAvailableDTO) => void) | null = null
    vi.mocked(eventRegistry.subscribeUpdateAvailable).mockImplementation((handler) => {
      updateHandler = handler
      return vi.fn()
    })

    renderDashboard()

    await waitFor(() => expect(listSessions).toHaveBeenCalled())

    // Initially, no update indicator
    expect(screen.queryByText('update')).not.toBeInTheDocument()

    // Fire the update:available event
    if (updateHandler) {
      updateHandler({
        currentVersion: 'v0.1.0',
        latestVersion: 'v0.2.0',
        releaseUrl: 'https://github.com/AayushGour/claude-mission-control/releases/tag/v0.2.0',
      })
    }

    // Now the indicator should appear
    await waitFor(() => expect(screen.getByText('update')).toBeInTheDocument())
  })

  it('hides update indicator when dismissed', async () => {
    const user = userEvent.setup()
    let updateHandler: ((info: UpdateAvailableDTO) => void) | null = null
    vi.mocked(eventRegistry.subscribeUpdateAvailable).mockImplementation((handler) => {
      updateHandler = handler
      return vi.fn()
    })

    renderDashboard()

    await waitFor(() => expect(listSessions).toHaveBeenCalled())

    // Fire the update:available event
    if (updateHandler) {
      updateHandler({
        currentVersion: 'v0.1.0',
        latestVersion: 'v0.2.0',
        releaseUrl: 'https://github.com/AayushGour/claude-mission-control/releases/tag/v0.2.0',
      })
    }

    await waitFor(() => expect(screen.getByText('update')).toBeInTheDocument())

    // Click the indicator to show details
    await user.click(screen.getByRole('button', { name: /Update available/ }))

    // Click dismiss
    await user.click(screen.getByRole('button', { name: /Dismiss/ }))

    // Indicator should be hidden
    expect(screen.queryByText('update')).not.toBeInTheDocument()
  })

  describe('Expanded Workspace (design.md §5, task-board.md T32)', () => {
    it('expanding a card swaps the main content region for the Workspace, keeping the Status bar', async () => {
      const user = userEvent.setup()
      vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-1' })])
      renderDashboard()

      await waitFor(() => expect(screen.getAllByTestId('session-card')).toHaveLength(1))

      await user.click(screen.getByTestId('expand-button'))

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
      // D25 point 7: sidebar + profiles bar hide, status bar persists.
      expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument()
      expect(screen.getByTestId('status-bar')).toBeInTheDocument()
    })

    it('opening a second session while one workspace is open replaces it, never stacks', async () => {
      const user = userEvent.setup()
      vi.mocked(listSessions).mockResolvedValue([
        makeSession({ id: 'sess-1', title: 'First session' }),
        makeSession({ id: 'sess-2', title: 'Second session' }),
      ])
      renderDashboard()

      await waitFor(() => expect(screen.getAllByTestId('session-card')).toHaveLength(2))
      await user.click(screen.getAllByTestId('expand-button')[0])

      expect(screen.getAllByTestId('workspace')).toHaveLength(1)
      expect(screen.getByTestId('workspace-title')).toHaveTextContent('First session')
    })

    it('Back returns to the dashboard main content region', async () => {
      const user = userEvent.setup()
      vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-1' })])
      renderDashboard()

      await waitFor(() => expect(screen.getAllByTestId('session-card')).toHaveLength(1))
      await user.click(screen.getByTestId('expand-button'))
      expect(screen.getByTestId('workspace')).toBeInTheDocument()

      await user.click(screen.getByTestId('workspace-back-button'))

      await waitFor(() => expect(screen.queryByTestId('workspace')).not.toBeInTheDocument())
      expect(screen.getByTestId('dashboard-main')).toBeInTheDocument()
      expect(screen.getByTestId('sidebar')).toBeInTheDocument()
    })

    it('the workspace terminal is the SAME live instance as the card — content survives the expand transition', async () => {
      const user = userEvent.setup()
      vi.mocked(listSessions).mockResolvedValue([makeSession({ id: 'sess-1' })])
      renderDashboard()

      await waitFor(() => expect(screen.getAllByTestId('session-card')).toHaveLength(1))
      const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
      handler('$ ls\nREADME.md\n')
      expect(MockTerminalInstance.instances).toHaveLength(1)
      const term = MockTerminalInstance.instances[0]

      await user.click(screen.getByTestId('expand-button'))

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
      expect(MockTerminalInstance.instances).toHaveLength(1)
      expect(term.writeCalls).toContain('$ ls\nREADME.md\n')
      expect(term.disposed).toBe(false)
    })
  })
})
