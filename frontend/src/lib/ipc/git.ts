/**
 * Typed wrappers over GitService bound methods (internal/git, T9).
 *
 * Bound via internal/app.App (not internal/git.GitService directly —
 * project-context.md Decision D15), so the generated namespace is
 * go/app/App even though this is conceptually a "git" operation.
 *
 * See: internal/git/git.go, internal/app/app.go
 */

import * as AppBinding from '../../../wailsjs/go/app/App'

export interface GitStatusDTO {
  branch: string
  repoRoot: string
}

/**
 * Get folder's current branch + repo root. Both fields are empty strings
 * (not an error) when folder isn't a git repository — the card renders
 * "—" for that case (design.md), not an error state.
 */
export async function getGitStatus(folder: string): Promise<GitStatusDTO> {
  return AppBinding.GitStatus(folder)
}

/**
 * DiffStatDTO — matches internal/git.DiffStatDTO exactly (Go `json` tags).
 * Aggregate insertions/deletions across a repo's working tree (design.md
 * §5.2d's Expanded Workspace metadata bar "+N −N" chip, T32).
 */
export interface DiffStatDTO {
  added: number
  removed: number
}

/**
 * Get folder's aggregate insertions/deletions across its working tree.
 * Both fields are 0 (not an error) when folder isn't a git repository or
 * has no uncommitted changes.
 */
export async function getGitDiffStat(folder: string): Promise<DiffStatDTO> {
  return AppBinding.GitDiffStat(folder)
}
