// Package profile discovers Claude Code config directories (~/.claude and,
// from Phase 3 onward, ~/.claude* variants) and exposes them via the bound
// ProfileService.List method. Phase 1 scope is the single default-profile
// subset only; multi-profile discovery + usage/limits is Phase 3.
//
// Filled in by T10 (task-board.md).
package profile
