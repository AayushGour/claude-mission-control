import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Listbox, type ListboxOption, type ListboxProps } from './Listbox'

// Sample options for testing
const mockOptions: ListboxOption<'folder' | 'repo' | 'profile'>[] = [
  { value: 'folder', label: 'Folder' },
  { value: 'repo', label: 'Repository' },
  { value: 'profile', label: 'Profile' },
]

type TestValue = 'folder' | 'repo' | 'profile'

const defaultProps: ListboxProps<TestValue> = {
  label: 'Group',
  triggerText: 'Group: Folder',
  options: mockOptions,
  value: 'folder',
  onChange: vi.fn(),
  isOpen: false,
  onOpenChange: vi.fn(),
  testId: 'group-dropdown',
}

describe('Listbox', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('Rendering and initial state', () => {
    it('renders trigger with triggerText, closed by default (no listbox in DOM)', () => {
      render(<Listbox {...defaultProps} />)
      expect(screen.getByText('Group: Folder')).toBeInTheDocument()
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('renders trigger button with correct aria attributes when closed', () => {
      render(<Listbox {...defaultProps} />)
      const trigger = screen.getByTestId('group-dropdown-trigger')
      expect(trigger).toHaveAttribute('type', 'button')
      expect(trigger).toHaveAttribute('aria-haspopup', 'listbox')
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
      expect(trigger).toHaveAttribute('aria-label', 'Group')
    })

    it('renders trigger with aria-expanded=true when isOpen is true', () => {
      render(<Listbox {...defaultProps} isOpen={true} />)
      const trigger = screen.getByTestId('group-dropdown-trigger')
      expect(trigger).toHaveAttribute('aria-expanded', 'true')
    })
  })

  describe('Opening and closing', () => {
    it('clicking trigger calls onOpenChange(true) when closed', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} onOpenChange={onOpenChange} />)

      const trigger = screen.getByTestId('group-dropdown-trigger')
      await user.click(trigger)

      expect(onOpenChange).toHaveBeenCalledWith(true)
    })

    it('clicking trigger calls onOpenChange(false) when open', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} onOpenChange={onOpenChange} />)

      const trigger = screen.getByTestId('group-dropdown-trigger')
      await user.click(trigger)

      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('renders listbox with all options and correct roles when open', () => {
      render(<Listbox {...defaultProps} isOpen={true} />)

      const listbox = screen.getByRole('listbox')
      expect(listbox).toBeInTheDocument()

      const options = screen.getAllByRole('option')
      expect(options).toHaveLength(3)
      expect(options[0]).toHaveTextContent('Folder')
      expect(options[1]).toHaveTextContent('Repository')
      expect(options[2]).toHaveTextContent('Profile')
    })

    it('renders options with correct aria-selected attribute', () => {
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)

      const options = screen.getAllByRole('option')
      expect(options[0]).toHaveAttribute('aria-selected', 'true')
      expect(options[1]).toHaveAttribute('aria-selected', 'false')
      expect(options[2]).toHaveAttribute('aria-selected', 'false')
    })

    it('updates aria-selected when value prop changes', () => {
      const { rerender } = render(<Listbox {...defaultProps} isOpen={true} value="folder" />)
      let options = screen.getAllByRole('option')
      expect(options[0]).toHaveAttribute('aria-selected', 'true')
      expect(options[1]).toHaveAttribute('aria-selected', 'false')

      rerender(<Listbox {...defaultProps} isOpen={true} value="repo" />)
      options = screen.getAllByRole('option')
      expect(options[0]).toHaveAttribute('aria-selected', 'false')
      expect(options[1]).toHaveAttribute('aria-selected', 'true')
    })
  })

  describe('Keyboard interaction — opening', () => {
    it('pressing Enter on trigger opens the listbox', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} onOpenChange={onOpenChange} />)

      const trigger = screen.getByTestId('group-dropdown-trigger')
      trigger.focus()
      await user.keyboard('{Enter}')

      expect(onOpenChange).toHaveBeenCalledWith(true)
    })

    it('pressing Space on trigger opens the listbox', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} onOpenChange={onOpenChange} />)

      const trigger = screen.getByTestId('group-dropdown-trigger')
      trigger.focus()
      await user.keyboard(' ')

      expect(onOpenChange).toHaveBeenCalledWith(true)
    })

    it('pressing ArrowDown on trigger opens the listbox', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} onOpenChange={onOpenChange} />)

      const trigger = screen.getByTestId('group-dropdown-trigger')
      trigger.focus()
      await user.keyboard('{ArrowDown}')

      expect(onOpenChange).toHaveBeenCalledWith(true)
    })
  })

  describe('Keyboard interaction — navigation', () => {
    it('ArrowDown moves focus to next option', async () => {
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)

      const options = screen.getAllByRole('option')
      const firstOption = options[0] as HTMLElement

      // Focus the first option
      firstOption.focus()
      expect(document.activeElement).toBe(firstOption)

      // Press ArrowDown
      await user.keyboard('{ArrowDown}')

      // Focus should move to the second option
      const secondOption = options[1] as HTMLElement
      expect(document.activeElement).toBe(secondOption)
    })

    it('ArrowUp moves focus to previous option', async () => {
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)

      const options = screen.getAllByRole('option')

      // Navigate to second option via arrow key (keeps component state in sync)
      options[0].focus()
      await user.keyboard('{ArrowDown}') // Now focus is on options[1]

      // Verify we're at the second option
      expect(document.activeElement).toBe(options[1])

      // Press ArrowUp to go back to first
      await user.keyboard('{ArrowUp}')

      // Focus should move to the first option
      expect(document.activeElement).toBe(options[0])
    })

    it('ArrowDown wraps around to first option from last', async () => {
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)

      const options = screen.getAllByRole('option')

      // Navigate to last option by pressing ArrowDown multiple times
      options[0].focus()
      await user.keyboard('{ArrowDown}') // options[1]
      await user.keyboard('{ArrowDown}') // options[2]

      expect(document.activeElement).toBe(options[2])

      // Press ArrowDown from last to wrap to first
      await user.keyboard('{ArrowDown}')

      // Focus should wrap to the first option
      expect(document.activeElement).toBe(options[0])
    })

    it('ArrowUp wraps around to last option from first', async () => {
      const user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)

      const options = screen.getAllByRole('option')
      const firstOption = options[0] as HTMLElement

      // Focus the first option
      firstOption.focus()

      // Press ArrowUp
      await user.keyboard('{ArrowUp}')

      // Focus should wrap to the last option
      expect(document.activeElement).toBe(options[2])
    })
  })

  describe('Selection', () => {
    it('clicking an option calls onChange with the correct value and closes the listbox', async () => {
      const onChange = vi.fn()
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <Listbox
          {...defaultProps}
          isOpen={true}
          onChange={onChange}
          onOpenChange={onOpenChange}
        />,
      )

      const options = screen.getAllByRole('option')
      await user.click(options[1]) // Click Repository

      expect(onChange).toHaveBeenCalledWith('repo')
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('pressing Enter on a focused option selects it and closes the listbox', async () => {
      const onChange = vi.fn()
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <Listbox
          {...defaultProps}
          isOpen={true}
          value="folder"
          onChange={onChange}
          onOpenChange={onOpenChange}
        />,
      )

      const options = screen.getAllByRole('option')
      const firstOption = options[0] as HTMLElement
      firstOption.focus()

      // Move to second option
      await user.keyboard('{ArrowDown}')

      // Press Enter
      await user.keyboard('{Enter}')

      expect(onChange).toHaveBeenCalledWith('repo')
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('pressing Space on a focused option selects it and closes the listbox', async () => {
      const onChange = vi.fn()
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <Listbox
          {...defaultProps}
          isOpen={true}
          value="folder"
          onChange={onChange}
          onOpenChange={onOpenChange}
        />,
      )

      const options = screen.getAllByRole('option')
      const firstOption = options[0] as HTMLElement
      firstOption.focus()

      // Move to second option
      await user.keyboard('{ArrowDown}')

      // Press Space
      await user.keyboard(' ')

      expect(onChange).toHaveBeenCalledWith('repo')
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('selected option has accent background styling', () => {
      render(<Listbox {...defaultProps} isOpen={true} value="repo" />)

      const options = screen.getAllByRole('option')
      expect(options[1]).toHaveClass('bg-accent-100', 'text-accent-600')
      expect(options[0]).not.toHaveClass('bg-accent-100')
      expect(options[2]).not.toHaveClass('bg-accent-100')
    })
  })

  describe('Escape key behavior', () => {
    it('pressing Escape closes the listbox WITHOUT calling onChange (AC-B11)', async () => {
      const onChange = vi.fn()
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <Listbox
          {...defaultProps}
          isOpen={true}
          value="folder"
          onChange={onChange}
          onOpenChange={onOpenChange}
        />,
      )

      const options = screen.getAllByRole('option')
      const firstOption = options[0] as HTMLElement
      firstOption.focus()

      // Move to a different option
      await user.keyboard('{ArrowDown}')

      // Press Escape
      await user.keyboard('{Escape}')

      // onOpenChange should be called, but onChange should NOT
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(onChange).not.toHaveBeenCalled()
    })
  })

  describe('Outside click behavior', () => {
    it('clicking outside the listbox closes it WITHOUT calling onChange (AC-B11)', async () => {
      const onChange = vi.fn()
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <div>
          <Listbox
            {...defaultProps}
            isOpen={true}
            value="folder"
            onChange={onChange}
            onOpenChange={onOpenChange}
          />
          <button data-testid="outside-button">Outside</button>
        </div>,
      )

      const outsideButton = screen.getByTestId('outside-button')
      await user.click(outsideButton)

      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(onChange).not.toHaveBeenCalled()
    })

    it('clicking inside the listbox does not trigger outside-click handler', async () => {
      const onOpenChange = vi.fn()
      const user = userEvent.setup()
      render(
        <Listbox
          {...defaultProps}
          isOpen={true}
          onOpenChange={onOpenChange}
        />,
      )

      const options = screen.getAllByRole('option')
      await user.click(options[1])

      // onOpenChange should only be called once (from the selection), not from outside click
      expect(onOpenChange).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  describe('Focus management', () => {
    it('Tab reaches the trigger button and can focus it', async () => {
      const user = userEvent.setup()
      render(
        <div>
          <input data-testid="before-input" />
          <Listbox {...defaultProps} />
        </div>,
      )

      const beforeInput = screen.getByTestId('before-input')
      const trigger = screen.getByTestId('group-dropdown-trigger')

      // Focus the input before the Listbox
      beforeInput.focus()
      expect(document.activeElement).toBe(beforeInput)

      // Tab to reach the trigger
      await user.tab()

      expect(document.activeElement).toBe(trigger)
    })

    it('when listbox opens, focus moves to currently selected option', async () => {
      const _user = userEvent.setup()
      render(<Listbox {...defaultProps} isOpen={true} value="repo" />)

      const options = screen.getAllByRole('option')
      // The focused option should be the second one (repo)
      await new Promise((resolve) => setTimeout(resolve, 0)) // Wait for requestAnimationFrame

      expect(options[1]).toHaveFocus()
    })

    it('when listbox opens and no option is selected, focus moves to first option', async () => {
      const _user = userEvent.setup()
      const notFoundValue = 'nonexistent' as unknown as 'folder'
      render(<Listbox {...defaultProps} isOpen={true} value={notFoundValue} />)

      const options = screen.getAllByRole('option')
      await new Promise((resolve) => setTimeout(resolve, 0)) // Wait for requestAnimationFrame

      expect(options[0]).toHaveFocus()
    })

    it('returns focus to trigger when listbox closes', async () => {
      const _user = userEvent.setup()
      const { rerender } = render(
        <Listbox {...defaultProps} isOpen={true} />
      )

      const trigger = screen.getByTestId('group-dropdown-trigger')
      const options = screen.getAllByRole('option')
      options[0].focus()

      // Close the listbox
      rerender(<Listbox {...defaultProps} isOpen={false} />)

      // Focus should return to the trigger
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(document.activeElement).toBe(trigger)
    })
  })

  describe('Custom testId', () => {
    it('uses custom testId for all elements when provided', () => {
      render(<Listbox {...defaultProps} testId="sort-dropdown" />)

      expect(screen.getByTestId('sort-dropdown-trigger')).toBeInTheDocument()
    })

    it('renders with default testIds when testId is not provided', () => {
      const propsWithoutTestId = { ...defaultProps, testId: undefined }
      render(<Listbox {...propsWithoutTestId} isOpen={true} />)

      expect(screen.getByTestId('listbox')).toBeInTheDocument()
      expect(screen.getByTestId('listbox-trigger')).toBeInTheDocument()
    })
  })

  describe('Accessible label', () => {
    it('trigger button has aria-label matching the label prop', () => {
      render(<Listbox {...defaultProps} label="Sort Options" />)
      const trigger = screen.getByTestId('group-dropdown-trigger')
      expect(trigger).toHaveAttribute('aria-label', 'Sort Options')
    })

    it('listbox has aria-label matching the label prop', () => {
      render(<Listbox {...defaultProps} isOpen={true} label="View Switcher" />)
      const listbox = screen.getByRole('listbox')
      expect(listbox).toHaveAttribute('aria-label', 'View Switcher')
    })
  })

  describe('Empty options', () => {
    it('renders trigger even with empty options array', () => {
      render(
        <Listbox {...defaultProps} options={[]} value={'folder' as TestValue} />,
      )
      expect(screen.getByTestId('group-dropdown-trigger')).toBeInTheDocument()
    })

    it('renders empty listbox when isOpen is true and no options', () => {
      render(
        <Listbox {...defaultProps} options={[]} value={'folder' as TestValue} isOpen={true} />,
      )
      const listbox = screen.getByRole('listbox')
      const options = screen.queryAllByRole('option')
      expect(listbox).toBeInTheDocument()
      expect(options).toHaveLength(0)
    })
  })

  describe('Visual styling', () => {
    it('trigger has rounded-md, text-sm, and focus-visible ring styling', () => {
      render(<Listbox {...defaultProps} />)
      const trigger = screen.getByTestId('group-dropdown-trigger')
      expect(trigger).toHaveClass('rounded-md', 'text-sm', 'focus-visible:ring-2', 'focus-visible:ring-focus-ring')
    })

    it('chevron icon rotates when listbox is open', () => {
      const { rerender } = render(<Listbox {...defaultProps} isOpen={false} />)
      let chevron = screen.getByTestId('group-dropdown-trigger').querySelector('svg')
      // When closed, the rotate-180 class should not be present
      expect(chevron).not.toHaveClass('rotate-180')

      rerender(<Listbox {...defaultProps} isOpen={true} />)
      chevron = screen.getByTestId('group-dropdown-trigger').querySelector('svg')
      expect(chevron).toHaveClass('rotate-180')
    })

    it('listbox panel has rounded-lg, border, and shadow-md styling', () => {
      render(<Listbox {...defaultProps} isOpen={true} />)
      const listbox = screen.getByRole('listbox')
      expect(listbox).toHaveClass('rounded-lg', 'border', 'border-hairline', 'bg-canvas', 'shadow-md')
    })

    it('options have hover background and correct font weight', () => {
      render(<Listbox {...defaultProps} isOpen={true} value="folder" />)
      const options = screen.getAllByRole('option')

      options.forEach((option) => {
        expect(option).toHaveClass('text-sm', 'font-medium')
      })
    })
  })

  describe('Multiple instances', () => {
    it('two separate Listbox instances work independently', async () => {
      const onChange1 = vi.fn()
      const onChange2 = vi.fn()
      const onOpenChange1 = vi.fn()
      const onOpenChange2 = vi.fn()

      const user = userEvent.setup()

      render(
        <div>
          <Listbox
            label="Group"
            triggerText="Group: Folder"
            options={[
              { value: 'folder', label: 'Folder' },
              { value: 'repo', label: 'Repository' },
            ]}
            value="folder"
            onChange={onChange1}
            isOpen={false}
            onOpenChange={onOpenChange1}
            testId="group"
          />
          <Listbox
            label="Sort"
            triggerText="Sort: Recent"
            options={[
              { value: 'recent', label: 'Recent' },
              { value: 'name', label: 'Name' },
            ]}
            value="recent"
            onChange={onChange2}
            isOpen={false}
            onOpenChange={onOpenChange2}
            testId="sort"
          />
        </div>,
      )

      const groupTrigger = screen.getByTestId('group-trigger')
      const sortTrigger = screen.getByTestId('sort-trigger')

      // Click group trigger
      await user.click(groupTrigger)
      expect(onOpenChange1).toHaveBeenCalledWith(true)
      expect(onOpenChange2).not.toHaveBeenCalled()

      // Click sort trigger
      await user.click(sortTrigger)
      expect(onOpenChange2).toHaveBeenCalledWith(true)
    })
  })
})
