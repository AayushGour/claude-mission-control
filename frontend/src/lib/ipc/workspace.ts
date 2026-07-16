/**
 * Typed wrappers over the workspace split-pane persistence bound methods
 * (internal/app.App.GetWorkspaceSplit/SetWorkspaceSplit, T32/D25 point 5/D26).
 *
 * No dedicated events — split-pane ratio changes are read on workspace-open
 * and written on drag-end only, never live-broadcast.
 *
 * See: internal/app/app.go, internal/config/appstate.go
 */

import * as AppBinding from '../../../wailsjs/go/app/App'

/**
 * Get sessionID's persisted split-pane ratio blob. Resolution order
 * (D25 point 5): this session's own override, else the global default (the
 * last ratio any session saved), else "" if neither has ever been set —
 * callers should fall back to their own built-in default in that case.
 * The blob's shape is opaque to the backend; see
 * `features/workspace/splitPersistence.ts` for the frontend-side shape.
 */
export async function getWorkspaceSplit(sessionID: string): Promise<string> {
  return AppBinding.GetWorkspaceSplit(sessionID)
}

/**
 * Persist sessionID's split-pane ratio blob. Also becomes the new global
 * default for the next never-before-resized session (design.md §5.2e).
 */
export async function setWorkspaceSplit(sessionID: string, splitJSON: string): Promise<void> {
  return AppBinding.SetWorkspaceSplit(sessionID, splitJSON)
}
