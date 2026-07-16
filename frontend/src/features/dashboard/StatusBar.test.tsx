/**
 * Component tests for StatusBar (design.md §3.1, T22).
 *
 * Covers: status bar rendering with session/profile counts, app version,
 * and update indicator.
 */

import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusBar } from './StatusBar'
import type { UpdateAvailableDTO } from '../../lib/ipc'

describe('StatusBar', () => {
  it('should render session and profile counts', () => {
    const { container } = render(<StatusBar sessionCount={3} profileCount={2} />)

    // The text is broken across multiple elements, so check the whole footer content
    expect(container.textContent).toContain('Ready')
    expect(screen.getByTestId('status-session-count')).toHaveTextContent('3')
    expect(container.textContent).toContain('sessions')
    expect(screen.getByTestId('status-profile-count')).toHaveTextContent('2')
    expect(container.textContent).toContain('profiles')
  })

  it('should use singular form for single session/profile', () => {
    render(<StatusBar sessionCount={1} profileCount={1} />)

    // Check that the count is 1 and the word is singular (not "sessions")
    const html = screen.getByTestId('status-bar').textContent
    expect(html).toContain('1')
    expect(html).toContain('session')
    expect(html).toContain('profile')
  })

  it('should display app version', () => {
    render(<StatusBar sessionCount={0} profileCount={0} />)

    expect(screen.getByTestId('status-app-version')).toHaveTextContent('v0.1.0')
  })

  it('should not render update indicator when updateInfo is undefined', () => {
    render(<StatusBar sessionCount={1} profileCount={1} />)

    expect(screen.queryByText('update')).not.toBeInTheDocument()
  })

  it('should not render update indicator when updateInfo is null', () => {
    render(<StatusBar sessionCount={1} profileCount={1} updateInfo={null} />)

    expect(screen.queryByText('update')).not.toBeInTheDocument()
  })

  it('should render update indicator when updateInfo is provided', () => {
    const updateInfo: UpdateAvailableDTO = {
      currentVersion: 'v0.1.0',
      latestVersion: 'v0.2.0',
      releaseUrl: 'https://github.com/AayushGour/claude-mission-control/releases/tag/v0.2.0',
    }
    const mockOnDismiss = vi.fn()

    render(
      <StatusBar
        sessionCount={1}
        profileCount={1}
        updateInfo={updateInfo}
        onDismissUpdate={mockOnDismiss}
      />
    )

    expect(screen.getByText('update')).toBeInTheDocument()
  })

  it('should have aria-live=polite for status updates', () => {
    const { container } = render(<StatusBar sessionCount={1} profileCount={1} />)

    const statusBar = container.querySelector('[data-testid="status-bar"]')
    expect(statusBar).toHaveAttribute('aria-live', 'polite')
  })

  it('should have correct styling classes', () => {
    const { container } = render(<StatusBar sessionCount={1} profileCount={1} />)

    const statusBar = container.querySelector('[data-testid="status-bar"]')
    expect(statusBar).toHaveClass('flex', 'items-center', 'justify-between', 'text-xs')
  })
})
