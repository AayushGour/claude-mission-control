import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorTabStrip } from './EditorTabStrip'
import type { EditorTab } from './useEditorTabs'

function makeTab(path: string, overrides: Partial<EditorTab> = {}): EditorTab {
  const name = path.split('/').pop() ?? path
  return {
    path,
    name,
    language: 'plaintext',
    loadState: 'ready',
    model: {},
    recentlyChanged: false,
    lastActivatedAt: 0,
    ...overrides,
  }
}

describe('EditorTabStrip', () => {
  afterEach(() => cleanup())

  it('renders nothing when there are no open tabs', () => {
    render(<EditorTabStrip tabs={[]} activePath={null} onActivate={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('renders one role="tab" per open file, marking the active one', () => {
    const tabs = [
      makeTab('/repo/a.ts', { lastActivatedAt: 1 }),
      makeTab('/repo/b.ts', { lastActivatedAt: 2 }),
    ]
    render(
      <EditorTabStrip tabs={tabs} activePath="/repo/b.ts" onActivate={vi.fn()} onClose={vi.fn()} />,
    )
    const tablist = screen.getByRole('tablist', { name: 'Open files' })
    const tabEls = within(tablist).getAllByRole('tab')
    expect(tabEls).toHaveLength(2)
    expect(screen.getByRole('tab', { name: 'a.ts' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'b.ts' })).toHaveAttribute('aria-selected', 'true')
  })

  it('clicking a tab activates it', async () => {
    const user = userEvent.setup()
    const onActivate = vi.fn()
    const tabs = [
      makeTab('/repo/a.ts', { lastActivatedAt: 1 }),
      makeTab('/repo/b.ts', { lastActivatedAt: 2 }),
    ]
    render(
      <EditorTabStrip
        tabs={tabs}
        activePath="/repo/b.ts"
        onActivate={onActivate}
        onClose={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('tab', { name: 'a.ts' }))
    expect(onActivate).toHaveBeenCalledWith('/repo/a.ts')
  })

  it('the close button is always present in the DOM (keyboard-reachable, never hover-only, AC-B1)', () => {
    const tabs = [makeTab('/repo/a.ts')]
    render(
      <EditorTabStrip tabs={tabs} activePath="/repo/a.ts" onActivate={vi.fn()} onClose={vi.fn()} />,
    )
    // Present regardless of hover state — visibility is CSS opacity only.
    expect(screen.getByRole('button', { name: 'Close a.ts' })).toBeInTheDocument()
  })

  it('clicking close calls onClose without also activating the tab (event does not bubble to the row)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onActivate = vi.fn()
    const tabs = [makeTab('/repo/a.ts')]
    render(
      <EditorTabStrip
        tabs={tabs}
        activePath="/repo/a.ts"
        onActivate={onActivate}
        onClose={onClose}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Close a.ts' }))
    expect(onClose).toHaveBeenCalledWith('/repo/a.ts')
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('Delete key on a focused tab closes it', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const tabs = [makeTab('/repo/a.ts')]
    render(
      <EditorTabStrip tabs={tabs} activePath="/repo/a.ts" onActivate={vi.fn()} onClose={onClose} />,
    )
    const tab = screen.getByRole('tab', { name: 'a.ts' })
    tab.focus()
    await user.keyboard('{Delete}')
    expect(onClose).toHaveBeenCalledWith('/repo/a.ts')
  })

  it('shows the "recently changed" dot when not hovered/focused, and the close control is still reachable', () => {
    const tabs = [makeTab('/repo/a.ts', { recentlyChanged: true })]
    render(
      <EditorTabStrip tabs={tabs} activePath="/repo/a.ts" onActivate={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.getByTestId('editor-tab-recently-changed-/repo/a.ts')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close a.ts' })).toBeInTheDocument()
  })

  it('does not show the "recently changed" dot when the write has not landed / already faded', () => {
    const tabs = [makeTab('/repo/a.ts', { recentlyChanged: false })]
    render(
      <EditorTabStrip tabs={tabs} activePath="/repo/a.ts" onActivate={vi.fn()} onClose={vi.fn()} />,
    )
    expect(screen.queryByTestId('editor-tab-recently-changed-/repo/a.ts')).not.toBeInTheDocument()
  })

  it('collapses excess tabs into an overflow dropdown when the measured width only fits fewer than are open', async () => {
    const user = userEvent.setup()
    const onActivate = vi.fn()
    const tabs = [
      makeTab('/repo/a.ts', { lastActivatedAt: 1 }),
      makeTab('/repo/b.ts', { lastActivatedAt: 2 }),
      makeTab('/repo/c.ts', { lastActivatedAt: 3 }),
    ]
    // width 320 / estimated 160px per tab = 2 visible.
    render(
      <EditorTabStrip
        tabs={tabs}
        activePath="/repo/c.ts"
        onActivate={onActivate}
        onClose={vi.fn()}
        measuredWidthPx={320}
      />,
    )
    // Least recently used (a.ts) collapses into overflow; b.ts/c.ts stay visible.
    expect(screen.getByRole('tab', { name: 'b.ts' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'c.ts' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'a.ts' })).not.toBeInTheDocument()

    const trigger = screen.getByTestId('editor-tab-overflow-trigger')
    expect(trigger).toHaveTextContent('1 more')
    await user.click(trigger)
    await user.click(screen.getByTestId('editor-tab-overflow-option-/repo/a.ts'))
    expect(onActivate).toHaveBeenCalledWith('/repo/a.ts')
  })

  it('falls back to a fixed max-visible count when the width has not been measured yet', () => {
    const tabs = Array.from({ length: 8 }, (_, i) =>
      makeTab(`/repo/f${i}.ts`, { lastActivatedAt: i }),
    )
    render(
      <EditorTabStrip
        tabs={tabs}
        activePath="/repo/f7.ts"
        onActivate={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    // EDITOR_TAB_MAX_VISIBLE_FALLBACK = 6 — 8 open, 2 overflow.
    expect(screen.getByTestId('editor-tab-overflow-trigger')).toHaveTextContent('2 more')
  })
})
