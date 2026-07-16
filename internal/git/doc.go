// Package git shells out to the system `git` CLI (os/exec, argument slices
// only — never sh -c, coding-standards.md Security musts) to resolve the
// current branch and repo root for a session's working directory, exposed
// via the bound GitService.Status method.
//
// Filled in by T9 (task-board.md).
package git
