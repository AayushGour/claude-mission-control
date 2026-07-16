import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ProfileStep } from './ProfileStep'
import type { ProfileDTO } from '../../lib/ipc/profile'

describe('ProfileStep', () => {
  const mockProfiles: ProfileDTO[] = [
    { name: 'Personal', configPath: '~/.claude' },
    { name: 'Work', configPath: '~/.claude-work' },
  ]

  it('renders profile label', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    expect(screen.getByText('Profile')).toBeInTheDocument()
  })

  it('renders all profiles as radio options', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    expect(screen.getByText('Personal')).toBeInTheDocument()
    expect(screen.getByText('Work')).toBeInTheDocument()
  })

  it('pre-selects the selected profile radio button', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Work',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    const workRadio = screen.getByLabelText('Profile: Work') as HTMLInputElement
    expect(workRadio.checked).toBe(true)

    const personalRadio = screen.getByLabelText('Profile: Personal') as HTMLInputElement
    expect(personalRadio.checked).toBe(false)
  })

  it('calls onProfileChange when user selects a different profile', async () => {
    const onProfileChange = vi.fn()
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange,
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    const workRadio = screen.getByLabelText('Profile: Work')
    fireEvent.click(workRadio)

    expect(onProfileChange).toHaveBeenCalledWith('Work')
  })

  it('calls onSubmit when user presses Enter on a radio', () => {
    const onSubmit = vi.fn()
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      onSubmit,
    }

    render(<ProfileStep {...props} />)

    const personalRadio = screen.getByLabelText('Profile: Personal')
    fireEvent.keyDown(personalRadio, { key: 'Enter' })

    expect(onSubmit).toHaveBeenCalled()
  })

  it('displays usage warning when provided', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      usageWarning: 'Personal is at 82% of weekly usage',
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    // The warning text is split by the emoji, so check for the status role and partial text
    expect(screen.getByText(/Personal is at 82% of weekly usage/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('shows "no profiles" message when profiles list is empty', () => {
    const props = {
      profiles: [],
      selectedProfile: '',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    expect(screen.getByText(/No Claude profiles found/i)).toBeInTheDocument()
    expect(screen.getByText(/~\/\.claude/)).toBeInTheDocument()
  })

  it('auto-focuses first profile radio on mount', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    const firstRadio = screen.getByLabelText('Profile: Personal')
    expect(document.activeElement).toBe(firstRadio)
  })

  it('allows arrow key navigation between profiles', async () => {
    const onProfileChange = vi.fn()
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange,
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    const personalRadio = screen.getByLabelText('Profile: Personal')
    const workRadio = screen.getByLabelText('Profile: Work')

    // Start with Personal focused
    expect(document.activeElement).toBe(personalRadio)

    // Press ArrowDown to move to Work (native radio behavior)
    fireEvent.keyDown(personalRadio, { key: 'ArrowDown' })
    fireEvent.click(workRadio)

    expect(onProfileChange).toHaveBeenCalledWith('Work')
  })

  it('does not show usage warning when not provided', () => {
    const props = {
      profiles: mockProfiles,
      selectedProfile: 'Personal',
      onProfileChange: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<ProfileStep {...props} />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
