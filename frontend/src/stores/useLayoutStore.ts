import { create } from 'zustand'
import type { KeyboardLayoutAction } from '../features/layout-engine/types'

interface LayoutState {
  /** The card/group-header currently in keyboard move/resize mode
   * (design.md §6.6: "Only one card can be in move mode at a time"),
   * scoped globally (not per-`LayoutGrid` instance) so two grids can never
   * both claim an active keyboard gesture at once. `null` when idle. */
  activeItemID: string | null
  activeAction: KeyboardLayoutAction | null
  /** Text for the `aria-live="polite"` announcement region (design.md
   * §6.6's "Moving `<card title>`. Use arrow keys..." pattern). */
  announcement: string
  startKeyboardAction: (itemID: string, action: KeyboardLayoutAction, label: string) => void
  clearKeyboardAction: () => void
}

/**
 * Ephemeral UI state for the layout engine's keyboard-operable alternative
 * (design.md §6.6, WCAG 2.5.7/2.1.1) — Decision D6: Zustand owns
 * ephemeral/client state, TanStack Query owns anything backend-derived.
 * Pointer-drag gesture state is NOT tracked here — `react-grid-layout`
 * manages its own internal drag/resize state, this store only exists for
 * the keyboard path, which CMC owns end to end.
 */
export const useLayoutStore = create<LayoutState>((set) => ({
  activeItemID: null,
  activeAction: null,
  announcement: '',
  startKeyboardAction: (itemID, action, label) =>
    set({
      activeItemID: itemID,
      activeAction: action,
      announcement:
        action === 'move'
          ? `Moving ${label}. Use arrow keys to reposition, Enter to drop, Escape to cancel.`
          : `Resizing ${label}. Use arrow keys to resize, Shift+Arrow for a larger step, Enter to confirm, Escape to cancel.`,
    }),
  clearKeyboardAction: () => set({ activeItemID: null, activeAction: null, announcement: '' }),
}))
