import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

export interface ListboxOption<T extends string> {
  value: T
  label: string
}

export interface ListboxProps<T extends string> {
  /** Accessible label for the trigger button, e.g. "Group" or "Sort" or "View" */
  label: string
  /** Text shown on the closed trigger button, e.g. "Group: Folder" */
  triggerText: string
  options: ListboxOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Controlled open state (so a parent can enforce "at most one dropdown open at a time") */
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  /** Optional data-testid prefix for tests, e.g. "group-dropdown" */
  testId?: string
}

/**
 * Generic, reusable listbox/dropdown component (design.md §7.3).
 *
 * Used for View switcher, Group control, and Sort control — three separate
 * instances with the same interaction pattern. Presentational only (no IPC).
 *
 * Accessibility (design.md AC-B11):
 * - Tab to focus the trigger button
 * - Enter/Space/Down-arrow to open (moves focus to selected or first option)
 * - Arrow keys to move focus among options (wrap-around supported)
 * - Enter/Space on a focused option to select and close
 * - Escape to close WITHOUT changing the selection
 * - Click an option to select and close
 * - Click outside to close WITHOUT changing the selection
 * - When closed, focus returns to the trigger button
 *
 * Uses role="listbox" and role="option" for native a11y semantics.
 * Custom styling is allowed per design.md §7.3 as long as keyboard behavior is preserved.
 */
export function Listbox<T extends string>({
  label,
  triggerText,
  options,
  value,
  onChange,
  isOpen,
  onOpenChange,
  testId,
}: ListboxProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const listboxRef = useRef<HTMLDivElement | null>(null)

  // Internal state: which option has keyboard focus (not selection)
  const [focusedIndex, setFocusedIndex] = useState<number>(
    options.findIndex((opt) => opt.value === value),
  )

  // Effect: handle outside-click and Escape to close
  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onOpenChange(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onOpenChange])

  // Effect: when listbox opens, focus the currently selected option (or first if none)
  useEffect(() => {
    if (!isOpen) return

    // Find and focus the currently selected option
    const newFocusedIndex = options.findIndex((opt) => opt.value === value)
    const focusedIdx = newFocusedIndex >= 0 ? newFocusedIndex : 0

    // Update state for styling (necessary here to render focused attributes)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFocusedIndex(focusedIdx)

    // Focus the selected/first option after a tick to ensure DOM is ready
    const timer = setTimeout(() => {
      const focusTarget = listboxRef.current?.querySelector(
        `[data-option-index="${focusedIdx}"]`,
      ) as HTMLElement
      if (focusTarget) {
        focusTarget.focus()
      }
    }, 0)

    return () => clearTimeout(timer)
  }, [isOpen, options, value])

  // Effect: return focus to trigger when closing (accessibility requirement AC-B11)
  useEffect(() => {
    if (isOpen) return

    // When listbox closes, return focus to the trigger button
    triggerRef.current?.focus()
  }, [isOpen])

  const handleTriggerClick = () => {
    onOpenChange(!isOpen)
  }

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault()
      onOpenChange(true)
    }
  }

  const handleOptionClick = (optionValue: T) => {
    onChange(optionValue)
    onOpenChange(false)
  }

  const handleOptionKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, index: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const nextIndex = (index + 1) % options.length
      setFocusedIndex(nextIndex)
      // Move focus to the next option
      const nextOption = listboxRef.current?.querySelector(
        `[data-option-index="${nextIndex}"]`,
      ) as HTMLElement
      if (nextOption) {
        nextOption.focus()
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prevIndex = index === 0 ? options.length - 1 : index - 1
      setFocusedIndex(prevIndex)
      // Move focus to the previous option
      const prevOption = listboxRef.current?.querySelector(
        `[data-option-index="${prevIndex}"]`,
      ) as HTMLElement
      if (prevOption) {
        prevOption.focus()
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onChange(options[index].value)
      onOpenChange(false)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onOpenChange(false)
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger button */}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={label}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        data-testid={testId ? `${testId}-trigger` : 'listbox-trigger'}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-body hover:bg-surface-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <span>{triggerText}</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-motion-fast ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Listbox (dropdown panel) */}
      {isOpen && (
        <div
          ref={listboxRef}
          role="listbox"
          aria-label={label}
          data-testid={testId ? `${testId}-listbox` : 'listbox'}
          className="absolute top-full left-0 z-10 mt-1 min-w-[160px] rounded-lg border border-hairline bg-canvas py-1 shadow-md"
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              data-option-index={index}
              data-focused={index === focusedIndex}
              tabIndex={index === focusedIndex ? 0 : -1}
              onClick={() => handleOptionClick(option.value)}
              onKeyDown={(e) => handleOptionKeyDown(e, index)}
              data-testid={testId ? `${testId}-option-${option.value}` : `listbox-option-${option.value}`}
              className={`cursor-pointer px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-focus-ring ${
                option.value === value
                  ? 'bg-accent-100 text-accent-600'
                  : 'text-body hover:bg-surface-soft'
              }`}
            >
              {option.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
