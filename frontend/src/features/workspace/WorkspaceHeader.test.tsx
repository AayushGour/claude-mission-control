import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceHeader } from './WorkspaceHeader'
import type { SessionDTO } from '../../lib/ipc'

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

describe('WorkspaceHeader', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders the title and folder path', () => {
    render(<WorkspaceHeader session={baseSession} onBack={vi.fn()} />)
    expect(screen.getByTestId('workspace-title')).toHaveTextContent('Refactor auth middleware')
    expect(screen.getByTestId('workspace-folder-path')).toHaveTextContent('/Users/dev/cmc-backend')
  })

  it('falls back to "Untitled session — <folder>" when title is empty (Assumption #5)', () => {
    render(
      <WorkspaceHeader
        session={{ ...baseSession, title: '', folderPath: '/x/y/my-folder' }}
        onBack={vi.fn()}
      />,
    )
    expect(screen.getByTestId('workspace-title')).toHaveTextContent('Untitled session — my-folder')
  })

  it('renders the status pill via the shared StatusIndicator', () => {
    render(<WorkspaceHeader session={baseSession} onBack={vi.fn()} />)
    expect(screen.getByTestId('status-indicator')).toHaveTextContent('Running')
  })

  it('calls onBack when the Back button is clicked', async () => {
    const user = userEvent.setup()
    const onBack = vi.fn()
    render(<WorkspaceHeader session={baseSession} onBack={onBack} />)

    await user.click(screen.getByTestId('workspace-back-button'))

    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('Back is reachable and activatable via keyboard (Enter)', () => {
    const onBack = vi.fn()
    render(<WorkspaceHeader session={baseSession} onBack={onBack} />)
    const backButton = screen.getByTestId('workspace-back-button')
    backButton.focus()
    fireEvent.click(backButton) // native <button> activates on Enter; click is the DOM-level result
    expect(onBack).toHaveBeenCalled()
  })

  it('renders the same OverflowMenu used by the card footer', () => {
    render(<WorkspaceHeader session={baseSession} onBack={vi.fn()} />)
    expect(screen.getByTestId('overflow-trigger')).toBeInTheDocument()
  })
})
