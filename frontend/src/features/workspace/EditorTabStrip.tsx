/**
 * Editor tab strip (design.md §5.2b) — VS Code-familiar convention: file
 * icon (same per-extension mapping as the Explorer, `FileTreeIcon.tsx`),
 * filename, and a trailing indicator that's either a close `×` (hover/
 * focus) or the "recently changed" dot (otherwise). Overflow reuses
 * `components/Listbox.tsx` — the SAME dropdown-interaction convention
 * §7.3's Group/Sort controls already use (AC-B11), not a second one
 * invented for tabs.
 */
import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { Listbox } from '../../components/Listbox'
import { FileTreeIcon } from './FileTreeIcon'
import type { EditorTab } from './useEditorTabs'
import { partitionVisibleTabs } from './editorTabLayout'
import {
  EDITOR_TAB_ESTIMATED_WIDTH_PX,
  EDITOR_TAB_MAX_VISIBLE_FALLBACK,
  EDITOR_TAB_MIN_VISIBLE,
} from './editorConstants'
import { maxVisibleTabsForWidth } from './editorTabLayout'

export interface EditorTabStripProps {
  tabs: EditorTab[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (path: string) => void
  /** Measured strip width in px, or 0/undefined if not yet measured
   * (ResizeObserver hasn't fired — always true under happy-dom in tests). */
  measuredWidthPx?: number
}

export function EditorTabStrip({
  tabs,
  activePath,
  onActivate,
  onClose,
  measuredWidthPx,
}: EditorTabStripProps) {
  const [overflowOpen, setOverflowOpen] = useState(false)

  const maxVisible =
    maxVisibleTabsForWidth(
      measuredWidthPx ?? 0,
      EDITOR_TAB_ESTIMATED_WIDTH_PX,
      EDITOR_TAB_MIN_VISIBLE,
    ) ?? EDITOR_TAB_MAX_VISIBLE_FALLBACK

  const { visible, overflow } = useMemo(
    () => partitionVisibleTabs(tabs, maxVisible),
    [tabs, maxVisible],
  )

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      if (visible.length === 0) return
      const delta = event.key === 'ArrowRight' ? 1 : -1
      const nextIndex = (index + delta + visible.length) % visible.length
      onActivate(visible[nextIndex].path)
      ;(event.currentTarget.parentElement?.children[nextIndex] as HTMLElement | undefined)?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      if (visible[0]) onActivate(visible[0].path)
    } else if (event.key === 'End') {
      event.preventDefault()
      if (visible.length > 0) onActivate(visible[visible.length - 1].path)
    } else if (event.key === 'Delete' || (event.key === 'w' && (event.ctrlKey || event.metaKey))) {
      // design.md §5.2b AC-B1: "Delete/Ctrl+W-equivalent ... never
      // hover-only" — a second, keyboard-native way to close the
      // focused tab beyond the always-in-DOM close button below.
      event.preventDefault()
      onClose(tabs[index]?.path ?? visible[index]?.path)
    }
  }

  if (tabs.length === 0) return null

  return (
    <div
      role="tablist"
      aria-label="Open files"
      className="flex min-h-0 shrink-0 items-stretch overflow-hidden border-b border-dark-surface-elevated bg-dark-surface"
      data-testid="editor-tab-strip"
    >
      {visible.map((tab, index) => {
        const isActive = tab.path === activePath
        return (
          <div
            key={tab.path}
            role="tab"
            aria-selected={isActive}
            aria-label={tab.name}
            tabIndex={isActive ? 0 : -1}
            data-testid={`editor-tab-${tab.path}`}
            data-active={isActive}
            onClick={() => onActivate(tab.path)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
            className={`group flex min-w-0 max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 border-r border-dark-surface-elevated px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring ${
              isActive
                ? 'border-b-2 border-b-accent-500 bg-surface-card text-ink'
                : 'text-on-dark-soft hover:bg-dark-surface-elevated'
            }`}
          >
            <FileTreeIcon name={tab.name} isDir={false} className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate" title={tab.path}>
              {tab.name}
            </span>
            <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
              <button
                type="button"
                aria-label={`Close ${tab.name}`}
                data-testid={`editor-tab-close-${tab.path}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onClose(tab.path)
                }}
                className="absolute inset-0 flex items-center justify-center rounded opacity-0 outline-none hover:bg-dark-surface-elevated focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-focus-ring group-hover:opacity-100 group-focus-within:opacity-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
              {tab.recentlyChanged && (
                <span
                  aria-hidden="true"
                  data-testid={`editor-tab-recently-changed-${tab.path}`}
                  className="h-1.5 w-1.5 rounded-full bg-accent-500 opacity-100 transition-opacity duration-motion-base ease-motion-base group-hover:opacity-0 group-focus-within:opacity-0"
                />
              )}
            </span>
          </div>
        )
      })}

      {overflow.length > 0 && (
        <div className="flex shrink-0 items-center px-1">
          <Listbox
            label="More open files"
            triggerText={`${overflow.length} more`}
            options={overflow.map((tab) => ({ value: tab.path, label: tab.name }))}
            value={activePath ?? ''}
            onChange={onActivate}
            isOpen={overflowOpen}
            onOpenChange={setOverflowOpen}
            testId="editor-tab-overflow"
          />
        </div>
      )}
    </div>
  )
}
