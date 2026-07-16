import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OverflowMenu } from './OverflowMenu'
import type { GroupDTO } from '../../lib/ipc'

afterEach(() => {
  cleanup()
})

const groupA: GroupDTO = {
  id: 'group-a',
  viewId: 'view-1',
  name: 'Group A',
  position: 0,
  collapsed: false,
  members: [],
}
const groupB: GroupDTO = {
  id: 'group-b',
  viewId: 'view-1',
  name: 'Group B',
  position: 1,
  collapsed: false,
  members: [],
}

describe('OverflowMenu', () => {
  it('renders Pin/Move to Group/Open in File Manager/Remove from View as disabled when not wired', async () => {
    const user = userEvent.setup()
    render(<OverflowMenu folderPath="/dev/x" branch="main" />)

    await user.click(screen.getByTestId('overflow-trigger'))
    expect(screen.getByTestId('overflow-item-pin')).toBeDisabled()
    expect(screen.getByTestId('overflow-item-move-to-group')).toBeDisabled()
    expect(screen.getByTestId('overflow-item-open-in-file-manager')).toBeDisabled()
    expect(screen.getByTestId('overflow-item-remove-from-view')).toBeDisabled()
  })

  it('Copy Path is always wired (Phase 1 behavior preserved)', async () => {
    const user = userEvent.setup()
    render(<OverflowMenu folderPath="/dev/x" branch="main" />)

    await user.click(screen.getByTestId('overflow-trigger'))
    expect(screen.getByTestId('overflow-item-copy-path')).not.toBeDisabled()
  })

  it('Move to Group is enabled when moveToGroup is supplied, and opens the submenu', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    const onCreateGroup = vi.fn()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA, groupB], onMove, onCreateGroup }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    expect(screen.getByTestId('overflow-item-move-to-group')).not.toBeDisabled()
    await user.click(screen.getByTestId('overflow-item-move-to-group'))

    expect(screen.getByTestId('move-to-group-menu')).toBeInTheDocument()
    expect(screen.getByTestId('move-to-group-ungrouped')).toBeInTheDocument()
    expect(screen.getByTestId('move-to-group-option-group-a')).toHaveTextContent('Group A')
    expect(screen.getByTestId('move-to-group-option-group-b')).toHaveTextContent('Group B')
  })

  it('selecting an existing group calls onMove with that group id and closes the menu', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA, groupB], onMove, onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    await user.click(screen.getByTestId('move-to-group-option-group-b'))

    expect(onMove).toHaveBeenCalledWith('group-b')
    expect(screen.queryByTestId('move-to-group-menu')).not.toBeInTheDocument()
  })

  it('selecting "Ungrouped" calls onMove with an empty string', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA], onMove, onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    await user.click(screen.getByTestId('move-to-group-ungrouped'))

    expect(onMove).toHaveBeenCalledWith('')
  })

  it('marks the currently-assigned group with a checkmark', async () => {
    const user = userEvent.setup()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA, groupB], currentGroupId: 'group-b', onMove: vi.fn(), onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))

    expect(screen.getByTestId('move-to-group-option-group-b')).toHaveTextContent('Group B ✓')
    expect(screen.getByTestId('move-to-group-option-group-a')).not.toHaveTextContent('✓')
  })

  it('"+ New Group": creating inline calls onCreateGroup then onMove with the new group id, one motion', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    const newGroup: GroupDTO = {
      id: 'group-new',
      viewId: 'view-1',
      name: 'Fresh Group',
      position: 2,
      collapsed: false,
      members: [],
    }
    const onCreateGroup = vi.fn().mockResolvedValue(newGroup)
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA], onMove, onCreateGroup }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    const input = screen.getByTestId('move-to-group-new-input')
    await user.type(input, 'Fresh Group{Enter}')

    await waitFor(() => expect(onCreateGroup).toHaveBeenCalledWith('Fresh Group'))
    await waitFor(() => expect(onMove).toHaveBeenCalledWith('group-new'))
    expect(screen.queryByTestId('move-to-group-menu')).not.toBeInTheDocument()
  })

  it('"+ New Group": rejects an empty name inline without calling onCreateGroup', async () => {
    const user = userEvent.setup()
    const onCreateGroup = vi.fn()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA], onMove: vi.fn(), onCreateGroup }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    const input = screen.getByTestId('move-to-group-new-input')
    await user.type(input, '{Enter}')

    expect(onCreateGroup).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Give this group a name.')
  })

  it('the "Move to Group" back button returns to the main menu', async () => {
    const user = userEvent.setup()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA], onMove: vi.fn(), onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    await user.click(screen.getByTestId('move-to-group-back'))

    expect(screen.getByTestId('overflow-menu')).toBeInTheDocument()
    expect(screen.queryByTestId('move-to-group-menu')).not.toBeInTheDocument()
  })

  it('Escape closes the whole menu including an open Move-to-Group submenu', async () => {
    const user = userEvent.setup()
    render(
      <OverflowMenu
        folderPath="/dev/x"
        branch="main"
        moveToGroup={{ groups: [groupA], onMove: vi.fn(), onCreateGroup: vi.fn() }}
      />,
    )

    await user.click(screen.getByTestId('overflow-trigger'))
    await user.click(screen.getByTestId('overflow-item-move-to-group'))
    await user.keyboard('{Escape}')

    expect(screen.queryByTestId('move-to-group-menu')).not.toBeInTheDocument()
    expect(screen.queryByTestId('overflow-menu')).not.toBeInTheDocument()
  })
})
