import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SessionGrid } from './SessionGrid'
import type { GroupDTO, SessionDTO } from '../../lib/ipc'
import {
  MockTerminalInstance,
  resetXtermTestDoubles,
  stubObserverGlobals,
} from '../../lib/terminal/testHelpers'

/**
 * `SessionGrid` integration tests (design.md §7/§8, task-board.md T31).
 *
 * The critical correctness requirement under test here (story 10 AC): a
 * session's live terminal must never be lost — collapsing/reordering a
 * group, or switching grouping mode entirely, is purely a visual reflow.
 * Verified two ways, matching `SessionGrid.tsx`'s own module doc:
 *  1. Collapse/reorder WITHIN a stable set of group identities: asserted
 *     via real DOM-node reference equality (`toBe`), not just visual
 *     text/attribute assertions — a genuine remount would produce a NEW
 *     DOM node even if the text looks identical.
 *  2. Grouping-MODE switch (which genuinely changes which `LayoutGrid`
 *     instance a session belongs to): asserted at the `lib/terminal`
 *     terminal-host level — no second `MockTerminalInstance` (xterm.js)
 *     is ever constructed for the same session id, proving the expensive
 *     resource this AC actually protects survives even when the
 *     `SessionCard`'s own React subtree remounts.
 *
 * `react-grid-layout` is mocked at its boundary, mirroring
 * `layout-engine/LayoutGrid.test.tsx`'s own established convention in
 * this codebase (a real, complex third-party DOM library not meaningfully
 * exercisable under happy-dom) — `LayoutGrid`'s own logic is otherwise
 * real and unmocked.
 */

vi.mock('react-grid-layout', async () => {
  const React = await import('react')
  function MockGridLayout(props: Record<string, unknown>) {
    return React.createElement('div', { 'data-testid': 'mock-rgl' }, props.children as React.ReactNode)
  }
  return {
    default: MockGridLayout,
    WidthProvider: (Component: unknown) => Component,
  }
})

vi.mock('@xterm/xterm', async () => {
  const { MockTerminalInstance: Mock } = await import('../../lib/terminal/testHelpers')
  return { Terminal: Mock }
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
  folderPath: '/dev/backend',
  repo: 'backend-repo',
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

beforeEach(() => {
  resetXtermTestDoubles()
  stubObserverGlobals()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SessionGrid', () => {
  it('renders a group header + session card per folder group (default mode)', () => {
    render(
      <SessionGrid
        sessions={[
          makeSession({ id: 's1', folderPath: '/dev/backend' }),
          makeSession({ id: 's2', folderPath: '/dev/backend' }),
          makeSession({ id: 's3', folderPath: '/dev/frontend' }),
        ]}
      />,
    )

    const groups = screen.getAllByTestId('session-group')
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveTextContent('backend/')
    expect(groups[0]).toHaveTextContent('(2)')
    expect(groups[1]).toHaveTextContent('frontend/')
    expect(screen.getAllByTestId('session-card')).toHaveLength(3)
  })

  it('collapsing a group does NOT remount the session card (DOM node identity + terminal host preserved)', () => {
    // Unique session id (not reused by any other `it()` in this file) —
    // `lib/terminal`'s terminal-host registry is a module-level singleton
    // shared across the whole test file, so reusing a literal id across
    // independent tests would couple them together via that shared state.
    const sessions = [makeSession({ id: 'collapse-sess', folderPath: '/dev/backend' })]
    const { rerender } = render(
      <SessionGrid sessions={sessions} groupingMode="folder" isGroupCollapsed={() => false} />,
    )

    const cardBefore = screen.getByTestId('session-card')
    expect(MockTerminalInstance.instances).toHaveLength(1)

    rerender(<SessionGrid sessions={sessions} groupingMode="folder" isGroupCollapsed={() => true} />)

    const cardAfter = screen.getByTestId('session-card')
    expect(cardAfter).toBe(cardBefore)
    expect(MockTerminalInstance.instances).toHaveLength(1)
    expect(MockTerminalInstance.instances[0].disposed).toBe(false)
  })

  it('reordering custom groups does NOT remount any session card', () => {
    const sessions = [
      makeSession({ id: 'reorder-sess-1', folderPath: '/dev/one' }),
      makeSession({ id: 'reorder-sess-2', folderPath: '/dev/two' }),
    ]
    const groupA: GroupDTO = {
      id: 'ga',
      viewId: 'v1',
      name: 'A',
      position: 0,
      collapsed: false,
      members: ['/dev/one'],
    }
    const groupB: GroupDTO = {
      id: 'gb',
      viewId: 'v1',
      name: 'B',
      position: 1,
      collapsed: false,
      members: ['/dev/two'],
    }

    const { rerender } = render(
      <SessionGrid sessions={sessions} groupingMode="custom" customGroups={[groupA, groupB]} />,
    )

    const item1Before = document.querySelector('[data-session-id="reorder-sess-1"]')
    const item2Before = document.querySelector('[data-session-id="reorder-sess-2"]')
    expect(item1Before).not.toBeNull()
    expect(item2Before).not.toBeNull()
    expect(MockTerminalInstance.instances).toHaveLength(2)

    // Reorder: B now comes first (as a real group-reorder would produce).
    rerender(
      <SessionGrid
        sessions={sessions}
        groupingMode="custom"
        customGroups={[
          { ...groupB, position: 0 },
          { ...groupA, position: 1 },
        ]}
      />,
    )

    const item1After = document.querySelector('[data-session-id="reorder-sess-1"]')
    const item2After = document.querySelector('[data-session-id="reorder-sess-2"]')
    expect(item1After).toBe(item1Before)
    expect(item2After).toBe(item2Before)
    expect(MockTerminalInstance.instances).toHaveLength(2)
  })

  it('switching grouping mode does NOT recreate a session\'s terminal host, even though its LayoutGrid parent changes', () => {
    const sessions = [makeSession({ id: 'mode-switch-sess', folderPath: '/dev/backend', repo: 'backend-repo' })]
    const { rerender } = render(<SessionGrid sessions={sessions} groupingMode="folder" />)

    expect(MockTerminalInstance.instances).toHaveLength(1)
    const instance = MockTerminalInstance.instances[0]

    rerender(<SessionGrid sessions={sessions} groupingMode="repository" />)

    // Still exactly one xterm.js instance ever constructed for this
    // session — `lib/terminal`'s registry reparented the SAME instance
    // rather than recreating it, even though the session moved from a
    // "folder" LayoutGrid to a "repository" LayoutGrid (a different React
    // parent by construction).
    expect(MockTerminalInstance.instances).toHaveLength(1)
    expect(MockTerminalInstance.instances[0]).toBe(instance)
    expect(instance.disposed).toBe(false)
  })

  it('re-clusters correctly across every grouping mode without losing any session', () => {
    const sessions = [
      makeSession({ id: 's1', folderPath: '/dev/backend', repo: 'r1', profile: 'work', branch: 'main', status: 'running' }),
      makeSession({ id: 's2', folderPath: '/dev/frontend', repo: 'r2', profile: 'personal', branch: 'feature', status: 'crashed' }),
    ]

    for (const mode of ['folder', 'repository', 'profile', 'branch', 'status'] as const) {
      const { unmount } = render(<SessionGrid sessions={sessions} groupingMode={mode} />)
      expect(screen.getAllByTestId('session-card')).toHaveLength(2)
      unmount()
    }
  })

  it('wires Move-to-Group through to each card\'s overflow menu', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    const groupA: GroupDTO = { id: 'ga', viewId: 'v1', name: 'A', position: 0, collapsed: false, members: [] }
    const sessions = [makeSession({ id: 's1', folderPath: '/dev/backend' })]

    render(
      <SessionGrid
        sessions={sessions}
        groupingMode="folder"
        moveToGroup={{ groups: [groupA], onMove, onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    await user.click(screen.getByTestId('move-to-group-option-ga'))

    expect(onMove).toHaveBeenCalledWith(sessions[0], 'ga')
  })

  it('custom mode: session with no group membership renders under the synthetic Ungrouped bucket', () => {
    const sessions = [makeSession({ id: 's1', folderPath: '/dev/unassigned' })]
    render(<SessionGrid sessions={sessions} groupingMode="custom" customGroups={[]} />)

    const groups = screen.getAllByTestId('session-group')
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveTextContent('Ungrouped')
  })
})
