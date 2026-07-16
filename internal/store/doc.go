// Package store owns SQLite persistence (modernc.org/sqlite, pure-Go
// driver, D2): schema, an embedded-.sql migration mechanism, and DAOs.
// T3 (task-board.md) landed Session, Profile, and app_state — the Phase 1
// entities. T24 (D25) added View and Group (+ group_members, custom
// grouping's membership list) — the Phase 2 entities, following the same
// pattern established by T3. History (Phase 4 per project-context.md's
// Architecture/Data-model section) gets its own DAO when that phase
// lands. All queries are parameterized via these DAOs — no string-built
// SQL lives outside this package (coding-standards.md Security musts).
package store
