/**
 * Update-related types for the internal/update service (T20).
 *
 * Events emitted when a newer version is detected:
 *   update:available (payload: UpdateAvailableDTO) — new version published
 *
 * See: internal/update/update.go
 */

/**
 * UpdateAvailableDTO — payload for the update:available event.
 * Matches internal/update.UpdateAvailableDTO exactly (Go `json` tags).
 */
export interface UpdateAvailableDTO {
  currentVersion: string
  latestVersion: string
  releaseUrl: string
}
