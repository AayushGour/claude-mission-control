/**
 * Resizable split-pane handle (design.md §5.2e). Two orientations:
 *  - `vertical`  — a col-resize handle separating Explorer | Editor+Terminal.
 *  - `horizontal` — a row-resize handle separating the Editor row | Terminal row.
 *
 * Drag mechanics (design.md §5.2e): "track the pointer 1:1, commit the
 * final size to state (and persist) only on drag-end, never on every
 * pointer-move frame" — the same off-render-cycle pattern as card resize
 * (§6.5). `onLiveChange` drives ONLY the visual size during a drag/keypress
 * (parent re-renders with the new size but never persists it); `onCommit`
 * is the sole point a value is ever written to `useWorkspaceSplit`.
 *
 * Keyboard alternative (design.md §5.2e / §6.6, AC-B9 — mandatory, not
 * optional): a focusable `role="separator"` with `aria-orientation` +
 * `aria-valuenow`/min/max; Left/Right (vertical) or Up/Down (horizontal)
 * resize by `RESIZE_STEP_PX`, Shift+arrow by `RESIZE_STEP_LARGE_PX`,
 * Home/End jump to the min/max clamp — the exact same convention already
 * used for card resize (§6.6), reused rather than reinvented.
 */
import { useEffect, useRef } from 'react'
import { RESIZE_STEP_LARGE_PX, RESIZE_STEP_PX } from './constants'

export interface SplitterProps {
  orientation: 'vertical' | 'horizontal'
  value: number
  min: number
  max: number
  onLiveChange: (next: number) => void
  onCommit: (next: number) => void
  label: string
  'data-testid'?: string
}

export function Splitter({
  orientation,
  value,
  min,
  max,
  onLiveChange,
  onCommit,
  label,
  ...rest
}: SplitterProps) {
  const dragState = useRef<{ startPointer: number; startValue: number } | null>(null)
  // Mirrors props into a ref so the window-level pointer listeners (added
  // once per orientation change, not per render) always read the current
  // clamp bounds/callbacks without needing to re-attach on every render.
  // Assigned inside an effect (runs after each commit), never during
  // render itself (react-hooks/refs).
  const liveRef = useRef({ onLiveChange, onCommit, min, max })
  useEffect(() => {
    liveRef.current = { onLiveChange, onCommit, min, max }
  })

  useEffect(() => {
    const clamp = (v: number) => Math.min(Math.max(v, liveRef.current.min), liveRef.current.max)

    const pointerValue = (event: PointerEvent) =>
      orientation === 'vertical' ? event.clientX : event.clientY

    const handleMove = (event: PointerEvent) => {
      const state = dragState.current
      if (!state) return
      const delta = pointerValue(event) - state.startPointer
      liveRef.current.onLiveChange(clamp(state.startValue + delta))
    }

    const handleUp = (event: PointerEvent) => {
      const state = dragState.current
      if (!state) return
      const delta = pointerValue(event) - state.startPointer
      dragState.current = null
      liveRef.current.onCommit(clamp(state.startValue + delta))
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [orientation])

  const handlePointerDown = (event: React.PointerEvent) => {
    dragState.current = {
      startPointer: orientation === 'vertical' ? event.clientX : event.clientY,
      startValue: value,
    }
  }

  const clamp = (v: number) => Math.min(Math.max(v, min), max)

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? RESIZE_STEP_LARGE_PX : RESIZE_STEP_PX
    const decreaseKey = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp'
    const increaseKey = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown'

    if (event.key === decreaseKey) {
      event.preventDefault()
      onCommit(clamp(value - step))
    } else if (event.key === increaseKey) {
      event.preventDefault()
      onCommit(clamp(value + step))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onCommit(min)
    } else if (event.key === 'End') {
      event.preventDefault()
      onCommit(max)
    }
  }

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-label={label}
      tabIndex={0}
      className={`group relative shrink-0 touch-none select-none focus:outline-none ${
        orientation === 'vertical' ? 'w-2 cursor-col-resize' : 'h-2 cursor-row-resize'
      }`}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      {...rest}
    >
      <div
        aria-hidden="true"
        className={`absolute rounded-full bg-hairline transition-colors duration-motion-fast ease-motion-fast group-hover:bg-accent-500 group-focus-visible:bg-accent-500 ${
          orientation === 'vertical'
            ? 'left-1/2 top-0 h-full w-[4px] -translate-x-1/2'
            : 'left-0 top-1/2 h-[4px] w-full -translate-y-1/2'
        }`}
      />
    </div>
  )
}
