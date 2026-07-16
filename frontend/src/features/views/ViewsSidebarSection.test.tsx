import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ViewsSidebarSection } from './ViewsSidebarSection'
import { useViewStore } from '../../stores'
import { eventRegistry, listViews, createView, renameView, deleteView, reorderViews } from '../../lib/ipc'
import type { ViewDTO } from '../../lib/ipc'

vi.mock('../../lib/ipc', () => ({
  listViews: vi.fn(),
  createView: vi.fn(),
  renameView: vi.fn(),
  deleteView: vi.fn(),
  reorderViews: vi.fn(),
  eventRegistry: {
    subscribeViewChanged: vi.fn(() => vi.fn()),
    subscribeGroupChanged: vi.fn(() => vi.fn()),
  },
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

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ViewsSidebarSection />
    </QueryClientProvider>,
  )
}

describe('ViewsSidebarSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useViewStore.setState({ activeViewId: null, openDropdown: null, collapsedDerivedGroups: new Set() })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders every View and marks the default View active on first load', async () => {
    vi.mocked(listViews).mockResolvedValue([view()])
    renderSection()

    await waitFor(() => expect(screen.getByTestId('view-row-default')).toHaveAttribute('aria-current', 'true'))
    expect(screen.getByTestId('view-row-default')).toHaveTextContent('All Sessions')
  })

  it('clicking a different View row makes it active', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view(), view({ id: 'view-2', name: 'Backend', position: 1 })])
    renderSection()

    await screen.findByTestId('view-row-view-2')
    await user.click(screen.getByTestId('view-row-view-2'))

    expect(useViewStore.getState().activeViewId).toBe('view-2')
  })

  it('"+ New View" flow: inline input, Enter creates and activates it', async () => {
    const user = userEvent.setup()
    // Realistic flow: ViewService.Create persists + emits view:changed;
    // useViewsQuery's subscription invalidates+refetches on that event —
    // simulate it exactly the same way Dashboard.test.tsx does for
    // update:available, by capturing the handler and invoking it once the
    // "new" view is what the next listViews() call would return.
    let viewChangedHandler: (() => void) | null = null
    vi.mocked(eventRegistry.subscribeViewChanged).mockImplementation((handler) => {
      viewChangedHandler = handler as () => void
      return vi.fn()
    })
    vi.mocked(listViews)
      .mockResolvedValueOnce([view()])
      .mockResolvedValue([view(), view({ id: 'view-new', name: 'Backend', position: 1 })])
    vi.mocked(createView).mockResolvedValue(view({ id: 'view-new', name: 'Backend', position: 1 }))
    renderSection()

    await screen.findByTestId('new-view-button')
    await user.click(screen.getByTestId('new-view-button'))

    const input = await screen.findByTestId('new-view-input')
    await user.type(input, 'Backend{Enter}')

    await waitFor(() => expect(createView).toHaveBeenCalledWith('Backend'))
    viewChangedHandler?.()
    await waitFor(() => expect(screen.getByTestId('view-row-view-new')).toBeInTheDocument())
    await waitFor(() => expect(useViewStore.getState().activeViewId).toBe('view-new'))
    expect(screen.queryByTestId('new-view-input')).not.toBeInTheDocument()
  })

  it('"+ New View": empty name on Enter is rejected inline, does not call createView', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view()])
    renderSection()

    await user.click(await screen.findByTestId('new-view-button'))
    const input = await screen.findByTestId('new-view-input')
    await user.type(input, '{Enter}')

    expect(createView).not.toHaveBeenCalled()
    expect(screen.getByTestId('new-view-error')).toHaveTextContent('Give this View a name.')
  })

  it('"+ New View": Escape cancels with nothing created', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view()])
    renderSection()

    await user.click(await screen.findByTestId('new-view-button'))
    const input = await screen.findByTestId('new-view-input')
    await user.type(input, 'Draft name{Escape}')

    expect(createView).not.toHaveBeenCalled()
    expect(screen.queryByTestId('new-view-input')).not.toBeInTheDocument()
    expect(screen.getByTestId('new-view-button')).toBeInTheDocument()
  })

  it('Rename flow: overflow → Rename → Enter commits via renameView', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view()])
    vi.mocked(renameView).mockResolvedValue(undefined)
    renderSection()

    await user.click(await screen.findByTestId('view-overflow-trigger-default'))
    await user.click(screen.getByTestId('view-rename-action-default'))

    const input = screen.getByTestId('view-rename-input')
    await user.clear(input)
    await user.type(input, 'Renamed{Enter}')

    expect(renameView).toHaveBeenCalledWith('default', 'Renamed')
  })

  it('Delete View: disabled with exactly one View remaining', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view()])
    renderSection()

    await user.click(await screen.findByTestId('view-overflow-trigger-default'))
    expect(screen.getByTestId('view-delete-action-default')).toBeDisabled()
  })

  it('Delete View flow: opens ConfirmDialog, calls deleteView only after confirming, never touches sessions/other IPC', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view(), view({ id: 'view-2', name: 'Backend', position: 1 })])
    vi.mocked(deleteView).mockResolvedValue(undefined)
    renderSection()

    await user.click(await screen.findByTestId('view-overflow-trigger-view-2'))
    await user.click(screen.getByTestId('view-delete-action-view-2'))

    // Not yet deleted — confirm dialog gates the destructive call.
    expect(deleteView).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Sessions in this View keep running/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete View' }))

    expect(deleteView).toHaveBeenCalledWith('view-2')
    expect(deleteView).toHaveBeenCalledTimes(1)
    expect(createView).not.toHaveBeenCalled()
    expect(renameView).not.toHaveBeenCalled()
  })

  it('Delete View: cancel does not call deleteView', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view(), view({ id: 'view-2', name: 'Backend', position: 1 })])
    renderSection()

    await user.click(await screen.findByTestId('view-overflow-trigger-view-2'))
    await user.click(screen.getByTestId('view-delete-action-view-2'))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(deleteView).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('deleting the active View switches active selection to the remaining View', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([view(), view({ id: 'view-2', name: 'Backend', position: 1 })])
    vi.mocked(deleteView).mockResolvedValue(undefined)
    renderSection()

    await screen.findByTestId('view-row-default')
    // "default" is active by the initial fallback logic.
    expect(useViewStore.getState().activeViewId).toBe('default')

    await user.click(screen.getByTestId('view-overflow-trigger-default'))
    // "Delete View" is disabled while >1 View exists is false here (2 views) so it's enabled.
    await user.click(screen.getByTestId('view-delete-action-default'))
    await user.click(screen.getByRole('button', { name: 'Delete View' }))

    await waitFor(() => expect(useViewStore.getState().activeViewId).toBe('view-2'))
  })

  it('Move up/down reorder buttons call reorderViews with the swapped id order', async () => {
    const user = userEvent.setup()
    vi.mocked(listViews).mockResolvedValue([
      view({ id: 'a', name: 'A', position: 0 }),
      view({ id: 'b', name: 'B', position: 1 }),
    ])
    vi.mocked(reorderViews).mockResolvedValue(undefined)
    renderSection()

    await screen.findByTestId('view-row-a')
    expect(screen.getByTestId('view-move-up-a')).toBeDisabled()

    await user.click(screen.getByTestId('view-move-down-a'))
    expect(reorderViews).toHaveBeenCalledWith(['b', 'a'])
  })
})
