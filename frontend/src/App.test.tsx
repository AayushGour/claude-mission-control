import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App'

/**
 * App-level smoke test: App.tsx now just provides the shared TanStack
 * Query client and renders the real Dashboard (T14) — the Dashboard's own
 * behavior is covered by `features/dashboard/Dashboard.test.tsx`. Mocks
 * `lib/ipc` per coding-standards.md (never call a real bound method).
 */
vi.mock('./lib/ipc', () => ({
  listSessions: vi.fn().mockResolvedValue([]),
  listProfiles: vi.fn().mockResolvedValue([]),
  listViews: vi.fn().mockResolvedValue([
    {
      id: 'default',
      name: 'All Sessions',
      position: 0,
      groupingMode: 'folder',
      sortMode: 'recent',
      filtersJson: '',
      layoutJson: '',
      groups: [],
    },
  ]),
  eventRegistry: {
    subscribeSessionChanged: vi.fn(() => vi.fn()),
    subscribeSessionEnded: vi.fn(() => vi.fn()),
    subscribeSessionDiscovered: vi.fn(() => vi.fn()),
    subscribeUpdateAvailable: vi.fn(() => vi.fn()),
    subscribeViewChanged: vi.fn(() => vi.fn()),
    subscribeGroupChanged: vi.fn(() => vi.fn()),
  },
}))

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the dashboard home screen', async () => {
    render(<App />)
    expect(await screen.findByTestId('dashboard')).toBeInTheDocument()
    expect(screen.getByTestId('sidebar')).toBeInTheDocument()
    expect(screen.getByTestId('status-bar')).toBeInTheDocument()
  })
})
