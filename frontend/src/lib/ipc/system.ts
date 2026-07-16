/**
 * Typed wrappers over SystemService bound methods (internal/app, built-in).
 *
 * TODO: Wrap once SystemService bound methods are wired (likely T13 launch flow).
 * Currently a placeholder — feature code should NOT import from here yet.
 *
 * Expected shape (to be confirmed once bindings are generated):
 *   SystemService.PickFolder() -> Promise<string> — native folder-picker dialog
 *
 * See: internal/app/app.go (service registration)
 */

// TODO: import { SystemService } from '../../wailsjs/go/internal/app'

// TODO: export async function pickFolder(): Promise<string> {
//   return SystemService.PickFolder()
// }

// Placeholder export to make this a valid module
export const systemStubExport = true
