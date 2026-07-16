import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ContextBar } from './ContextBar'

describe('ContextBar', () => {
  it('renders the green band below 60%', () => {
    render(<ContextBar current={59} max={100} />)
    expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', 'green')
    expect(screen.getByTestId('context-bar-label')).toHaveTextContent('59%')
  })

  it('renders the yellow band at the 60% boundary', () => {
    render(<ContextBar current={60} max={100} />)
    expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', 'yellow')
  })

  it('renders the orange band at the 80% boundary', () => {
    render(<ContextBar current={80} max={100} />)
    expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', 'orange')
  })

  it('renders the red band at the 93% boundary and bumps label weight', () => {
    render(<ContextBar current={93} max={100} />)
    expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', 'red')
    expect(screen.getByTestId('context-bar-label')).toHaveClass('font-medium')
  })

  it('does not bump label weight outside the red band', () => {
    render(<ContextBar current={92} max={100} />)
    expect(screen.getByTestId('context-bar-label')).not.toHaveClass('font-medium')
  })

  it('renders the abbreviated current/max token label', () => {
    render(<ContextBar current={82_400} max={128_000} />)
    expect(screen.getByTestId('context-bar-label')).toHaveTextContent('64% · 82.4K/128K')
  })

  it('guards divide-by-zero when max is 0', () => {
    render(<ContextBar current={0} max={0} />)
    expect(screen.getByTestId('context-bar')).toHaveAttribute('data-band', 'green')
    expect(screen.getByTestId('context-bar-label')).toHaveTextContent('0%')
  })

  it('exposes the percentage via an accessible progressbar role', () => {
    render(<ContextBar current={64} max={100} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '64')
  })
})
