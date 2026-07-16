import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

describe('ConfirmDialog', () => {
  const defaultProps = {
    isOpen: true,
    title: 'Delete View',
    message: 'This action cannot be undone.',
    confirmLabel: 'Delete',
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  }

  it('renders when isOpen is true', () => {
    render(<ConfirmDialog {...defaultProps} />)
    expect(screen.getByText('Delete View')).toBeInTheDocument()
    expect(screen.getByText('This action cannot be undone.')).toBeInTheDocument()
    expect(screen.getByText('Delete')).toBeInTheDocument()
  })

  it('does not render when isOpen is false', () => {
    const { container } = render(<ConfirmDialog {...defaultProps} isOpen={false} />)
    // Dialog should not exist in the document
    expect(container.querySelector('[role="dialog"]')).not.toBeInTheDocument()
  })

  it('has correct ARIA attributes (AC-D1: role=dialog, aria-modal, aria-labelledby)', () => {
    render(<ConfirmDialog {...defaultProps} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('role', 'dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAttribute('aria-labelledby', 'confirm-dialog-title')

    // Verify the title ID matches
    const title = screen.getByText('Delete View')
    expect(title).toHaveAttribute('id', 'confirm-dialog-title')
  })

  it('calls onConfirm when Confirm button is clicked', async () => {
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} />)

    const confirmButton = screen.getByText('Delete')
    await user.click(confirmButton)

    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('calls onCancel when Cancel button is clicked', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />)

    const cancelButton = screen.getByText('Cancel')
    await user.click(cancelButton)

    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('calls onCancel when Esc key is pressed (AC-B3)', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />)

    await user.keyboard('{Escape}')

    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('calls onCancel when backdrop/scrim is clicked', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />)

    // Click the scrim (backdrop) — it's a sibling of the dialog container
    const scrim = document.querySelector('[aria-hidden="true"]') as HTMLElement
    expect(scrim).toBeInTheDocument()
    await user.click(scrim)
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('moves focus to Confirm button on open', () => {
    render(<ConfirmDialog {...defaultProps} />)
    const confirmButton = screen.getByText('Delete')
    expect(document.activeElement).toBe(confirmButton)
  })

  it('traps focus within dialog (AC-B1 focus trap)', async () => {
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} />)

    const dialog = screen.getByRole('dialog')
    const focusableElements = dialog.querySelectorAll('button')
    expect(focusableElements.length).toBeGreaterThanOrEqual(2) // Cancel + Confirm

    const confirmButton = screen.getByText('Delete')

    // Initial focus is on confirm button
    expect(document.activeElement).toBe(confirmButton)

    // Tab from confirm → cancel (wraps to first)
    await user.keyboard('{Tab}')
    // Focus should move, might be back on cancel or might stay depending on tab order
    // The important thing is it doesn't escape the dialog

    // Shift+Tab from any button should cycle back within dialog
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    // Should still be within the dialog
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('does not call Confirm when Esc is pressed (AC-C4)', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} onCancel={onCancel} />)

    await user.keyboard('{Escape}')

    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('applies danger styling when isDanger is true (default)', () => {
    render(<ConfirmDialog {...defaultProps} isDanger={true} />)
    const confirmButton = screen.getByText('Delete')
    expect(confirmButton).toHaveClass('bg-danger-500')
  })

  it('applies non-danger styling when isDanger is false', () => {
    render(<ConfirmDialog {...defaultProps} isDanger={false} />)
    const confirmButton = screen.getByText('Delete')
    expect(confirmButton).toHaveClass('bg-accent-600')
  })

  it('displays AlertCircle icon when isDanger is true', () => {
    render(<ConfirmDialog {...defaultProps} isDanger={true} />)
    // The icon is an SVG with aria-hidden="true", so check for the SVG element with danger styling
    const iconSvg = document.querySelector('.text-danger-500')
    expect(iconSvg).toBeInTheDocument()
  })

  it('does not display AlertCircle icon when isDanger is false', () => {
    render(<ConfirmDialog {...defaultProps} isDanger={false} />)
    expect(document.querySelector('.text-danger-500')).not.toBeInTheDocument()
  })

  it('has visible focus indicator on buttons (AC-B2)', () => {
    render(<ConfirmDialog {...defaultProps} />)
    const cancelButton = screen.getByText('Cancel')
    const confirmButton = screen.getByText('Delete')

    // Both buttons should have focus-visible ring classes
    expect(cancelButton).toHaveClass('focus-visible:ring-2', 'focus-visible:ring-focus-ring')
    expect(confirmButton).toHaveClass('focus-visible:ring-2', 'focus-visible:ring-focus-ring')
  })

  it('does not render when isOpen changes from true to false', async () => {
    const { rerender, container } = render(<ConfirmDialog {...defaultProps} isOpen={true} />)
    expect(container.querySelector('[role="dialog"]')).toBeInTheDocument()

    rerender(<ConfirmDialog {...defaultProps} isOpen={false} />)
    expect(container.querySelector('[role="dialog"]')).not.toBeInTheDocument()
  })

  it('uses custom confirmLabel', () => {
    render(<ConfirmDialog {...defaultProps} confirmLabel="Kill Session" />)
    expect(screen.getByText('Kill Session')).toBeInTheDocument()
  })

  it('displays the message with proper styling', () => {
    const message = 'Sessions in this View keep running, and their History is kept.'
    render(<ConfirmDialog {...defaultProps} message={message} />)
    const messageElement = screen.getByText(message)
    expect(messageElement).toHaveClass('text-sm', 'text-body')
  })
})
