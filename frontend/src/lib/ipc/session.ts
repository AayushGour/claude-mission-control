/**
 * Typed wrappers over SessionService bound methods (internal/session, T6).
 *
 * Events emitted by SessionService (subscribe via `lib/ipc/registry.ts`):
 *   session:changed (payload: SessionDTO) — any session's fields changed
 *   session:ended (payload: SessionDTO) — session moved to terminal state
 *   pty:data:<sessionID> (payload: string) — terminal output for one session
 *
 * See: internal/session/{service,dto}.go, internal/app/app.go (service registration)
 */

// Bound via internal/app.App (not internal/session.SessionService directly
// — see app.go's Bind doc comment for why), so the generated namespace is
// go/app/App even though these are conceptually "session" operations.
import * as SessionService from '../../../wailsjs/go/app/App'

/**
 * SessionDTO — matches internal/session.SessionDTO exactly (Go `json`
 * tags, internal/session/dto.go). This is the single canonical shape for
 * a session on the frontend; other lib/ipc modules (registry.ts) import
 * it from here rather than redeclaring it (coding-standards.md DRY).
 */
export interface SessionDTO {
  id: string
  title: string
  folderPath: string
  repo: string
  profile: string
  /**
   * Unix-millisecond launch timestamp. "Active duration" (design.md/
   * architecture.md's card element) is derived client-side from this,
   * matching internal/session.SessionDTO's own doc comment — CMC never
   * re-derives it server-side per poll.
   */
  launchTime: number
  status: string
  contextCurrent: number
  contextMax: number
  branch: string
  notificationState: string
}

/**
 * List every currently-active session, most-recently-launched first.
 * Served from the Go-side in-memory registry (single source of truth,
 * project-context.md §9.2) — not a second read path over the DB.
 */
export async function listSessions(): Promise<SessionDTO[]> {
  return SessionService.List()
}

/**
 * Launch a new Claude Code session: spawns a real PTY running `claude` in
 * `folder` under `profile`. The returned session's status is already
 * "running" — there is no separate "just launched" step to wait out for
 * a session created through CMC itself (see internal/session.Launch's doc
 * comment for why "just-launched" is reserved for externally-discovered
 * sessions, T7/D8).
 */
export async function launchSession(folder: string, profile: string): Promise<SessionDTO> {
  return SessionService.Launch(folder, profile)
}

/**
 * Send user input to a session's PTY stdin — typed exactly as if entered
 * in a real terminal (§10.3).
 */
export async function writeToSession(sessionID: string, input: string): Promise<void> {
  return SessionService.Write(sessionID, input)
}

/**
 * Resize a session's pseudo-terminal. Parameter order is (cols, rows) —
 * matches internal/pty's own Resize(cols, rows) convention (D13) and
 * internal/session.SessionService.Resize's Go signature exactly. (Earlier
 * draft comments in this file suggested (rows, cols); this order
 * supersedes that guess — see project-context.md Decision D14.)
 */
export async function resizeSession(sessionID: string, cols: number, rows: number): Promise<void> {
  return SessionService.Resize(sessionID, cols, rows)
}

/**
 * Explicitly close a session (e.g. the user closes its card). Always
 * results in status "finished", never "crashed" — see
 * internal/session.SessionService.Close's doc comment.
 */
export async function closeSession(sessionID: string): Promise<void> {
  return SessionService.Close(sessionID)
}
