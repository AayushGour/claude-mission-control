/**
 * Typed wrappers over ViewService bound methods (internal/view, T27).
 *
 * Events emitted by ViewService (subscribe via `lib/ipc/registry.ts`):
 *   view:changed (payload: {IDs}) — a View or multiple Views changed
 *   group:changed (payload: {ViewID, IDs}) — a Group or multiple Groups changed
 *
 * See: internal/view/service.go, internal/config/view.go, internal/app/app.go (service registration)
 */

import * as AppBinding from '../../../wailsjs/go/app/App'

/**
 * GroupingMode — per-View grouping-mode enum (design.md §7.3/§8.1).
 * Stored in Go as string values (folder/repository/profile/branch/status/custom).
 */
export type GroupingMode = 'folder' | 'repository' | 'profile' | 'branch' | 'status' | 'custom'

/**
 * SortMode — per-View sort-mode enum (design.md §7.3).
 * Applied within each group, not globally.
 */
export type SortMode = 'recent' | 'name' | 'status' | 'duration'

/**
 * GroupDTO — matches internal/view.GroupDTO exactly (Go `json` tags).
 * Represents a single group within a View.
 */
export interface GroupDTO {
  id: string
  viewId: string
  name: string
  position: number
  collapsed: boolean
  members: string[] // session folder paths (cwd) for custom groups
}

/**
 * ViewDTO — matches internal/view.ViewDTO exactly (Go `json` tags).
 * Represents a single View with its groups and layout settings.
 */
export interface ViewDTO {
  id: string
  name: string
  position: number
  groupingMode: GroupingMode
  sortMode: SortMode
  filtersJson: string // JSON-serialized filter settings
  layoutJson: string // JSON-serialized grid layout blob (commit-on-drag-end)
  groups: GroupDTO[] // groups within this View, with members inline
}

/**
 * List all Views with their Groups. Returns a View and its Groups with members inline
 * (one call gives the frontend everything for View selection).
 */
export async function listViews(): Promise<ViewDTO[]> {
  const views = await AppBinding.ListViews()
  return views as ViewDTO[]
}

/**
 * Create a new View with the given name. Returns the new View.
 */
export async function createView(name: string): Promise<ViewDTO> {
  const view = await AppBinding.CreateView(name)
  return view as ViewDTO
}

/**
 * Rename a View by ID.
 */
export async function renameView(viewID: string, newName: string): Promise<void> {
  return AppBinding.RenameView(viewID, newName)
}

/**
 * Delete a View by ID. Never touches persisted sessions or History.
 * Cascades: the View's Groups and group memberships are deleted.
 */
export async function deleteView(viewID: string): Promise<void> {
  return AppBinding.DeleteView(viewID)
}

/**
 * Reorder Views. Takes an array of View IDs in new order (all Views, top to bottom).
 */
export async function reorderViews(viewIDs: string[]): Promise<void> {
  return AppBinding.ReorderViews(viewIDs)
}

/**
 * Update a View's layout blob (grid-position data, committed on drag-end per D24).
 */
export async function updateViewLayout(viewID: string, layoutJson: string): Promise<void> {
  return AppBinding.UpdateViewLayout(viewID, layoutJson)
}

/**
 * Update a View's grouping mode.
 */
export async function updateViewGrouping(viewID: string, mode: GroupingMode): Promise<void> {
  return AppBinding.UpdateViewGrouping(viewID, mode)
}

/**
 * Update a View's sort mode.
 */
export async function updateViewSort(viewID: string, mode: SortMode): Promise<void> {
  return AppBinding.UpdateViewSort(viewID, mode)
}

/**
 * Update a View's filters JSON (opaque to the backend, computed client-side per D25).
 */
export async function updateViewFilters(viewID: string, filtersJson: string): Promise<void> {
  return AppBinding.UpdateViewFilters(viewID, filtersJson)
}

/**
 * Create a new custom Group within a View.
 * @param viewID the parent View's ID
 * @param name the group name
 * @returns the new Group
 */
export async function createGroup(viewID: string, name: string): Promise<GroupDTO> {
  const group = await AppBinding.CreateGroup(viewID, name)
  return group as GroupDTO
}

/**
 * Rename a custom Group.
 * @param groupID the group's ID (scoped to a specific View)
 * @param newName the new name
 */
export async function renameGroup(groupID: string, newName: string): Promise<void> {
  return AppBinding.RenameGroup(groupID, newName)
}

/**
 * Delete a custom Group.
 * @param groupID the group's ID
 */
export async function deleteGroup(groupID: string): Promise<void> {
  return AppBinding.DeleteGroup(groupID)
}

/**
 * Reorder Groups within a View.
 * @param viewID the parent View's ID
 * @param groupIDs an array of Group IDs in new order (within that View only)
 */
export async function reorderGroups(viewID: string, groupIDs: string[]): Promise<void> {
  return AppBinding.ReorderGroups(viewID, groupIDs)
}

/**
 * Persist a custom Group's collapse UI-state (design.md §6.4/§8.3 — "collapse
 * state persists per View across restarts"). Custom groups only — derived
 * groupings (folder/repository/profile/branch/status) have no backing
 * Group row and their collapse state is client-side only (T31 scoping note).
 */
export async function setGroupCollapsed(groupID: string, collapsed: boolean): Promise<void> {
  return AppBinding.SetGroupCollapsed(groupID, collapsed)
}

/**
 * Move a session to a custom Group within the same View.
 * @param viewID the parent View's ID
 * @param sessionKey the session's folder path (cwd)
 * @param groupID the target Group's ID (or empty string to move to "Ungrouped")
 */
export async function moveToGroup(
  viewID: string,
  sessionKey: string,
  groupID: string,
): Promise<void> {
  return AppBinding.MoveToGroup(viewID, sessionKey, groupID)
}
