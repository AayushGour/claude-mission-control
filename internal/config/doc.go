// Package config is the single source of truth for CMC's constants and
// environment/config loading: filesystem paths, the SQLite DB path,
// Wails event-name constants, the session status enum, and context-usage
// thresholds. Nothing else in the codebase hardcodes these values inline
// (coding-standards.md Non-negotiables — no magic strings/numbers).
//
// Filled in by T3 (internal/store task, same owner wires config alongside
// it per task-board.md).
package config
