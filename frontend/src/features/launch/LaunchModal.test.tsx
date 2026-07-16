import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LaunchModal } from './LaunchModal'
import * as profileModule from '../../lib/ipc/profile'
import * as sessionModule from '../../lib/ipc/session'
import * as recentFoldersModule from './recentFolders'

// Mock the ipc modules
vi.mock('../../lib/ipc/profile')
vi.mock('../../lib/ipc/session')

describe('LaunchModal', () => {
  const mockProfiles = [
    { name: 'Personal', configPath: '~/.claude' },
    { name: 'Work', configPath: '~/.claude-work' },
  ]

  beforeEach(() => {
    vi.mocked(profileModule.listProfiles).mockResolvedValue(mockProfiles)
    const mockSession: import('../../lib/ipc/session').SessionDTO = {
      id: 'session-123',
      title: 'Test Session',
      folderPath: '~/dev/test',
      repo: 'test-repo',
      profile: 'Personal',
      launchTime: Date.now(),
      status: 'running',
      contextCurrent: 0,
      contextMax: 100,
      branch: 'main',
      notificationState: '',
    }
    vi.mocked(sessionModule.launchSession).mockResolvedValue(mockSession)
    vi.spyOn(recentFoldersModule, 'addRecentFolder').mockImplementation(() => {})
    vi.spyOn(recentFoldersModule, 'getRecentFolders').mockReturnValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders modal with close button', () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    expect(screen.getByText('New Session')).toBeInTheDocument()
    expect(screen.getByLabelText('Close modal')).toBeInTheDocument()
  })

  it('loads and displays profiles on mount', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    // Verify that listProfiles is called
    expect(profileModule.listProfiles).toHaveBeenCalled()

    // Wait for the async profile loading to complete by navigating to profile step
    const input = await screen.findByLabelText('Folder path')
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    // Now profiles should be loaded and displayed
    expect(await screen.findByLabelText('Profile: Personal')).toBeInTheDocument()
    expect(screen.getByLabelText('Profile: Work')).toBeInTheDocument()
  })

  it('starts on folder step', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    await waitFor(() => {
      expect(screen.getByLabelText('Folder path')).toBeInTheDocument()
      expect(screen.getByText('Folder')).toBeInTheDocument()
    })
  })

  it('disables Next button when folder is empty', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    await waitFor(() => {
      const nextButton = screen.getByRole('button', { name: /Next →/ })
      expect(nextButton).toBeDisabled()
    })
  })

  it('enables Next button when folder is not empty', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    await waitFor(() => {
      expect(nextButton).not.toBeDisabled()
    })
  })

  it('disables Next button when folder is empty', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    // Wait for folder input to appear
    const folderInput = await screen.findByLabelText('Folder path')
    expect(folderInput).toBeInTheDocument()

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    // Button should be disabled when folder is empty
    expect(nextButton).toBeDisabled()

    // After typing in the folder field
    await userEvent.type(folderInput, 'test')
    // Button should be enabled
    expect(nextButton).not.toBeDisabled()
  })

  it('advances to profile step when folder is valid', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    await waitFor(() => {
      expect(screen.getByText('Profile')).toBeInTheDocument()
      expect(screen.getByText('← Back')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Launch/ })).toBeInTheDocument()
    })
  })

  it('allows going back to folder step', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /← Back/ })).toBeInTheDocument()
    })

    const backButton = screen.getByRole('button', { name: /← Back/ })
    fireEvent.click(backButton)

    await waitFor(() => {
      expect(screen.getByText('Folder')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Next →/ })).toBeInTheDocument()
    })
  })

  it('preserves folder input when going back', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const backButton = await waitFor(() => screen.getByRole('button', { name: /← Back/ }))
    fireEvent.click(backButton)

    await waitFor(() => {
      const folderInput = screen.getByLabelText('Folder path') as HTMLInputElement
      expect(folderInput.value).toBe('~/dev/project')
    })
  })

  it('calls launchSession with correct params on Launch click', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    await waitFor(() => {
      const profileRadio = screen.getByLabelText('Profile: Personal')
      fireEvent.click(profileRadio)
    })

    const launchButton = await waitFor(() => screen.getByRole('button', { name: /Launch/ }))
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(sessionModule.launchSession).toHaveBeenCalledWith('~/dev/project', 'Personal')
    })
  })

  it('closes modal on successful launch', async () => {
    const onClose = vi.fn()
    const onSuccess = vi.fn()
    render(<LaunchModal onClose={onClose} onSuccess={onSuccess} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const launchButton = await waitFor(() => screen.getByRole('button', { name: /Launch/ }))
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled()
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('adds successful launch folder to recent folders', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const launchButton = await waitFor(() => screen.getByRole('button', { name: /Launch/ }))
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(recentFoldersModule.addRecentFolder).toHaveBeenCalledWith('~/dev/project')
    })
  })

  it('shows error banner on launch failure', async () => {
    vi.mocked(sessionModule.launchSession).mockRejectedValueOnce(new Error('failed to start: CLI is not installed'))

    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await screen.findByLabelText('Folder path')
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    // Wait for profile step to be displayed before clicking Launch
    await screen.findByText('Profile')

    const launchButton = screen.getByRole('button', { name: /Launch/ })
    fireEvent.click(launchButton)

    // Should show error alert role
    const errorAlert = await screen.findByRole('alert')
    expect(errorAlert).toBeInTheDocument()
    expect(errorAlert).toHaveTextContent(/Couldn't start Claude Code/)
  })

  it('preserves user input after launch failure', async () => {
    vi.mocked(sessionModule.launchSession).mockRejectedValueOnce(new Error('Some error'))

    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const workRadio = await waitFor(() => screen.getByLabelText('Profile: Work'))
    fireEvent.click(workRadio)

    const launchButton = screen.getByRole('button', { name: /Launch/ })
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(screen.getByText(/Failed to launch session/)).toBeInTheDocument()
    })

    // Check that profile selection is preserved
    const preservedWorkRadio = screen.getByLabelText('Profile: Work') as HTMLInputElement
    expect(preservedWorkRadio.checked).toBe(true)
  })

  it('closes modal when close button clicked', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const closeButton = await waitFor(() => screen.getByLabelText('Close modal'))
    fireEvent.click(closeButton)

    expect(onClose).toHaveBeenCalled()
  })

  it('closes modal when Escape key pressed', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    await screen.findByText('New Session')

    const folderInput = screen.getByLabelText('Folder path')
    fireEvent.keyDown(folderInput, { key: 'Escape' })

    expect(onClose).toHaveBeenCalled()
  })

  it('closes modal when Cancel button clicked', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const cancelButton = await waitFor(() => screen.getByRole('button', { name: /Cancel/ }))
    fireEvent.click(cancelButton)

    expect(onClose).toHaveBeenCalled()
  })

  it('does not close modal when clicking inside the dialog', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const dialog = await waitFor(() => screen.getByRole('dialog'))
    fireEvent.click(dialog)

    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows loading state during launch', async () => {
    const mockSession: import('../../lib/ipc/session').SessionDTO = {
      id: 'session-123',
      title: 'Test Session',
      folderPath: '~/dev/test',
      repo: 'test-repo',
      profile: 'Personal',
      launchTime: Date.now(),
      status: 'running',
      contextCurrent: 0,
      contextMax: 100,
      branch: 'main',
      notificationState: '',
    }
    vi.mocked(sessionModule.launchSession).mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(() => resolve(mockSession), 100))
    )

    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const launchButton = await waitFor(() => screen.getByRole('button', { name: /Launch/ }))
    fireEvent.click(launchButton)

    // Should show loading text
    await waitFor(() => {
      expect(screen.getByText('Launching…')).toBeInTheDocument()
    })
  })

  it('handles folder not found error with specific message', async () => {
    vi.mocked(sessionModule.launchSession).mockRejectedValueOnce(
      new Error('folder not found')
    )

    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/nonexistent')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    const launchButton = await waitFor(() => screen.getByRole('button', { name: /Launch/ }))
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(screen.getByText("This folder doesn't exist")).toBeInTheDocument()
    })
  })

  it('pre-selects first profile on load', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    const input = await waitFor(() => screen.getByLabelText('Folder path'))
    await userEvent.type(input, '~/dev/project')

    const nextButton = screen.getByRole('button', { name: /Next →/ })
    fireEvent.click(nextButton)

    await waitFor(() => {
      const personalRadio = screen.getByLabelText('Profile: Personal') as HTMLInputElement
      expect(personalRadio.checked).toBe(true)
    })
  })

  it('has proper ARIA roles for accessibility', async () => {
    const onClose = vi.fn()
    render(<LaunchModal onClose={onClose} />)

    await waitFor(() => {
      const dialog = screen.getByRole('dialog')
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(dialog).toHaveAttribute('aria-labelledby', 'modal-title')
    })
  })
})
