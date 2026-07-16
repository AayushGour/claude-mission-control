import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Terminal } from './Terminal'
import { __resetTerminalRegistryForTests } from '../../lib/terminal/terminalHost'
import {
  MockTerminalInstance,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from '../../lib/terminal/testHelpers'

/**
 * `Terminal` is now a thin card-styled wrapper around the shared
 * `lib/terminal` host (T32) — the xterm.js wiring/data-flow/off-screen-
 * throttle/keyboard-trap-escape/dispose behavior it used to own directly
 * is tested once, at the shared-host level, in
 * `lib/terminal/terminalHost.test.ts` and `lib/terminal/TerminalView.test.tsx`
 * (not duplicated here — coding-standards.md DRY). These tests only cover
 * what THIS component still owns: passing the session ID through and
 * applying the card's own container styling/test id. Still mocks
 * `@xterm/xterm`/`@xterm/addon-fit`/`lib/ipc` because `Terminal` ->
 * `TerminalView` -> `terminalHost` transitively creates a real xterm
 * instance (happy-dom has no canvas support).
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
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribePTYData: vi.fn(() => vi.fn()),
  },
}))

describe('Terminal (session-card wrapper)', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    __resetTerminalRegistryForTests()
    stubObserverGlobals()
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders the shared terminal host with the card container test id', () => {
    render(<Terminal sessionID="sess-1" />)
    expect(screen.getByTestId('session-terminal')).toBeInTheDocument()
  })

  it('applies the card-specific container styling', () => {
    render(<Terminal sessionID="sess-1" />)
    expect(screen.getByTestId('session-terminal').className).toContain('rounded-b-lg')
  })

  it('labels the terminal region for assistive tech', () => {
    render(<Terminal sessionID="sess-1" />)
    expect(screen.getByRole('group', { name: 'Embedded terminal' })).toBeInTheDocument()
  })

  it('opens a real xterm instance for the given session (shared host wiring intact)', () => {
    render(<Terminal sessionID="sess-1" />)
    expect(MockTerminalInstance.instances).toHaveLength(1)
  })
})
