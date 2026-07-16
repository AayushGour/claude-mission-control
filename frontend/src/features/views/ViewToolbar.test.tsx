import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ViewToolbar } from './ViewToolbar'
import { useViewStore } from '../../stores'
import { updateViewFilters, updateViewGrouping, updateViewSort } from '../../lib/ipc'
import type { SessionDTO, ViewDTO } from '../../lib/ipc'

vi.mock('../../lib/ipc', () => ({
  updateViewFilters: vi.fn().mockResolvedValue(undefined),
  updateViewGrouping: vi.fn().mockResolvedValue(undefined),
  updateViewSort: vi.fn().mockResolvedValue(undefined),
}))

function view(overrides: Partial<ViewDTO> = {}): ViewDTO {
  return {
    id: 'default',
    name: 'All Sessions',
    position: 0,
    groupingMode: 'folder',
    sortMode: 'recent',
    filtersJson: '',
    layoutJson: '',
    groups: [],
    ...overrides,
  }
}

const baseSession: SessionDTO = {
  id: 's1',
  title: 'title',
  folderPath: '/dev/x',
  repo: '',
  profile: 'work',
  launchTime: 0,
  status: 'running',
  contextCurrent: 0,
  contextMax: 100,
  branch: 'main',
  notificationState: '',
}

describe('ViewToolbar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useViewStore.setState({ activeViewId: null, openDropdown: null, collapsedDerivedGroups: new Set() })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the View/Group/Sort trigger texts', () => {
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )
    expect(screen.getByTestId('view-switcher-trigger')).toHaveTextContent('All Sessions')
    expect(screen.getByTestId('group-dropdown-trigger')).toHaveTextContent('Group: Folder')
    expect(screen.getByTestId('sort-dropdown-trigger')).toHaveTextContent('Sort: Recent')
  })

  it('View switcher: selecting another View calls onSelectView', async () => {
    const user = userEvent.setup()
    const onSelectView = vi.fn()
    const views = [view(), view({ id: 'v2', name: 'Backend' })]
    render(<ViewToolbar views={views} activeView={views[0]} sessions={[]} onSelectView={onSelectView} />)

    await user.click(screen.getByTestId('view-switcher-trigger'))
    await user.click(screen.getByTestId('view-switcher-option-v2'))

    expect(onSelectView).toHaveBeenCalledWith('v2')
  })

  it('Group control: selecting Repository calls updateViewGrouping', async () => {
    const user = userEvent.setup()
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )

    await user.click(screen.getByTestId('group-dropdown-trigger'))
    await user.click(screen.getByTestId('group-dropdown-option-repository'))

    expect(updateViewGrouping).toHaveBeenCalledWith('default', 'repository')
  })

  it('Sort control: selecting Name calls updateViewSort', async () => {
    const user = userEvent.setup()
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )

    await user.click(screen.getByTestId('sort-dropdown-trigger'))
    await user.click(screen.getByTestId('sort-dropdown-option-name'))

    expect(updateViewSort).toHaveBeenCalledWith('default', 'name')
  })

  it('Filters: no badge when no filters are active', () => {
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )
    expect(screen.queryByTestId('filters-badge')).not.toBeInTheDocument()
  })

  it('Filters: shows a badge count reflecting the active View filters', () => {
    const filtered = view({ filtersJson: JSON.stringify({ status: ['running'], profile: [], folder: '', branch: '' }) })
    render(<ViewToolbar views={[filtered]} activeView={filtered} sessions={[baseSession]} onSelectView={vi.fn()} />)
    expect(screen.getByTestId('filters-badge')).toHaveTextContent('1')
  })

  it('Filters popover: toggling a status checkbox calls updateViewFilters with that status added', async () => {
    const user = userEvent.setup()
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )

    await user.click(screen.getByTestId('filters-trigger'))
    await user.click(screen.getByTestId('filter-status-running'))

    expect(updateViewFilters).toHaveBeenCalledWith(
      'default',
      JSON.stringify({ status: ['running'], profile: [], folder: '', branch: '' }),
    )
  })

  it('Filters popover: lists discovered profiles as checkboxes', async () => {
    const user = userEvent.setup()
    render(
      <ViewToolbar
        views={[view()]}
        activeView={view()}
        sessions={[baseSession, { ...baseSession, id: 's2', profile: 'personal' }]}
        onSelectView={vi.fn()}
      />,
    )

    await user.click(screen.getByTestId('filters-trigger'))
    expect(screen.getByTestId('filter-profile-work')).toBeInTheDocument()
    expect(screen.getByTestId('filter-profile-personal')).toBeInTheDocument()
  })

  it('Filters popover: folder text input commits on Enter', async () => {
    const user = userEvent.setup()
    render(
      <ViewToolbar views={[view()]} activeView={view()} sessions={[baseSession]} onSelectView={vi.fn()} />,
    )

    await user.click(screen.getByTestId('filters-trigger'))
    const input = screen.getByTestId('filter-folder-input')
    await user.type(input, 'backend{Enter}')

    await waitFor(() =>
      expect(updateViewFilters).toHaveBeenCalledWith(
        'default',
        JSON.stringify({ status: [], profile: [], folder: 'backend', branch: '' }),
      ),
    )
  })

  it('active filter chips render and can be removed', async () => {
    const user = userEvent.setup()
    const filtered = view({
      filtersJson: JSON.stringify({ status: ['crashed'], profile: [], folder: '', branch: '' }),
    })
    render(<ViewToolbar views={[filtered]} activeView={filtered} sessions={[baseSession]} onSelectView={vi.fn()} />)

    expect(screen.getByTestId('active-filter-chips')).toHaveTextContent('Crashed')

    await user.click(screen.getByRole('button', { name: 'Remove filter Crashed' }))
    expect(updateViewFilters).toHaveBeenCalledWith(
      'default',
      JSON.stringify({ status: [], profile: [], folder: '', branch: '' }),
    )
  })
})
