import { useEffect, useRef } from 'react'
import { AlertCircle } from 'lucide-react'

export interface ConfirmDialogProps {
  /** Show/hide the dialog */
  isOpen: boolean
  /** Dialog title — used as aria-labelledby (AC-D1) */
  title: string
  /** Message describing the consequence of the action (AC-C4) */
  message: string
  /** Label for the confirm button (e.g., "Delete View", "Kill Session") */
  confirmLabel: string
  /** Called when user confirms the action */
  onConfirm: () => void
  /** Called when user cancels (Esc, Cancel button) */
  onCancel: () => void
  /** Whether the action is destructive (applies danger styling) — default true */
  isDanger?: boolean
}

/**
 * Reusable confirm dialog (design.md §9 AC-C4 on destructive-action confirmation).
 * Consolidates the Phase-1 `window.confirm` kill stopgap + serves Delete-View/Delete-Group.
 *
 * Accessibility (design.md §9):
 * - AC-D1: role="dialog" + aria-modal="true" + labelled by title
 * - AC-B1/B2: fully keyboard-operable, visible focus indicator
 * - AC-B3: Esc closes without confirming (escape hatch)
 * - AC-C4: consequence stated in plain language via message prop
 *
 * Focus trap (AC-B1): Tab cycles within the dialog, doesn't escape to page behind.
 * On open: focus moves to the Confirm button (destructive action = strong default).
 * Esc key: closes without confirming (standard modal pattern, same as LaunchModal).
 */
export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  isDanger = true,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null)

  // Focus trap + Esc key (AC-B3, AC-B1)
  useEffect(() => {
    if (!isOpen) return

    // Focus the confirm button on open (destructive action = strong intent signal)
    confirmButtonRef.current?.focus()

    // Trap focus within the dialog
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel()
        return
      }

      // Focus trap: Tab within dialog only
      if (event.key === 'Tab' && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        )
        const focusableArray = Array.from(focusableElements)

        if (focusableArray.length === 0) return

        const firstElement = focusableArray[0]
        const lastElement = focusableArray[focusableArray.length - 1]
        const activeElement = document.activeElement

        // Shift+Tab on first element: move to last
        if (event.shiftKey && activeElement === firstElement) {
          event.preventDefault()
          lastElement.focus()
        }
        // Tab on last element: move to first
        else if (!event.shiftKey && activeElement === lastElement) {
          event.preventDefault()
          firstElement.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onCancel])

  if (!isOpen) {
    return null
  }

  const dangerClasses = isDanger
    ? 'bg-danger-500 text-white hover:brightness-110'
    : 'bg-accent-600 text-white hover:brightness-110'

  return (
    <>
      {/* Scrim/backdrop (design.md §4.1 pattern) */}
      <div
        className="fixed inset-0 bg-black bg-opacity-50 transition-opacity"
        onClick={onCancel}
        aria-hidden="true"
      />

      {/* Dialog container (design.md §1.3: radius.xl for modals) */}
      <div className="fixed inset-0 flex items-center justify-center" role="presentation">
        {/* Modal dialog (AC-D1: dialog role + aria-modal + aria-labelledby) */}
        <div
          ref={dialogRef}
          className="relative w-full max-w-md rounded-xl bg-canvas p-6 shadow-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header with icon for destructive actions */}
          <div className="mb-4 flex items-start gap-3">
            {isDanger && (
              <div className="shrink-0">
                <AlertCircle className="h-6 w-6 text-danger-500" aria-hidden="true" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 id="confirm-dialog-title" className="text-lg font-medium text-ink">
                {title}
              </h2>
            </div>
          </div>

          {/* Message (consequence stated in plain language per AC-C4) */}
          <p className="mb-6 text-sm text-body">{message}</p>

          {/* Footer buttons (AC-B1: keyboard-operable, visible focus) */}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md px-4 py-2 text-body hover:bg-surface-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Cancel
            </button>
            <button
              ref={confirmButtonRef}
              type="button"
              onClick={onConfirm}
              className={`rounded-md px-4 py-2 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${dangerClasses}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
