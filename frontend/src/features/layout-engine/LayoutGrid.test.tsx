import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LayoutGrid } from './LayoutGrid'
import type { LayoutItem } from './types'
import { DEFAULT_ITEM_H, DEFAULT_ITEM_W, MIN_ITEM_H, MIN_ITEM_W } from './constants'
import type { SessionDTO } from '../../lib/ipc'
import { closeSession, writeToSession } from '../../lib/ipc'
import { resetXtermTestDoubles, stubObserverGlobals } from '../../lib/terminal/testHelpers'

/**
 * `LayoutGrid` integration tests (design.md §6, T30). `react-grid-layout`
 * itself is mocked — it's a real, complex third-party DOM library whose
 * own pointer-drag mechanics (mouse-event tracking, `getBoundingClientRect`
 * measurement) aren't meaningfully exercisable under happy-dom, and this
 * codebase's own convention (`@xterm/xterm` in `SessionCard.test.tsx`) is
 * to mock external rendering libraries at their boundary and test THIS
 * component's own logic against them — the "one commit per gesture, never
 * per-frame" contract lives entirely in which RGL callback props
 * `LayoutGrid` wires (`onDragStop`/`onResizeStop`) and what it does when
 * they fire, which is exactly what these tests exercise. Real xterm.js
 * instances mount underneath each `SessionCard` (not mocked away, same as
 * `SessionCard.test.tsx`), so the card content itself is genuinely
 * rendered, not stubbed.
 *
 * NOT covered here (per task spec — "60fps isn't something you can assert
 * in a unit test, say so, don't fake it"): actual frame-rate/GPU-compositing
 * behavior during a real pointer drag. That requires real hardware +
 * WebKitGTK/Linux per D24's own spike findings — flagged as a T36 (tester)
 * real-hardware verification item, not attempted here.
 */

let latestGridProps: Record<string, unknown> | null = null

vi.mock('react-grid-layout', async () => {
  const React = await import('react')
  function MockGridLayout(props: Record<string, unknown>) {
    latestGridProps = props
    return React.createElement(
      'div',
      { 'data-testid': 'mock-rgl' },
      props.children as React.ReactNode,
    )
  }
  return {
    default: MockGridLayout,
    WidthProvider: (Component: unknown) => Component,
  }
})

vi.mock('../../lib/ipc', () => ({
  closeSession: vi.fn().mockResolvedValue(undefined),
  writeToSession: vi.fn().mockResolvedValue(undefined),
  resizeSession: vi.fn().mockResolvedValue(undefined),
  eventRegistry: {
    subscribePTYData: vi.fn(() => vi.fn()),
  },
}))

function item(overrides: Partial<LayoutItem> = {}): LayoutItem {
  return {
    i: 'sess-1',
    x: 0,
    y: 0,
    w: DEFAULT_ITEM_W,
    h: DEFAULT_ITEM_H,
    minW: MIN_ITEM_W,
    minH: MIN_ITEM_H,
    ...overrides,
  }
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

describe('LayoutGrid', () => {
  beforeEach(() => {
    resetXtermTestDoubles()
    stubObserverGlobals()
    latestGridProps = null
    vi.clearAllMocks()
    vi.mocked(closeSession).mockResolvedValue(undefined)
    vi.mocked(writeToSession).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders every session as a card inside the grid', () => {
    const sessions = [makeSession({ id: 'sess-1' }), makeSession({ id: 'sess-2' })]
    const items = [item({ i: 'sess-1' }), item({ i: 'sess-2', x: 4 })]

    render(<LayoutGrid sessions={sessions} items={items} onCommit={vi.fn()} />)

    expect(screen.getAllByTestId('session-card')).toHaveLength(2)
  })

  it('design.md §6.4 — collapse hides the grid visually (aria-hidden) without unmounting its cards', () => {
    const sessions = [makeSession({ id: 'sess-1' })]
    render(
      <LayoutGrid sessions={sessions} items={[item()]} onCommit={vi.fn()} collapsed />,
    )

    expect(screen.getByTestId('layout-grid')).toHaveAttribute('aria-hidden', 'true')
    // Still mounted — the card (and its live terminal) isn't destroyed.
    expect(screen.getByTestId('session-card')).toBeInTheDocument()
  })

  describe('commit-on-drag-end (D24)', () => {
    it('never wires a per-frame commit path (no onDrag/onResize props passed to react-grid-layout)', () => {
      const sessions = [makeSession()]
      render(<LayoutGrid sessions={sessions} items={[item()]} onCommit={vi.fn()} />)

      expect(latestGridProps?.onDrag).toBeUndefined()
      expect(latestGridProps?.onResize).toBeUndefined()
      expect(typeof latestGridProps?.onDragStop).toBe('function')
      expect(typeof latestGridProps?.onResizeStop).toBe('function')
    })

    it('commits exactly once when a pointer drag ends (onDragStop), not before', () => {
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' }), makeSession({ id: 'sess-2' })]
      const items = [item({ i: 'sess-1', x: 0 }), item({ i: 'sess-2', x: 4 })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)
      expect(onCommit).not.toHaveBeenCalled()

      const onDragStop = latestGridProps?.onDragStop as (layout: LayoutItem[]) => void
      onDragStop([
        { i: 'sess-1', x: 4, y: 0, w: DEFAULT_ITEM_W, h: DEFAULT_ITEM_H },
        { i: 'sess-2', x: 0, y: 0, w: DEFAULT_ITEM_W, h: DEFAULT_ITEM_H },
      ])

      expect(onCommit).toHaveBeenCalledTimes(1)
      const committed = onCommit.mock.calls[0][0] as LayoutItem[]
      expect(committed.find((i) => i.i === 'sess-1')).toMatchObject({ x: 4 })
      expect(committed.find((i) => i.i === 'sess-2')).toMatchObject({ x: 0 })
    })

    it('commits exactly once when a pointer resize ends (onResizeStop)', () => {
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1' })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const onResizeStop = latestGridProps?.onResizeStop as (layout: LayoutItem[]) => void
      onResizeStop([{ i: 'sess-1', x: 0, y: 0, w: 6, h: 16 }])

      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(onCommit.mock.calls[0][0][0]).toMatchObject({ w: 6, h: 16 })
    })

    it('uses the documented no-hand-rolled-throttle config: useCSSTransforms default + compactType null (D24/pin design note)', () => {
      render(<LayoutGrid sessions={[makeSession()]} items={[item()]} onCommit={vi.fn()} />)
      expect(latestGridProps?.useCSSTransforms).toBe(true)
      expect(latestGridProps?.compactType).toBeNull()
    })
  })

  describe('pin (design.md §6.3)', () => {
    it('toggling Pin from the overflow menu persists via the same onCommit path, once', async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1' })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      await user.click(screen.getByTestId('overflow-trigger'))
      await user.click(screen.getByTestId('overflow-item-pin'))

      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(onCommit.mock.calls[0][0][0]).toMatchObject({ i: 'sess-1', pinned: true })
    })

    it("pinning one card never changes another card's position (exempt from reflow)", async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' }), makeSession({ id: 'sess-2' })]
      const items = [
        item({ i: 'sess-1', x: 0, y: 0 }),
        item({ i: 'sess-2', x: 4, y: 8, pinned: false }),
      ]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const cards = screen.getAllByTestId('session-card')
      await user.click(within(cards[0]).getByTestId('overflow-trigger'))
      await user.click(within(cards[0]).getByTestId('overflow-item-pin'))

      const committed = onCommit.mock.calls[0][0] as LayoutItem[]
      expect(committed.find((i) => i.i === 'sess-2')).toEqual(items[1])
    })

    it('shows the pin badge once pinned, and the overflow item label flips to Unpin', async () => {
      const user = userEvent.setup()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1', pinned: true })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={vi.fn()} />)

      expect(screen.getByTestId('pin-badge')).toBeInTheDocument()

      await user.click(screen.getByTestId('overflow-trigger'))
      expect(screen.getByTestId('overflow-item-pin')).toHaveTextContent('Unpin')
    })
  })

  describe('keyboard-operable alternative (design.md §6.6, WCAG 2.5.7/2.1.1)', () => {
    it('moves a card with the arrow keys and commits on Enter, same as a pointer drag would', async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1', x: 0, y: 0 })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const handle = screen.getByTestId('layout-drag-handle')
      handle.focus()
      await user.keyboard('{Enter}') // enter move mode
      expect(screen.getByRole('status')).toHaveTextContent(/Moving/)

      await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}')
      expect(onCommit).not.toHaveBeenCalled() // not committed until Enter

      await user.keyboard('{Enter}') // commit

      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(onCommit.mock.calls[0][0][0]).toMatchObject({ x: 2, y: 1 })
    })

    it('Escape cancels a move without committing', async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1', x: 0, y: 0 })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const handle = screen.getByTestId('layout-drag-handle')
      handle.focus()
      await user.keyboard('{Enter}{ArrowRight}{Escape}')

      expect(onCommit).not.toHaveBeenCalled()
    })

    it('resizes a card with the arrow keys and commits on Enter', async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1', w: DEFAULT_ITEM_W, h: DEFAULT_ITEM_H })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const resizeHandle = screen.getByTestId('layout-resize-handle')
      resizeHandle.focus()
      await user.keyboard('{Enter}') // enter resize mode
      expect(screen.getByRole('status')).toHaveTextContent(/Resizing/)

      await user.keyboard('{ArrowRight}{ArrowDown}{Enter}')

      expect(onCommit).toHaveBeenCalledTimes(1)
      expect(onCommit.mock.calls[0][0][0]).toMatchObject({
        w: DEFAULT_ITEM_W + 1,
        h: DEFAULT_ITEM_H + 1,
      })
    })

    it('Shift+Arrow resizes by the larger step', async () => {
      const user = userEvent.setup()
      const onCommit = vi.fn()
      const sessions = [makeSession({ id: 'sess-1' })]
      const items = [item({ i: 'sess-1', w: DEFAULT_ITEM_W, h: DEFAULT_ITEM_H })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={onCommit} />)

      const resizeHandle = screen.getByTestId('layout-resize-handle')
      resizeHandle.focus()
      await user.keyboard('{Enter}')
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}')
      await user.keyboard('{Enter}')

      expect(onCommit.mock.calls[0][0][0]).toMatchObject({ w: DEFAULT_ITEM_W + 2 })
    })

    it('only one card can be in move mode at a time', async () => {
      const user = userEvent.setup()
      const sessions = [
        makeSession({ id: 'sess-1', title: 'Refactor auth middleware' }),
        makeSession({ id: 'sess-2', title: 'Write onboarding docs' }),
      ]
      const items = [item({ i: 'sess-1' }), item({ i: 'sess-2', x: 4 })]

      render(<LayoutGrid sessions={sessions} items={items} onCommit={vi.fn()} />)

      const handles = screen.getAllByTestId('layout-drag-handle')
      handles[0].focus()
      await user.keyboard('{Enter}')
      expect(screen.getByRole('status')).toHaveTextContent('Refactor auth middleware')

      // A second card's handle receiving Enter while another is already
      // active must NOT also enter move mode (design.md §6.6).
      handles[1].focus()
      await user.keyboard('{Enter}')
      expect(screen.getByRole('status')).toHaveTextContent('Refactor auth middleware')
    })
  })
})
