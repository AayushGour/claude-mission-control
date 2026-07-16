import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SessionCard } from './SessionCard'
import { closeSession, eventRegistry, writeToSession, type SessionDTO } from '../../lib/ipc'
import { __resetTerminalRegistryForTests } from '../../lib/terminal/terminalHost'
import {
  MockTerminalInstance,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from '../../lib/terminal/testHelpers'

/**
 * Integration-ish tests for the composed Session Card (design.md §2).
 * Mocks `@xterm/xterm`/`@xterm/addon-fit` (external rendering deps, see
 * `testHelpers.ts`) and the `lib/ipc` seam (coding-standards.md — never
 * call real bound methods in unit tests). The embedded `Terminal` is
 * *not* mocked here, so the PTY-data/keystroke assertions below exercise
 * the real card -> Terminal -> lib/ipc wiring end to end.
 */

// vi.mock factories are hoisted above imports, so referencing the
// imported mock classes directly here would hit a TDZ error — dynamic
// `import()` inside the factory sidesteps that (vitest docs: "vi.mock"
// hoisting caveat).
vi.mock('@xterm/xterm', async () => {
  const { MockTerminalInstance } = await import('../../lib/terminal/testHelpers')
  return { Terminal: MockTerminalInstance }
})

vi.mock('@xterm/addon-fit', async () => {
  const { MockFitAddonInstance } = await import('../../lib/terminal/testHelpers')
  return { FitAddon: MockFitAddonInstance }
})

vi.mock('../../lib/ipc', () => ({
  closeSession: vi.fn().mockResolvedValue(undefined),
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribePTYData: vi.fn(() => vi.fn()),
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

function makeSession(overrides: Partial<SessionDTO> = {}): SessionDTO {
  return { ...baseSession, ...overrides }
}

describe('SessionCard', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
    vi.mocked(closeSession).mockResolvedValue(undefined)
    vi.mocked(writeToSession).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('status states', () => {
    it.each([
      ['just-launched', 'Just Launched'],
      ['running', 'Running'],
      ['needs-input', 'Needs Input'],
      ['finished', 'Finished'],
      ['crashed', 'Crashed'],
    ] as const)('renders the %s state with label "%s"', (status, label) => {
      render(<SessionCard session={makeSession({ status })} />)
      expect(screen.getByTestId('session-card')).toHaveAttribute('data-status', status)
      expect(screen.getByText(label)).toBeInTheDocument()
    })

    it('shows a "Just Launched" pill next to the title for just-launched sessions', () => {
      render(<SessionCard session={makeSession({ status: 'just-launched' })} />)
      expect(screen.getByTestId('just-launched-pill')).toBeInTheDocument()
    })

    it('gives needs-input a colored left border (redundant coding, AC-A2)', () => {
      render(<SessionCard session={makeSession({ status: 'needs-input' })} />)
      expect(screen.getByTestId('session-card').className).toContain('border-status-needsInput')
    })

    it('gives crashed a colored left border and a triangle-alert icon, not a plain dot (AC-A2)', () => {
      render(<SessionCard session={makeSession({ status: 'crashed' })} />)
      expect(screen.getByTestId('session-card').className).toContain('border-status-crashed')
      expect(screen.getByTestId('status-alert-icon')).toBeInTheDocument()
      expect(screen.queryByTestId('status-dot')).not.toBeInTheDocument()
    })

    it('running has no left border (transparent) and a plain dot', () => {
      render(<SessionCard session={makeSession({ status: 'running' })} />)
      expect(screen.getByTestId('session-card').className).toContain('border-transparent')
      expect(screen.getByTestId('status-dot')).toBeInTheDocument()
    })

    it('only shows the Kill button for statuses where the process is alive', () => {
      const { rerender } = render(<SessionCard session={makeSession({ status: 'running' })} />)
      expect(screen.getByTestId('kill-button')).toBeInTheDocument()

      rerender(<SessionCard session={makeSession({ status: 'finished' })} />)
      expect(screen.queryByTestId('kill-button')).not.toBeInTheDocument()
    })
  })

  describe('context-usage indicator', () => {
    it.each([
      [59, 'green'],
      [60, 'yellow'],
      [80, 'orange'],
      [93, 'red'],
    ] as const)('renders the %i%% boundary in the %s band', (percent, band) => {
      render(<SessionCard session={makeSession({ contextCurrent: percent, contextMax: 100 })} />)
      expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', band)
    })
  })

  describe('notification behavior (design.md §2.3)', () => {
    it('renders the notification cluster when there is a pending trigger', () => {
      render(<SessionCard session={makeSession({ notificationState: 'needs-input' })} />)
      expect(screen.getByTestId('notification-cluster')).toBeInTheDocument()
    })

    it('renders nothing when there is no pending notification', () => {
      render(<SessionCard session={makeSession({ notificationState: '' })} />)
      expect(screen.queryByTestId('notification-cluster')).not.toBeInTheDocument()
    })

    it('clears the notification badge the instant the card receives focus', async () => {
      const user = userEvent.setup()
      render(<SessionCard session={makeSession({ notificationState: 'needs-input' })} />)
      expect(screen.getByTestId('notification-cluster')).toBeInTheDocument()

      await user.click(screen.getByTestId('expand-button'))
      // Clicking the Expand button also focuses it, which should already
      // clear the badge — assert directly on focus below for precision.
      expect(screen.queryByTestId('notification-cluster')).not.toBeInTheDocument()
    })

    it('clears the notification badge on focus without requiring Expand', () => {
      render(<SessionCard session={makeSession({ notificationState: 'crashed' })} />)
      // React 17+ implements onFocus via a delegated, bubbling "focusin"
      // listener (native "focus" itself doesn't bubble) — fireEvent.focusIn
      // is the accurate simulation of a descendant gaining focus.
      fireEvent.focusIn(screen.getByTestId('kill-button'))
      expect(screen.queryByTestId('notification-cluster')).not.toBeInTheDocument()
    })

    it('re-arms when a genuinely new notification arrives after being cleared', () => {
      const { rerender } = render(
        <SessionCard session={makeSession({ notificationState: 'needs-input' })} />,
      )
      // React 17+ implements onFocus via a delegated, bubbling "focusin"
      // listener (native "focus" itself doesn't bubble) — fireEvent.focusIn
      // is the accurate simulation of a descendant gaining focus.
      fireEvent.focusIn(screen.getByTestId('kill-button'))
      expect(screen.queryByTestId('notification-cluster')).not.toBeInTheDocument()

      rerender(<SessionCard session={makeSession({ notificationState: 'crashed' })} />)
      expect(screen.getByTestId('notification-cluster')).toBeInTheDocument()
    })

    it('caps stacked icons and shows a "+N" overflow chip beyond the max', () => {
      render(
        <SessionCard
          session={makeSession({ notificationState: 'needs-input,crashed,context-limit' })}
        />,
      )
      expect(screen.getByTestId('notification-overflow-chip')).toHaveTextContent('+1')
    })
  })

  describe('embedded terminal (through the mocked lib/ipc layer)', () => {
    it('renders PTY output pushed through the subscribed pty:data event', () => {
      render(<SessionCard session={makeSession({ id: 'sess-99' })} />)
      expect(eventRegistry.subscribePTYData).toHaveBeenCalledWith('sess-99', expect.any(Function))

      const handler = vi.mocked(eventRegistry.subscribePTYData).mock.calls[0][1]
      handler('$ claude\n')

      expect(MockTerminalInstance.instances[0].writeCalls).toContain('$ claude\n')
    })

    it('sends user keystrokes to writeToSession for the correct session ID', () => {
      render(<SessionCard session={makeSession({ id: 'sess-99' })} />)
      const term = MockTerminalInstance.instances[0]

      term.onDataHandler?.('echo hi\n')

      expect(writeToSession).toHaveBeenCalledWith('sess-99', 'echo hi\n')
    })
  })

  describe('other elements', () => {
    it('falls back to "Untitled session — <folder>" when title is empty', () => {
      render(<SessionCard session={makeSession({ title: '', folderPath: '/x/y/my-folder' })} />)
      expect(screen.getByText('Untitled session — my-folder')).toBeInTheDocument()
    })

    it('shows an em dash for branch when the folder is not a git repo', () => {
      render(<SessionCard session={makeSession({ branch: '' })} />)
      expect(screen.getByTestId('branch-chip')).toHaveTextContent('—')
    })

    it('renders the profile chip', () => {
      render(<SessionCard session={makeSession({ profile: 'personal' })} />)
      expect(screen.getByTestId('profile-chip')).toHaveTextContent('personal')
    })

    it('confirms before killing, and calls closeSession only on confirm', async () => {
      const user = userEvent.setup()
      // happy-dom doesn't implement window.confirm out of the box, so
      // there's nothing for vi.spyOn to wrap — stub it directly instead
      // (AC-C4: destructive actions require an explicit confirm step).
      const confirmMock = vi.fn().mockReturnValue(true)
      vi.stubGlobal('confirm', confirmMock)
      render(<SessionCard session={makeSession({ id: 'sess-kill', status: 'running' })} />)

      await user.click(screen.getByTestId('kill-button'))

      expect(confirmMock).toHaveBeenCalled()
      expect(closeSession).toHaveBeenCalledWith('sess-kill')
    })

    it('does not kill when the confirm dialog is dismissed', async () => {
      const user = userEvent.setup()
      vi.stubGlobal('confirm', vi.fn().mockReturnValue(false))
      render(<SessionCard session={makeSession({ status: 'running' })} />)

      await user.click(screen.getByTestId('kill-button'))

      expect(closeSession).not.toHaveBeenCalled()
    })

    it('calls the onExpand callback when Expand is clicked', async () => {
      const user = userEvent.setup()
      const onExpand = vi.fn()
      const session = makeSession()
      render(<SessionCard session={session} onExpand={onExpand} />)

      await user.click(screen.getByTestId('expand-button'))

      expect(onExpand).toHaveBeenCalledWith(session)
    })

    it('does not throw when Expand is clicked with no onExpand handler (Phase 1 no-op stub)', async () => {
      const user = userEvent.setup()
      render(<SessionCard session={makeSession()} />)
      await user.click(screen.getByTestId('expand-button'))
      expect(screen.getByTestId('expand-button')).toBeInTheDocument()
    })
  })
})
