import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Workspace } from './Workspace'
import { WORKSPACE_TRANSITION_MS } from './constants'
import { SessionCard } from '../session-card'
import {
  eventRegistry,
  getGitDiffStat,
  getWorkspaceSplit,
  setWorkspaceSplit,
  writeToSession,
  type SessionDTO,
} from '../../lib/ipc'
import { __resetTerminalRegistryForTests } from '../../lib/terminal/terminalHost'
import {
  MockTerminalInstance,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from '../../lib/terminal/testHelpers'

/**
 * Workspace shell tests (task-board.md T32). Covers: card->workspace
 * expand transition, Back returning to the dashboard, split-pane resize
 * persistence, and — THE CRITICAL correctness bar for this task — terminal
 * content/scrollback surviving the expand transition because it's the
 * SAME live xterm/PTY instance, never a second one.
 *
 * Mocks `@xterm/xterm`/`@xterm/addon-fit` (no canvas under happy-dom) and
 * the `lib/ipc` seam (coding-standards.md: never call a real bound method
 * in a unit test). `SessionCard` is NOT mocked — the expand/terminal-reuse
 * tests exercise the real `SessionCard` -> `Terminal` -> `lib/terminal` ->
 * `Workspace` -> `TerminalView` chain end to end.
 */

vi.mock('@xterm/xterm', async () => {
  const { MockTerminalInstance } = await import('../../lib/terminal/testHelpers')
  return { Terminal: MockTerminalInstance }
})

vi.mock('@xterm/addon-fit', async () => {
  const { MockFitAddonInstance } = await import('../../lib/terminal/testHelpers')
  return { FitAddon: MockFitAddonInstance }
})

// T34's EditorPanel also renders inside Workspace now, mounting the ONE
// shared editor instance on its own mount (before any file is even
// opened) — mocking `monacoEditorAdapter` at this exact boundary (same
// "mock the heavy library at its boundary" precedent `LayoutGrid.test.tsx`
// (react-grid-layout, T30) and `FileExplorer.test.tsx`
// (@tanstack/react-virtual, T33) already established) keeps Workspace's
// OWN tests fast/deterministic and never dependent on a real dynamic
// `import('monaco-editor')` actually resolving under happy-dom. Real
// editor behavior is covered by EditorPanel.test.tsx/useEditorTabs.test.ts.
vi.mock('./editorAdapter', () => ({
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

vi.mock('../../lib/ipc', () => ({
  closeSession: vi.fn().mockResolvedValue(undefined),
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  getWorkspaceSplit: vi.fn().mockResolvedValue(''),
  setWorkspaceSplit: vi.fn().mockResolvedValue(undefined),
  getGitDiffStat: vi.fn().mockResolvedValue({ added: 0, removed: 0 }),
  // T33's FileExplorer/useFileTree also render inside Workspace now — it
  // needs these to mount without throwing (coding-standards.md: never
  // call a real bound method in a unit test). Real filesystem behavior is
  // covered by FileExplorer.test.tsx/useFileTree.test.ts; here it just
  // needs to resolve cleanly so Workspace's OWN tests (transition/back/
  // terminal-reuse/split-persistence) aren't coupled to Explorer internals.
  listFiles: vi.fn().mockResolvedValue([]),
  searchFiles: vi.fn().mockResolvedValue([]),
  readFile: vi.fn().mockResolvedValue(''),
  writeFile: vi.fn().mockResolvedValue(undefined),
  watchFiles: vi.fn().mockResolvedValue({ folder: '', watching: true }),
  unwatchFiles: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribePTYData: vi.fn(() => vi.fn()),
    subscribeFsysChanged: vi.fn(() => vi.fn()),
  },
}))

const baseSession: SessionDTO = {
  id: 'sess-1',
  title: 'Refactor auth middleware',
  folderPath: '/Users/dev/cmc-backend',
  repo: 'cmc-backend',
  profile: 'work',
  launchTime: Date.now() - 42 * 60_000,
  status: 'running',
  contextCurrent: 82_400,
  contextMax: 128_000,
  branch: 'main',
  notificationState: '',
}

/**
 * Minimal stand-in for "whatever the app-shell does with SessionCard's
 * onExpand / Workspace's onBack" (D25 point 7: swap the dashboard's main
 * content region for the workspace; the actual Dashboard.tsx wiring is a
 * separate, concurrently-developed integration point — this harness
 * proves T32's OWN contract: onExpand -> Workspace mounts with that
 * session; Workspace's onBack -> Workspace unmounts) without coupling
 * these tests to Dashboard.tsx's unrelated, independently-evolving
 * internals (Views/Groups/layout-engine, T30/T31).
 */
function Harness({ session }: { session: SessionDTO }) {
  const [expanded, setExpanded] = useState<SessionDTO | null>(null)
  return expanded ? (
    <Workspace session={expanded} onBack={() => setExpanded(null)} />
  ) : (
    <div data-testid="dashboard-stub">
      <SessionCard session={session} onExpand={setExpanded} />
    </div>
  )
}

describe('Workspace', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
    vi.mocked(getWorkspaceSplit).mockResolvedValue('')
    vi.mocked(setWorkspaceSplit).mockResolvedValue(undefined)
    vi.mocked(getGitDiffStat).mockResolvedValue({ added: 0, removed: 0 })
    vi.mocked(writeToSession).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  describe('rendering', () => {
    it('renders the header, explorer/editor placeholder slots, terminal panel, and metadata bar', () => {
      render(<Workspace session={baseSession} onBack={vi.fn()} />)

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
      expect(screen.getByTestId('workspace-header')).toBeInTheDocument()
      expect(screen.getByTestId('workspace-explorer-slot')).toBeInTheDocument()
      expect(screen.getByTestId('workspace-editor-slot')).toBeInTheDocument()
      expect(screen.getByTestId('workspace-terminal-panel')).toBeInTheDocument()
      expect(screen.getByTestId('workspace-metadata-bar')).toBeInTheDocument()
    })

    it('renders exactly one terminal instance for the session via the shared lib/terminal host', () => {
      render(<Workspace session={baseSession} onBack={vi.fn()} />)
      expect(MockTerminalInstance.instances).toHaveLength(1)
    })
  })

  describe('card -> workspace expand transition', () => {
    it('expanding a card transitions to the workspace view', async () => {
      const user = userEvent.setup()
      render(<Harness session={baseSession} />)

      expect(screen.getByTestId('dashboard-stub')).toBeInTheDocument()
      expect(screen.queryByTestId('workspace')).not.toBeInTheDocument()

      await user.click(screen.getByTestId('expand-button'))

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
      expect(screen.queryByTestId('dashboard-stub')).not.toBeInTheDocument()
      expect(screen.getByTestId('workspace-title')).toHaveTextContent('Refactor auth middleware')
    })
  })

  describe('back navigation', () => {
    it('clicking Back returns to the dashboard after the exit transition completes', () => {
      render(<Harness session={baseSession} />)

      fireEvent.click(screen.getByTestId('expand-button'))
      expect(screen.getByTestId('workspace')).toBeInTheDocument()

      vi.useFakeTimers()
      fireEvent.click(screen.getByTestId('workspace-back-button'))
      // Still mounted immediately after the click — the reverse transition
      // is in flight, the caller isn't unmounted mid-animation.
      expect(screen.getByTestId('workspace')).toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(WORKSPACE_TRANSITION_MS)
      })

      expect(screen.queryByTestId('workspace')).not.toBeInTheDocument()
      expect(screen.getByTestId('dashboard-stub')).toBeInTheDocument()
    })

    it('Escape returns to the dashboard when focus is outside the terminal', () => {
      render(<Harness session={baseSession} />)
      fireEvent.click(screen.getByTestId('expand-button'))

      screen.getByTestId('workspace-back-button').focus()
      vi.useFakeTimers()
      fireEvent.keyDown(window, { key: 'Escape' })
      act(() => {
        vi.advanceTimersByTime(WORKSPACE_TRANSITION_MS)
      })

      expect(screen.queryByTestId('workspace')).not.toBeInTheDocument()
    })

    it('Escape does NOT trigger Back while the terminal has focus (terminal keeps its own Escape handling)', async () => {
      const user = userEvent.setup()
      render(<Harness session={baseSession} />)
      await user.click(screen.getByTestId('expand-button'))

      const terminalPanel = screen.getByTestId('workspace-terminal-panel')
      const focusTarget = document.createElement('button')
      terminalPanel.appendChild(focusTarget)
      focusTarget.focus()

      fireEvent.keyDown(window, { key: 'Escape' })

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
    })
  })

  describe('THE CRITICAL CASE — terminal reuse across the expand transition (§9.2)', () => {
    it('content written to the terminal before expanding is still visible after expanding — same PTY/xterm instance, not a second one', async () => {
      const user = userEvent.setup()
      render(<Harness session={baseSession} />)

      // Simulate PTY output arriving while the card is showing.
      expect(eventRegistry.subscribePTYData).toHaveBeenCalledWith('sess-1', expect.any(Function))
      const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
      handler('$ ls\nREADME.md\n')

      expect(MockTerminalInstance.instances).toHaveLength(1)
      const term = MockTerminalInstance.instances[0]
      expect(term.writeCalls).toEqual(['$ ls\nREADME.md\n'])

      await user.click(screen.getByTestId('expand-button'))

      expect(screen.getByTestId('workspace')).toBeInTheDocument()
      // Still exactly ONE xterm instance ever created for this session —
      // never a second live client subscribed to the same pty:data.
      expect(MockTerminalInstance.instances).toHaveLength(1)
      expect(MockTerminalInstance.instances[0]).toBe(term)
      expect(eventRegistry.subscribePTYData).toHaveBeenCalledTimes(1)
      // Prior scrollback survived the swap, untouched.
      expect(term.writeCalls).toEqual(['$ ls\nREADME.md\n'])
      expect(term.disposed).toBe(false)

      // New output arriving AFTER the expand still reaches the SAME term.
      handler('more output\n')
      expect(term.writeCalls).toEqual(['$ ls\nREADME.md\n', 'more output\n'])
    })

    it('keystrokes typed in the workspace terminal go to the same session via writeToSession, exactly like the card', async () => {
      const user = userEvent.setup()
      render(<Harness session={baseSession} />)
      await user.click(screen.getByTestId('expand-button'))

      const term = MockTerminalInstance.instances[0]
      term.onDataHandler?.('echo hi\n')

      expect(writeToSession).toHaveBeenCalledWith('sess-1', 'echo hi\n')
    })
  })

  describe('split-pane resize persistence (D25 point 5)', () => {
    it('loads the persisted split for the session on mount', async () => {
      vi.mocked(getWorkspaceSplit).mockResolvedValue('{"explorerWidth":300,"terminalHeight":180}')
      render(<Workspace session={baseSession} onBack={vi.fn()} />)

      await waitFor(() => expect(getWorkspaceSplit).toHaveBeenCalledWith('sess-1'))
      await waitFor(() =>
        expect(screen.getByTestId('workspace-explorer-slot')).toHaveStyle({ width: '300px' }),
      )
    })

    it('dragging the vertical splitter commits the new explorer width via setWorkspaceSplit', async () => {
      render(<Workspace session={baseSession} onBack={vi.fn()} />)
      const splitter = screen.getByTestId('workspace-vertical-splitter')

      fireEvent.pointerDown(splitter, { clientX: 240 })
      fireEvent.pointerMove(window, { clientX: 300 })
      fireEvent.pointerUp(window, { clientX: 300 })

      await waitFor(() =>
        expect(setWorkspaceSplit).toHaveBeenCalledWith(
          'sess-1',
          expect.stringContaining('"explorerWidth":300'),
        ),
      )
    })

    it('dragging the horizontal splitter commits the new terminal height via setWorkspaceSplit', async () => {
      render(<Workspace session={baseSession} onBack={vi.fn()} />)
      const splitter = screen.getByTestId('workspace-horizontal-splitter')

      fireEvent.pointerDown(splitter, { clientY: 220 })
      fireEvent.pointerMove(window, { clientY: 260 })
      fireEvent.pointerUp(window, { clientY: 260 })

      await waitFor(() =>
        expect(setWorkspaceSplit).toHaveBeenCalledWith(
          'sess-1',
          expect.stringContaining('"terminalHeight":260'),
        ),
      )
    })

    it('a resize does not remount/re-create the terminal (no second xterm instance)', async () => {
      render(<Workspace session={baseSession} onBack={vi.fn()} />)
      expect(MockTerminalInstance.instances).toHaveLength(1)

      const splitter = screen.getByTestId('workspace-horizontal-splitter')
      fireEvent.pointerDown(splitter, { clientY: 220 })
      fireEvent.pointerMove(window, { clientY: 260 })
      fireEvent.pointerUp(window, { clientY: 260 })

      await waitFor(() => expect(setWorkspaceSplit).toHaveBeenCalled())
      expect(MockTerminalInstance.instances).toHaveLength(1)
    })
  })
})
