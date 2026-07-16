import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { Splitter } from './Splitter'

/**
 * design.md §5.2e's split-pane resize spec: drag mechanics (track pointer
 * 1:1, commit only on drag-end), the mandatory keyboard-resize alternative
 * (AC-B9), and the `role="separator"` a11y contract.
 */
describe('Splitter', () => {
  afterEach(() => {
    cleanup()
  })

  it('exposes the separator a11y contract (orientation + value bounds)', () => {
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={vi.fn()}
        onCommit={vi.fn()}
        label="Resize Explorer panel"
      />,
    )
    const el = screen.getByRole('separator', { name: 'Resize Explorer panel' })
    expect(el).toHaveAttribute('aria-orientation', 'vertical')
    expect(el).toHaveAttribute('aria-valuenow', '240')
    expect(el).toHaveAttribute('aria-valuemin', '160')
    expect(el).toHaveAttribute('aria-valuemax', '600')
    expect(el).toHaveAttribute('tabIndex', '0')
  })

  it('tracks the pointer 1:1 via onLiveChange during a vertical drag, and only calls onCommit on pointer-up', () => {
    const onLiveChange = vi.fn()
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={onLiveChange}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    const el = screen.getByRole('separator')

    fireEvent.pointerDown(el, { clientX: 240 })
    fireEvent.pointerMove(window, { clientX: 260 })
    expect(onLiveChange).toHaveBeenCalledWith(260)
    expect(onCommit).not.toHaveBeenCalled()

    fireEvent.pointerMove(window, { clientX: 300 })
    expect(onLiveChange).toHaveBeenLastCalledWith(300)
    expect(onCommit).not.toHaveBeenCalled()

    fireEvent.pointerUp(window, { clientX: 300 })
    expect(onCommit).toHaveBeenCalledWith(300)
  })

  it('clamps drag movement to [min, max]', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={300}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    const el = screen.getByRole('separator')

    fireEvent.pointerDown(el, { clientX: 240 })
    fireEvent.pointerMove(window, { clientX: 5000 })
    fireEvent.pointerUp(window, { clientX: 5000 })

    expect(onCommit).toHaveBeenCalledWith(300)
  })

  it('horizontal orientation tracks clientY instead of clientX', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="horizontal"
        value={220}
        min={120}
        max={500}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Terminal panel"
      />,
    )
    const el = screen.getByRole('separator')

    fireEvent.pointerDown(el, { clientY: 220 })
    fireEvent.pointerMove(window, { clientY: 260 })
    fireEvent.pointerUp(window, { clientY: 260 })

    expect(onCommit).toHaveBeenCalledWith(260)
  })

  it('ArrowRight (vertical) increases by RESIZE_STEP_PX and commits immediately', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    const el = screen.getByRole('separator')
    el.focus()
    fireEvent.keyDown(el, { key: 'ArrowRight' })
    expect(onCommit).toHaveBeenCalledWith(256) // +16 (RESIZE_STEP_PX)
  })

  it('ArrowLeft (vertical) decreases by RESIZE_STEP_PX', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' })
    expect(onCommit).toHaveBeenCalledWith(224)
  })

  it('Shift+ArrowRight uses the large step (RESIZE_STEP_LARGE_PX)', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowRight', shiftKey: true })
    expect(onCommit).toHaveBeenCalledWith(304) // +64
  })

  it('Home/End jump to the min/max clamp', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="vertical"
        value={240}
        min={160}
        max={600}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Explorer panel"
      />,
    )
    const el = screen.getByRole('separator')
    fireEvent.keyDown(el, { key: 'Home' })
    expect(onCommit).toHaveBeenLastCalledWith(160)
    fireEvent.keyDown(el, { key: 'End' })
    expect(onCommit).toHaveBeenLastCalledWith(600)
  })

  it('horizontal orientation responds to ArrowUp/ArrowDown, not ArrowLeft/ArrowRight', () => {
    const onCommit = vi.fn()
    render(
      <Splitter
        orientation="horizontal"
        value={220}
        min={120}
        max={500}
        onLiveChange={vi.fn()}
        onCommit={onCommit}
        label="Resize Terminal panel"
      />,
    )
    const el = screen.getByRole('separator')
    fireEvent.keyDown(el, { key: 'ArrowLeft' })
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(el, { key: 'ArrowDown' })
    expect(onCommit).toHaveBeenCalledWith(236)
  })
})
