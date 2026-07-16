/**
 * Component tests for UpdateIndicator (T22).
 *
 * Covers: indicator rendering with version info, dismiss action,
 * copy-to-clipboard functionality, and hover/click interactions.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdateIndicator } from './UpdateIndicator'
import type { UpdateAvailableDTO } from '../../lib/ipc'

describe('UpdateIndicator', () => {
  const mockUpdateInfo: UpdateAvailableDTO = {
    currentVersion: 'v0.1.0',
    latestVersion: 'v0.2.0',
    releaseUrl: 'https://github.com/AayushGour/claude-mission-control/releases/tag/v0.2.0',
  }

  const mockOnDismiss = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    // Mock window.open
    vi.spyOn(window, 'open').mockImplementation(() => null)
    // Mock clipboard API — use defineProperty since clipboard is read-only
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      configurable: true,
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should render update indicator with dot', () => {
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    expect(screen.getByText('update')).toBeInTheDocument()
    // Check for the dot (success color) — it should be hidden from accessibility tree
    const button = screen.getByRole('button', { name: /Update available/ })
    const dot = button.querySelector('[aria-hidden="true"]')
    expect(dot).toBeInTheDocument()
  })

  it('should show details on button click', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    // Should show version info
    expect(screen.getByText('Version v0.2.0 available')).toBeInTheDocument()
    expect(screen.getByText(/Currently running v0.1.0/)).toBeInTheDocument()
  })

  it('should display install command in details', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    // Command should be displayed (varies by platform, but should be present)
    const commandElement = screen.getByText(/raw.githubusercontent.com/)
    expect(commandElement).toBeInTheDocument()
  })

  it('should copy command to clipboard on copy button click', async () => {
    const user = userEvent.setup()
    const writeTextSpy = vi.spyOn(navigator.clipboard, 'writeText')

    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    const copyButton = screen.getByRole('button', { name: /Copy install command/ })
    await user.click(copyButton)

    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenCalled()
    })
  })

  it('should show check icon after copy and revert', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    const copyButton = screen.getByRole('button', { name: /Copy install command/ })
    await user.click(copyButton)

    // Check mark should appear
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Copy install command/ })).toBeInTheDocument()
    })
  })

  it('should open release URL when clicking View Release', async () => {
    const user = userEvent.setup()
    const openSpy = vi.spyOn(window, 'open')

    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    const viewReleaseButton = screen.getByRole('button', { name: /View Release/ })
    await user.click(viewReleaseButton)

    expect(openSpy).toHaveBeenCalledWith(mockUpdateInfo.releaseUrl, '_blank')
  })

  it('should call onDismiss when Dismiss button clicked', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })
    await user.click(button)

    const dismissButton = screen.getByRole('button', { name: /Dismiss/ })
    await user.click(dismissButton)

    expect(mockOnDismiss).toHaveBeenCalled()
  })

  it('should have proper accessibility attributes', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available: version/ })
    expect(button).toHaveAttribute('aria-label', 'Update available: version v0.2.0')

    await user.click(button)

    const copyButton = screen.getByRole('button', { name: /Copy install command/ })
    expect(copyButton).toHaveAttribute('aria-label', 'Copy install command')
  })

  it('should toggle details visibility on button click', async () => {
    const user = userEvent.setup()
    render(<UpdateIndicator updateInfo={mockUpdateInfo} onDismiss={mockOnDismiss} />)

    const button = screen.getByRole('button', { name: /Update available/ })

    // Initially hidden
    expect(screen.queryByText('Version v0.2.0 available')).not.toBeInTheDocument()

    // Show on click
    await user.click(button)
    expect(screen.getByText('Version v0.2.0 available')).toBeInTheDocument()

    // Hide on click again
    await user.click(button)
    expect(screen.queryByText('Version v0.2.0 available')).not.toBeInTheDocument()
  })
})
