/**
 * Sidebar (design.md §3.1/§7.1, left of the dashboard). Views section is
 * real (Phase 2, T31 — create/rename/delete/reorder + active-View
 * switching, `features/views/ViewsSidebarSection`), replacing Phase 1's
 * static single "All Sessions" entry (D17 point 5).
 *  - Search, History, Notifications, Settings: none of these features
 *    exist yet (search is Phase 4, notifications/history are Phase 3/4)
 *    — rendered as inert placeholders so the layout matches the wireframe
 *    (task brief), but not wired to any functionality and not focusable
 *    (nothing would happen on activation).
 */
import { Bell, Clock, Search, Settings } from 'lucide-react'
import { ViewsSidebarSection } from '../views'

export function Sidebar() {
  return (
    <nav
      className="flex w-56 shrink-0 flex-col gap-6 overflow-y-auto border-r border-hairline bg-surface-soft p-3"
      aria-label="Dashboard navigation"
      data-testid="sidebar"
    >
      <div
        className="flex items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-muted"
        aria-disabled="true"
        data-testid="search-placeholder"
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Search</span>
        <span className="ml-auto text-xs" aria-hidden="true">
          ⌘K
        </span>
      </div>

      <ViewsSidebarSection />

      <ul role="list" className="flex flex-col gap-1 border-t border-hairline-soft pt-3 text-sm">
        <li>
          <span
            className="flex items-center gap-2 rounded-md px-3 py-2 text-muted"
            aria-disabled="true"
            data-testid="nav-history"
          >
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            History
          </span>
        </li>
        <li>
          <span
            className="flex items-center gap-2 rounded-md px-3 py-2 text-muted"
            aria-disabled="true"
            data-testid="nav-notifications"
          >
            <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
            Notifications
          </span>
        </li>
        <li>
          <span
            className="flex items-center gap-2 rounded-md px-3 py-2 text-muted"
            aria-disabled="true"
            data-testid="nav-settings"
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            Settings
          </span>
        </li>
      </ul>
    </nav>
  )
}
