/**
 * Shared reorder utility for the Views sidebar list (§7.1) and custom
 * Group headers (§8.3/§8.4) — one small pure function, not two
 * independently-maintained copies (coding-standards.md DRY).
 *
 * Scope note (T31): design.md §6.4/§6.1 specifies group reorder as reusing
 * the SAME pointer-drag implementation as card drag/resize ("one drag
 * pattern spans cards, resize, and groups here — not three separate
 * implementations") — but that shared drag implementation is
 * `features/layout-engine`'s job (T30, `react-grid-layout`, not yet
 * landed as of this task). Building a second, throwaway, hand-rolled
 * pointer-drag system for Views/Groups now would contradict that "one
 * drag pattern" intent and be discarded the moment T30 lands. Views/Groups
 * reorder is a 1-D list reorder (not a 2-D grid position), so this task
 * ships it via explicit, fully keyboard-accessible "Move up"/"Move down"
 * controls instead (WCAG 2.5.7/2.1.1-compliant on its own, no separate
 * keyboard-alternative needed) — a real, working, accessible reorder
 * today, deferring pointer-drag-and-drop for Views/Groups to unify with
 * T30's shared drag pattern once it exists, rather than inventing a
 * throwaway third one now.
 */

/**
 * Swaps the item at `index` with its neighbor in `direction` (-1 = up/
 * earlier, +1 = down/later). Returns a new array; a no-op (returns the
 * same array reference) if the move would go out of bounds, so callers
 * can cheaply check `result === items` to know whether anything changed.
 */
export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const targetIndex = index + direction
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return items
  }

  const copy = [...items]
  const temp = copy[index]
  copy[index] = copy[targetIndex]
  copy[targetIndex] = temp
  return copy
}
