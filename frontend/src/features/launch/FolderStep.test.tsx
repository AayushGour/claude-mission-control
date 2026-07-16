import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FolderStep } from './FolderStep'
import * as recentFoldersModule from './recentFolders'

describe('FolderStep', () => {
  beforeEach(() => {
    vi.spyOn(recentFoldersModule, 'getRecentFolders').mockReturnValue([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders folder input field with label', () => {
    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    expect(screen.getByText('Folder')).toBeInTheDocument()
    expect(screen.getByLabelText('Folder path')).toBeInTheDocument()
  })

  it('displays current folder value', () => {
    const props = {
      folder: '~/dev/my-project',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    const input = screen.getByLabelText('Folder path') as HTMLInputElement
    expect(input.value).toBe('~/dev/my-project')
  })

  it('calls onFolderChange when user types', async () => {
    const onFolderChange = vi.fn()
    const props = {
      folder: '',
      onFolderChange,
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    const input = screen.getByLabelText('Folder path')
    await userEvent.type(input, 'test')

    // onFolderChange is called for each character typed
    expect(onFolderChange).toHaveBeenCalled()
    expect(onFolderChange.mock.calls.length).toBeGreaterThan(0)
  })

  it('calls onSubmit when user presses Enter', () => {
    const onSubmit = vi.fn()
    const props = {
      folder: '~/dev/project',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit,
    }

    render(<FolderStep {...props} />)

    const input = screen.getByLabelText('Folder path')
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onSubmit).toHaveBeenCalled()
  })

  it('displays error message when provided', () => {
    const props = {
      folder: '/nonexistent',
      onFolderChange: vi.fn(),
      error: "This folder doesn't exist",
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    expect(screen.getByText("This folder doesn't exist")).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows recent folders list when available', () => {
    vi.spyOn(recentFoldersModule, 'getRecentFolders').mockReturnValue([
      '~/dev/project1',
      '~/dev/project2',
    ])

    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    expect(screen.getByText('Recent folders:')).toBeInTheDocument()
    expect(screen.getByText('• ~/dev/project1')).toBeInTheDocument()
    expect(screen.getByText('• ~/dev/project2')).toBeInTheDocument()
  })

  it('calls onRecentFolderSelect when clicking a recent folder', async () => {
    vi.spyOn(recentFoldersModule, 'getRecentFolders').mockReturnValue(['~/dev/project1'])

    const onRecentFolderSelect = vi.fn()
    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect,
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    const recentButton = screen.getByText('• ~/dev/project1')
    fireEvent.click(recentButton)

    expect(onRecentFolderSelect).toHaveBeenCalledWith('~/dev/project1')
  })

  it('does not show recent folders list when none available', () => {
    vi.spyOn(recentFoldersModule, 'getRecentFolders').mockReturnValue([])

    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    expect(screen.queryByText('Recent folders:')).not.toBeInTheDocument()
  })

  it('has native folder picker button (disabled as TODO)', () => {
    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    const pickerButton = screen.getByLabelText('Open folder picker')
    expect(pickerButton).toBeDisabled()
  })

  it('clears error when folder value changes', async () => {
    const onFolderChange = vi.fn()
    const { rerender } = render(
      <FolderStep
        folder="~/dev/project"
        onFolderChange={onFolderChange}
        error="Some error"
        onRecentFolderSelect={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    expect(screen.getByText('Some error')).toBeInTheDocument()

    // Re-render with error cleared (as would happen in parent on change)
    rerender(
      <FolderStep
        folder="~/dev/project"
        onFolderChange={onFolderChange}
        error=""
        onRecentFolderSelect={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    expect(screen.queryByText('Some error')).not.toBeInTheDocument()
  })

  it('auto-focuses input field on mount', () => {
    const props = {
      folder: '',
      onFolderChange: vi.fn(),
      onRecentFolderSelect: vi.fn(),
      onSubmit: vi.fn(),
    }

    render(<FolderStep {...props} />)

    const input = screen.getByLabelText('Folder path')
    expect(document.activeElement).toBe(input)
  })
})
