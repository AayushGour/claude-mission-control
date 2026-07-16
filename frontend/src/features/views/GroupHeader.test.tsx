import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GroupHeader } from './GroupHeader'
import type { SessionGroup } from '../dashboard/groupSessions'

afterEach(() => {
  cleanup()
})

function derivedGroup(overrides: Partial<SessionGroup> = {}): SessionGroup {
  return { label: 'cmc-backend/', sessions: [], collapsed: false, ...overrides }
}

function customGroup(overrides: Partial<SessionGroup> = {}): SessionGroup {
  return { label: 'My Group', sessions: [], groupId: 'group-1', collapsed: false, ...overrides }
}

describe('GroupHeader', () => {
  it('renders the label and session count', () => {
    render(
      <GroupHeader
        group={derivedGroup({ sessions: [{} as never, {} as never] })}
        groupingMode="folder"
        collapsed={false}
        onToggleCollapse={vi.fn()}
      />,
    )
    expect(screen.getByTestId('group-label')).toHaveTextContent('cmc-backend/')
    expect(screen.getByTestId('group-count')).toHaveTextContent('(2)')
  })

  it('shows the expand chevron when collapsed and toggles on click', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = vi.fn()
    render(
      <GroupHeader
        group={derivedGroup()}
        groupingMode="folder"
        collapsed
        onToggleCollapse={onToggleCollapse}
      />,
    )

    const toggle = screen.getByTestId('group-collapse-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
  })

  it('does not render Rename/Delete for derived groups (no onRename/onDelete supplied)', () => {
    render(
      <GroupHeader
        group={derivedGroup()}
        groupingMode="folder"
        collapsed={false}
        onToggleCollapse={vi.fn()}
      />,
    )
    expect(screen.queryByTestId('group-overflow-trigger')).not.toBeInTheDocument()
  })

  it('does not render Rename/Delete for the synthetic Ungrouped bucket even in custom mode', () => {
    render(
      <GroupHeader
        group={customGroup({ label: 'Ungrouped', groupId: undefined, isUngrouped: true })}
        groupingMode="custom"
        collapsed={false}
        onToggleCollapse={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.queryByTestId('group-overflow-trigger')).not.toBeInTheDocument()
  })

  it('renders Rename/Delete for a real custom group and wires Rename', async () => {
    const user = userEvent.setup()
    const onRename = vi.fn()
    render(
      <GroupHeader
        group={customGroup()}
        groupingMode="custom"
        collapsed={false}
        onToggleCollapse={vi.fn()}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    )

    await user.click(screen.getByTestId('group-overflow-trigger'))
    await user.click(screen.getByTestId('group-rename-action'))

    const input = screen.getByTestId('group-rename-input')
    await user.clear(input)
    await user.type(input, 'Renamed Group{Enter}')

    expect(onRename).toHaveBeenCalledWith('Renamed Group')
  })

  it('rename Escape cancels without calling onRename', async () => {
    const user = userEvent.setup()
    const onRename = vi.fn()
    render(
      <GroupHeader
        group={customGroup()}
        groupingMode="custom"
        collapsed={false}
        onToggleCollapse={vi.fn()}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    )

    await user.click(screen.getByTestId('group-overflow-trigger'))
    await user.click(screen.getByTestId('group-rename-action'))
    const input = screen.getByTestId('group-rename-input')
    await user.type(input, ' more text{Escape}')

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByTestId('group-rename-input')).not.toBeInTheDocument()
  })

  it('Delete opens a ConfirmDialog and only calls onDelete after confirming', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(
      <GroupHeader
        group={customGroup()}
        groupingMode="custom"
        collapsed={false}
        onToggleCollapse={vi.fn()}
        onRename={vi.fn()}
        onDelete={onDelete}
      />,
    )

    await user.click(screen.getByTestId('group-overflow-trigger'))
    await user.click(screen.getByTestId('group-delete-action'))

    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/nothing is closed/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete Group' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('renders Move up/down reorder controls when `reorder` is supplied, respecting isFirst/isLast', async () => {
    const user = userEvent.setup()
    const onMoveUp = vi.fn()
    const onMoveDown = vi.fn()
    render(
      <GroupHeader
        group={customGroup()}
        groupingMode="custom"
        collapsed={false}
        onToggleCollapse={vi.fn()}
        reorder={{ onMoveUp, onMoveDown, isFirst: true, isLast: false }}
      />,
    )

    expect(screen.getByTestId('group-move-up')).toBeDisabled()
    expect(screen.getByTestId('group-move-down')).not.toBeDisabled()
    await user.click(screen.getByTestId('group-move-down'))
    expect(onMoveDown).toHaveBeenCalledTimes(1)
    expect(onMoveUp).not.toHaveBeenCalled()
  })

  it('does not render reorder controls when `reorder` is absent', () => {
    render(
      <GroupHeader
        group={derivedGroup()}
        groupingMode="folder"
        collapsed={false}
        onToggleCollapse={vi.fn()}
      />,
    )
    expect(screen.queryByTestId('group-move-up')).not.toBeInTheDocument()
  })
})
