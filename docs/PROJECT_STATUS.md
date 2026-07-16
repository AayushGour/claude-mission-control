# Project Status — Claude Mission Control (CMC)

**Snapshot timestamp: 2026-07-16.** This is a point-in-time snapshot, not a live document — multiple agents are landing work concurrently and this will go stale fast. For current, authoritative status always check `.claude/task-board.md` (live task tracking) and `.claude/logs/*.md` (per-agent handoff notes). This file is the project-manager's periodic synthesis of that state, owned per this project's documentation convention ("project-manager owns the project record"; architect owns the technical record in `.claude/project-context.md`).

Companion docs (separate lanes, written in parallel by other agents — not duplicated here): `docs/ARCHITECTURE.md` (architect — technical design), `docs/RISKS.md` (product-engineer — risk register), `docs/TESTING.md` (tester — test strategy/coverage).

---

## 1. Current phase and overall progress

Delivery model (SRS §23): full v1 scope, landed in phases — each phase feature-complete and independently reviewed/tested before the next begins.

| Phase | Scope | Status |
|---|---|---|
| Plan mode | Requirements, architecture/standards, design system, feasibility spikes | **Done** |
| Phase 1 | Core walking skeleton — single profile, discovery, launch, embedded terminal, one default dashboard View, SQLite persistence, crash reconciliation | **Done** (closed 2026-07-16, PASS with documented caveats) |
| Phase 1.5 | Distribution + update check (cross-platform installers, self-update via re-run) | **Done** (closed 2026-07-16, PASS after one blocking fix) |
| Phase 2 | Organization — Views, Groups, drag/resize/pin layout engine, expanded IDE-like workspace (file explorer + Monaco editor + reused terminal) | **In progress** — planning and backend complete, frontend build underway, close-out review/test not yet started |
| Phase 3 | Multi-profile discovery + usage/limits, notifications (5 triggers × 4 channels), context tracking | **Backlog** — stub only, architect expands at phase start |
| Phase 4 | Global history + search, full workspace-state restore | **Backlog** — stub only |
| Phase 5 | Hardening, sustained-memory budgeting, 3-OS parity, performance-budget verification | **Backlog** — stub only |

Phase 2 breakdown (what's done vs remaining):
- **Planning — done:** T22 (design.md §5–§9 brought to build-ready) and T23 (rendering-risk spike: Monaco, virtualized file tree + fsnotify, react-grid-layout — all three GO with locked libraries and fallbacks).
- **Backend — done:** T24 (View/Group persistence + config constants), T25 (git file-status decorations), T26 (`internal/fsys` — lazy-watch file tree service), T27 (`internal/view` — ViewService), T28 (`lib/ipc` seam extension for the new services).
- **Frontend — mixed:** T29 (shared `ConfirmDialog`) done. Still **todo**: T30 (layout engine — drag/resize/pin via react-grid-layout), T31 (Views + Groups UI), T32 (expanded workspace shell/view-swap), T33 (file explorer panel), T34 (Monaco editor panel).
- **Close-out — not started:** T35 (independent Phase 2 review) and T36 (Phase 2 acceptance testing, including the real-Linux-hardware verification list carried over from the T23 spike) both remain `todo`, blocked on T30–T34 landing first.

## 2. Task-board summary (synthesized, not a raw paste)

**Shipped (done, reviewed, tested):**
- Full Phase 1 stack: Wails v2 scaffold + toolchain, SQLite store/DAOs, PTY wrapper, session registry/lifecycle, external-session discovery (gopsutil), crash reconciliation, git branch lookup, single-profile discovery, themed session-card with embedded xterm.js terminal, launch flow, dashboard shell. Closed out by reviewer (T16, PASS) and tester (T17, PASS with caveats — see §3).
- Full Phase 1.5 distribution stack: cross-platform release CI (macOS `.dmg`, Windows NSIS `.exe`, Linux AppImage), self-detecting install/update scripts (`install.sh`/`install.ps1`), backend update-check service (`internal/update`), and the `update:available` toast/banner UI (T37, renumbered from a T22 collision). Closed out by reviewer (T21) — one blocking defect (B1, broken Linux AppImage `mv` glob) found, fixed by the main thread, and re-verified PASS. Handed to tester.
- Phase 2 planning + backend: design.md fully build-ready for Views/Groups/layout engine/workspace (T22); rendering-risk spike resolved with three GO decisions (T23 → D22/D23/D24); View/Group persistence, file-tree service, ViewService, and the extended IPC seam are all built and unit-tested (T24–T28); shared `ConfirmDialog` component built (T29).

**Actively being worked / next up:**
- Phase 2 frontend build-out: T30 (layout engine), T31 (Views/Groups UI), T32 (workspace shell), T33 (file explorer panel), T34 (Monaco editor panel) — all `status:todo`, assigned to senior-dev, dependencies satisfied (backend + design are ready), not yet started as of this snapshot.

**Queued immediately behind:**
- T35 (reviewer) and T36 (tester) — Phase 2 close-out, gated on T30–T34.
- T15 (architect) — user-facing README/getting-started docs, `status:todo`, low priority (P3), not currently blocking anything.

**Backlog (Phase 3–5):**
- Not yet broken into tasks. Per the board, architect expands each phase into concrete tasks only when the prior phase closes: P3 (multi-profile + notifications + context tracking) at Phase 2 close, P4 (history + global search + full restore) at Phase 3 close, P5 (hardening + cross-platform polish) at Phase 4 close.

## 3. Known open items / follow-ups

None of these are gating current work; tracked here so they aren't lost between phases.

**From T16 (Phase 1 review, non-blocking findings):**
- N1: frontend uses raw status-string literals in a couple of spots (`SessionCard.tsx`, `StatusIndicator.tsx`) instead of exported constants, unlike the Go side. Cosmetic, unresolved.
- N2: `internal/git`'s timeout is written as `5 * 1e9` instead of the idiomatic `5 * time.Second` used elsewhere. Cosmetic, unresolved.
- O1: card-vanishes-on-`session:ended` behavior — **resolved**; confirmed by T17 tester that `finalize` no longer removes finished/crashed sessions from the registry, with direct test coverage added.
- O2: discovery's dedupe only checks in-memory launch-registry PIDs, not persisted DB rows by Cwd+CreateTime — an external process alive across a restart could theoretically be persisted twice. Accepted as a skeleton-level gap; explicitly deferred to Phase 3/4, still open.

**From T17 (Phase 1 test, documented caveats — not blocking, but real gaps):**
- Windows sleep/wake memory budget (<300MB, §15) not testable on the current macOS dev/sandbox environment; remains an open verification item for real Windows hardware/CI, consistent with the D3 risk callout. Expected to be picked up in Phase 5 hardening.
- Full end-to-end launch flow through the actual Wails GUI/IPC boundary (vs. Go/component-level tests) not verified — no display available in the sandbox.
- Real-world <2s discovery timing against dozens/hundreds of live processes not exercised (structurally sound, but untimed at scale).

**From T21 (Phase 1.5 review, non-blocking findings, re-review PASS after B1 fix):**
- N1: `AppVersion` is duplicated as a literal in both `internal/config/update.go` and `frontend/src/features/dashboard/constants.ts` — should be wired to a single source before the first real tagged release so the status bar can't drift from the update-checker baseline. Open.
- N2: `internal/update`'s GitHub API client sets no explicit `User-Agent` header (works today via Go's default, but a descriptive UA is GitHub-recommended etiquette). Trivial, open.
- N3: repo owner/name is hardcoded and duplicated across `install.sh`/`install.ps1`/`internal/config` (three copies, verified identical). Assessed acceptable for v1 since standalone shell/PowerShell can't import Go config; a CI lint tying the three together is flagged as future hardening, not a v1 blocker.
- N4: the `update:available` frontend UI gap flagged in this review — **resolved**, this became T37 and shipped.
- N5: `.pkg` macOS installer format was cut in favor of `.dmg` only (Wails has no native `.pkg` output) — reviewed and accepted as a documented, deliberate scope reduction, not a defect.
- No tagged release has been published yet — CI and install scripts are built and validated but have not been exercised against a real GitHub release. First real `v*` tag push will be the first live end-to-end validation of the whole distribution pipeline.

**From T23 (Phase 2 rendering-risk spike):**
- An explicit "must-verify-on-real-Linux-hardware" list was carried forward rather than resolved in the sandbox: Monaco worker instantiation + typing latency + RSS delta (incl. Windows headroom), react-grid-layout FPS trace under realistic card counts, and fsys file-descriptor budget on Linux inotify / macOS kqueue at scale. This is explicitly assigned to T36 (Phase 2 tester) once the frontend build lands — not yet executed.

**Other:**
- T15 (user-facing README/getting-started docs) remains `status:todo`, P3 priority — no current blocker, just not yet picked up.

## 4. Delivery process reminder

Per SRS §23 and this project's standing rule: the full v1 scope is being built and delivered in phases, with each phase feature-complete and independently reviewed + tested before the next begins. **Nothing in this repository has been committed.** Every phase's work — Phase 1, Phase 1.5, and Phase 2's completed backend/planning tasks — has been staged (`git add`) only, per explicit instruction to never auto-commit. All commits require explicit user go-ahead. Anyone picking up this repo fresh should run `git status` before assuming any prior phase is actually persisted in history — as of this snapshot, it is not; it is all staged working-tree state.

---
*Owner: project-manager. Source: `.claude/task-board.md` and `.claude/logs/*.md` as of 2026-07-16. Re-generate/update this file as phases progress — do not treat it as current beyond the timestamp above.*
