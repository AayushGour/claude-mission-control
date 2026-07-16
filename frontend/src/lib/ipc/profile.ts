/**
 * Typed wrappers over ProfileService bound methods (internal/profile, T10).
 *
 * Bound via internal/app.App (not internal/profile.ProfileService directly
 * — project-context.md Decision D15), so the generated namespace is
 * go/app/App even though these are conceptually "profile" operations.
 *
 * Phase 1 scope: single default profile only (name + configPath).
 * Multi-profile discovery + usage/limits is Phase 3.
 *
 * See: internal/profile/profile.go, internal/app/app.go
 */

import * as AppBinding from '../../../wailsjs/go/app/App'

export interface ProfileDTO {
  name: string
  configPath: string
}

/**
 * List the discovered Claude profile(s). Phase 1 returns at most one
 * (the default `~/.claude` or `$CLAUDE_CONFIG_DIR` profile) — an empty
 * array means no Claude config directory was found yet.
 */
export async function listProfiles(): Promise<ProfileDTO[]> {
  return AppBinding.ListProfiles()
}
