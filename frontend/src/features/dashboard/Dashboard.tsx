/**
 * Primary Dashboard (design.md §3) — the app's home screen (story 1).
 * Composes the profiles bar, sidebar, session grid, and status bar around
 * TanStack Query's `useSessionsQuery`/`useProfilesQuery`/`useViewsQuery`
 * (Decision D6), with the T13 `LaunchModal` wired to the "+ New Session"
 * entry point(s).
 *
 * Phase 2 (task-board.md T31): multi-View (sidebar CRUD, `features/views`)
 * replaces Phase 1's single static View; the active View's grouping/sort/
 * filter/layout config drives `SessionGrid`'s render — the actual
 * grouping/sorting/filtering COMPUTATION happens client-side over the
 * already-fetched session list (D25), this component just resolves which
 * View is active and passes its persisted config down.
 *
 * Wires update:available event (T22) to StatusBar via UpdateIndicator.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FolderX, Inbox, SearchX } from 'lucide-react'
import { LaunchModal } from '../launch'
import {
  SESSIONS_QUERY_KEY,
  useProfilesQuery,
  useSessionsQuery,
  useViewsQuery,
} from '../../queries'
import { eventRegistry, updateViewLayout } from '../../lib/ipc'
import {
  createGroup,
  deleteGroup,
  moveToGroup as moveSessionToGroup,
  renameGroup,
  reorderGroups,
  setGroupCollapsed,
} from '../../lib/ipc'
import type { GroupingMode, SessionDTO, UpdateAvailableDTO } from '../../lib/ipc'
import { useTerminalHostReconciler } from '../../lib/terminal'
import { useViewStore } from '../../stores'
import { ViewToolbar, useActiveView } from '../views'
import { Workspace } from '../workspace'
import { applyViewFilters, parseViewFilters } from './filterSessions'
import { sessionGroupKey, type SessionGroup } from './groupSessions'
import { EmptyState } from './EmptyState'
import { ProfilesBar } from './ProfilesBar'
import { SessionGrid } from './SessionGrid'
import { SessionGridSkeleton } from './SessionGridSkeleton'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'

export function Dashboard() {
  const queryClient = useQueryClient()
  const sessionsQuery = useSessionsQuery()
  const profilesQuery = useProfilesQuery()
  const viewsQuery = useViewsQuery()
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateAvailableDTO | null>(null)
  const [isDismissed, setIsDismissed] = useState(false)
  // Expanded Workspace (design.md §5, T32): only one session's workspace
  // can be open at a time — a single piece of state, not a stack/list —
  // and expanding a second session while one is already open just
  // replaces this value (design.md §5.0), never stacks.
  const [expandedSession, setExpandedSession] = useState<SessionDTO | null>(null)

  const sessions = sessionsQuery.data ?? []
  const profiles = profilesQuery.data ?? []
  const views = viewsQuery.data ?? []
  const activeView = useActiveView(views)

  // Dispose a session's shared terminal host (lib/terminal, T32) the
  // moment it actually leaves the live session list — never merely
  // because nothing currently renders it (e.g. scrolled off-grid, or a
  // DIFFERENT session's workspace is open, design.md §5.0). `null` while
  // the query hasn't confirmed a successful result yet, so a transient
  // loading/error state can never be misread as "every session ended".
  // Depends on `sessionsQuery.data` directly (not the `sessions` local,
  // which is a fresh `?? []` array every render) so this only recomputes
  // when the query's actual data reference changes.
  const sessionIDsForTerminalReconciliation = useMemo(
    () => (sessionsQuery.isSuccess ? (sessionsQuery.data ?? []).map((s) => s.id) : null),
    [sessionsQuery.isSuccess, sessionsQuery.data],
  )
  useTerminalHostReconciler(sessionIDsForTerminalReconciliation)
  const setActiveViewId = useViewStore((state) => state.setActiveViewId)
  const isDerivedGroupCollapsed = useViewStore((state) => state.isDerivedGroupCollapsed)
  const toggleDerivedGroupCollapsed = useViewStore((state) => state.toggleDerivedGroupCollapsed)

  const isLoading = sessionsQuery.isLoading || profilesQuery.isLoading || viewsQuery.isLoading
  const isError = sessionsQuery.isError || profilesQuery.isError || viewsQuery.isError

  const openLaunchModal = useCallback(() => setIsLaunchModalOpen(true), [])
  const closeLaunchModal = useCallback(() => setIsLaunchModalOpen(false), [])
  const closeWorkspace = useCallback(() => setExpandedSession(null), [])

  // The workspace reads the LIVE session (status/context/branch keep
  // updating while it's open, same `Session` query the card reads,
  // design.md §5.2d) — `expandedSession` only pins WHICH session is
  // expanded, not a frozen snapshot of its fields. Falls back to the
  // snapshot if the session was removed from the list entirely (e.g. it
  // ended) so the workspace doesn't blank out from under an open Back
  // button.
  const expandedLiveSession = expandedSession
    ? (sessions.find((s) => s.id === expandedSession.id) ?? expandedSession)
    : null

  // Subscribe to update:available event (T22 — internal/update, D9).
  // Dismissal is per-session only; doesn't persist across restarts.
  useEffect(() => {
    const unsubscribe = eventRegistry.subscribeUpdateAvailable((info) => {
      setUpdateInfo(info)
      setIsDismissed(false)
    })

    return () => {
      unsubscribe()
    }
  }, [])

  // Belt-and-suspenders: the backend's own `session:changed` event (fired
  // by SessionService.Launch) already invalidates this query via
  // `useSessionsQuery`'s subscription — this direct invalidation just
  // guarantees the new card shows up the instant Launch resolves, without
  // waiting on event-delivery ordering (D6: still the same single query
  // key, not a second source of truth).
  const handleLaunchSuccess = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY })
  }, [queryClient])

  // Derived-grouping collapse (folder/repository/profile/branch/status)
  // is client-only (useViewStore, T31 scoping note — no backing Group DB
  // row to persist against); Custom-group collapse is real persisted
  // state (`setGroupCollapsed`, ViewService) — see `SessionGroup.collapsed`'s
  // own doc comment in `groupSessions.ts`.
  const isGroupCollapsed = useCallback(
    (mode: GroupingMode, group: SessionGroup) =>
      isDerivedGroupCollapsed(sessionGroupKey(mode, group)),
    [isDerivedGroupCollapsed],
  )
  const handleToggleGroupCollapse = useCallback(
    (mode: GroupingMode, group: SessionGroup) => {
      if (group.groupId) {
        setGroupCollapsed(group.groupId, !group.collapsed).catch((err: unknown) => {
          console.error('Dashboard: failed to persist group collapse state', err)
        })
      } else {
        toggleDerivedGroupCollapsed(sessionGroupKey(mode, group))
      }
    },
    [toggleDerivedGroupCollapsed],
  )

  const handleRenameGroup = useCallback((groupId: string, name: string) => {
    renameGroup(groupId, name).catch((err: unknown) => {
      console.error('Dashboard: failed to rename group', err)
    })
  }, [])

  const handleDeleteGroup = useCallback((groupId: string) => {
    deleteGroup(groupId).catch((err: unknown) => {
      console.error('Dashboard: failed to delete group', err)
    })
  }, [])

  const handleReorderGroups = useCallback(
    (groupIds: string[]) => {
      if (!activeView) return
      reorderGroups(activeView.id, groupIds).catch((err: unknown) => {
        console.error('Dashboard: failed to reorder groups', err)
      })
    },
    [activeView],
  )

  const handleLayoutChange = useCallback(
    (layoutJson: string) => {
      if (!activeView) return
      updateViewLayout(activeView.id, layoutJson).catch((err: unknown) => {
        console.error('Dashboard: failed to persist layout', err)
      })
    },
    [activeView],
  )

  const moveToGroupConfig = activeView
    ? {
        groups: activeView.groups,
        onMove: (session: SessionDTO, groupId: string) => {
          moveSessionToGroup(activeView.id, session.folderPath, groupId).catch((err: unknown) => {
            console.error('Dashboard: failed to move session to group', err)
          })
        },
        onCreateGroup: (name: string) => createGroup(activeView.id, name),
      }
    : undefined

  const filteredSessions = activeView
    ? applyViewFilters(sessions, parseViewFilters(activeView.filtersJson))
    : sessions

  function renderMain() {
    if (isLoading) {
      return <SessionGridSkeleton />
    }

    if (isError) {
      return (
        <div
          className="flex h-full items-center justify-center text-sm text-danger-500"
          role="alert"
        >
          Couldn&apos;t load sessions. Check the CMC backend and try again.
        </div>
      )
    }

    if (profiles.length === 0) {
      return (
        <EmptyState
          testId="empty-no-profiles"
          icon={FolderX}
          title="No Claude profiles found"
          description="CMC couldn't find a Claude profile. Install the Claude Code CLI and run it at least once to create a ~/.claude configuration directory, then relaunch CMC."
        />
      )
    }

    if (sessions.length === 0) {
      return (
        <EmptyState
          testId="empty-no-sessions"
          icon={Inbox}
          title="No sessions yet"
          description="Launch your first Claude Code session to see it here."
          actionLabel="+ New Session"
          onAction={openLaunchModal}
        />
      )
    }

    if (!activeView) {
      return <SessionGridSkeleton />
    }

    return (
      <>
        <ViewToolbar
          views={views}
          activeView={activeView}
          sessions={sessions}
          onSelectView={setActiveViewId}
        />
        {filteredSessions.length === 0 ? (
          <EmptyState
            testId="empty-filtered-view"
            icon={SearchX}
            title="No sessions match this View"
            description="Try adjusting or clearing this View's filters above."
          />
        ) : (
          <SessionGrid
            sessions={filteredSessions}
            groupingMode={activeView.groupingMode}
            sortMode={activeView.sortMode}
            customGroups={activeView.groups}
            layoutJson={activeView.layoutJson}
            onLayoutChange={handleLayoutChange}
            onExpand={setExpandedSession}
            isGroupCollapsed={isGroupCollapsed}
            onToggleGroupCollapse={handleToggleGroupCollapse}
            onRenameGroup={handleRenameGroup}
            onDeleteGroup={handleDeleteGroup}
            onReorderGroups={handleReorderGroups}
            moveToGroup={moveToGroupConfig}
          />
        )}
      </>
    )
  }

  return (
    <div className="flex h-screen flex-col bg-canvas text-ink" data-testid="dashboard">
      {expandedLiveSession ? (
        // Expanded Workspace (design.md §5.0/D25 point 7): swaps the
        // ENTIRE main content region (Profiles bar + Sidebar + Session
        // grid) — the Status bar below persists unchanged either way, it's
        // global app chrome, not Dashboard-specific.
        <div className="min-h-0 flex-1" data-testid="dashboard-workspace-region">
          <Workspace session={expandedLiveSession} onBack={closeWorkspace} />
        </div>
      ) : (
        <>
          <ProfilesBar profiles={profiles} sessions={sessions} onNewSession={openLaunchModal} />
          <div className="flex flex-1 overflow-hidden">
            <Sidebar />
            <main className="flex-1 overflow-y-auto p-4" data-testid="dashboard-main">
              {renderMain()}
            </main>
          </div>
        </>
      )}
      <StatusBar
        sessionCount={sessions.length}
        profileCount={profiles.length}
        updateInfo={!isDismissed ? updateInfo : null}
        onDismissUpdate={() => setIsDismissed(true)}
      />
      {isLaunchModalOpen && (
        <LaunchModal onClose={closeLaunchModal} onSuccess={handleLaunchSuccess} />
      )}
    </div>
  )
}
