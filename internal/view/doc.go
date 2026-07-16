// Package view implements task-board.md T27: ViewService, the Phase 2
// persistence-orchestration layer for Views and (custom) Groups over
// internal/store's ViewDAO/GroupDAO (T24, D25/D26).
//
// This package deliberately does NOT compute grouping, sorting, or
// filtering — per D25, that computation stays entirely client-side
// (extends Phase 1's frontend groupSessions.ts), operating on the live
// TanStack-cached session list. ViewService's only job is to store and
// retrieve each View's configuration (grouping/sort mode, opaque
// filters/layout JSON blobs) and each custom Group's membership, and to
// announce every mutation via config.EventViewChanged/EventGroupChanged so
// the frontend knows to re-fetch and re-derive its client-side view.
//
// Business rule enforced here (§9.4/§9.6, explicitly called out in
// task-board.md T27): deleting a View or a Group NEVER touches a Session
// or History row, and never signals a running session's process — it only
// removes the View/Group's own row(s). store.ViewDAO/GroupDAO's Delete
// methods have no code path that references the sessions table at all
// (FK ON DELETE CASCADE only reaches views -> groups -> group_members);
// this package adds no session-touching logic on top.
package view
