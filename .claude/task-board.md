# Task board — Claude Mission Control (CMC)

Owner: architect creates/assigns. Each agent updates its own task's status.

Format:
`- [ ] T<id> [owner] <title>  prio:<P0|P1|P2|P3>  status:<todo|wip|review|test|done|blocked>  deps:<ids|->`
owners: architect | product-engineer | ux-designer | senior-dev | junior-dev | devops | reviewer | tester
prio (PM sets): P0 critical · P1 high · P2 medium · P3 low

Delivery is **full v1 scope, landed in phases** (SRS §23): each phase is feature-complete + reviewed before the next starts. Only Phase 1 and the D9 release/update tasks are broken to task-level detail; Phases 2–5 are backlog stubs — architect expands each into full tasks when its phase begins. Never auto-commit — stage only, wait for user go-ahead (§23).

---

## Plan mode  (done)
- [x] T0 [business-analyst] Requirements → project-context.md  prio:P1  status:done
- [x] T1 [architect] Design + standards + task split (Architecture+Decisions D5–D9, coding-standards, this board)  prio:P1  status:done
- [x] T1a [ux-designer] Flows + design system + a11y AC → design.md  prio:P2  status:done  deps:T1
- [x] T1b [product-engineer] Spike Q1 (external detection → gopsutil, D8) + Q2 (crash reconciliation, D7)  prio:P1  status:done  deps:T1

---

## Phase 1 — Core walking skeleton  (single profile, one default View)
Vertical slice proving the whole stack: launch + discover Claude sessions, embedded PTY terminal per card, one default dashboard View, SQLite persistence, crash reconciliation. EXCLUDES (Phase 2+): multi-profile, Views/Groups/drag-resize, expanded workspace/Monaco, notifications, history/search.

### Foundation
- [ ] T2 [devops] Wails v2 scaffold: Go module + React/TS/Tailwind frontend, `-tags webkit2_41` Linux build (D3), lint+test wired (golangci-lint, gofmt/goimports, eslint, prettier, vitest, go test) + Makefile/pnpm scripts per coding-standards  prio:P1  status:todo  deps:T1
- [ ] T3 [senior-dev] `internal/config` + `internal/store`: SQLite (modernc.org/sqlite) schema + migrations + DAOs for Session, Profile, app_state; Session must persist the D7 reconciliation fields (`pid, process_create_time, cwd, profile, launch_time, last_heartbeat, status`); single constants/config module (paths, DB path, event-name constants, status enum, context thresholds)  prio:P1  status:todo  deps:T2
- [ ] T4 [junior-dev] `lib/ipc` frontend seam: typed wrappers over generated wailsjs bindings + central event-subscription registry + shared name constants (string-for-string identical to Go `config`)  prio:P2  status:todo  deps:T2,T3

### Backend core
- [ ] T5 [senior-dev] `internal/pty`: go-pty wrapper — create PTY, run real `claude` CLI, stream stdout as `pty:data:<id>` events, accept writes, resize (polled on Windows, no SIGWINCH — D3), teardown; exec boundary behind an interface for tests  prio:P1  status:todo  deps:T3
- [ ] T6 [senior-dev] `internal/session`: Session registry (single source of truth §9.2) + lifecycle state machine (just-launched/running/needs-input/finished/crashed) + `SessionService` bound methods (List/Launch/Write/Resize/Close) + `session:changed`/`session:ended` events; write periodic `last_heartbeat` while running (D7)  prio:P1  status:todo  deps:T3,T5
- [ ] T7 [senior-dev] `internal/discovery` (D8): enumerate processes via `shirou/gopsutil/v3/process`, detect external `claude` sessions (basename match + current-user + not-in-launch-registry), identity = `Cwd()`+`CreateTime()`, profile from `CLAUDE_CONFIG_DIR` env (gopsutil `Environ()`, `ps eww` fallback on macOS), emit `session:discovered` + "Just Launched" badge, <2s startup scan (§15); degrade gracefully if Windows `PROCESS_VM_READ` blocked  prio:P1  status:todo  deps:T6
- [ ] T8 [senior-dev] `internal/reconcile` (D7): on startup, liveness-check persisted `running` sessions by PID + `process_create_time` (guards PID reuse) — alive+match → badge as orphaned (no terminal re-attach, it's impossible), offer manual "mark ended", never auto-kill; dead/PID-reused → mark crashed in History using `last_heartbeat` as end time  prio:P1  status:todo  deps:T6
- [ ] T9 [junior-dev] `internal/git`: `os/exec` shell-out for current branch + repo root (arg slices, never `sh -c`); `GitService.Status(folder)` bound method → card branch field  prio:P2  status:todo  deps:T3
- [ ] T10 [junior-dev] `internal/profile` (single-profile subset): discover `~/.claude` config dir, expose one `ProfileDTO` via `ProfileService.List`; multi-profile + usage/limits is Phase 3  prio:P2  status:todo  deps:T3

### Frontend core (design.md is the spec)
- [ ] T11 [junior-dev] Tailwind theme from design.md tokens (warm-neutral palette, spacing, radii, typography) + context-usage threshold constants (green 0–59 / yellow 60–79 / orange 80–92 / red 93–100, ux-designer decision) in one place, no inline literals  prio:P2  status:todo  deps:T2
- [ ] T12 [senior-dev] `features/session-card`: 8-element card (§10.4) with embedded xterm.js wired to `Session.Write` (input) + `pty:data` event (output), 5 status states + context indicator per design.md; bounded scrollback + off-screen throttle (memory mitigation, D3)  prio:P1  status:todo  deps:T4,T5,T6,T11
- [ ] T13 [junior-dev] `features/launch`: new-session flow (§10.2) — `SystemService.PickFolder` native dialog → profile picker (single profile P1) → `Session.Launch`, card appears with no manual refresh  prio:P2  status:todo  deps:T4,T6,T11
- [ ] T14 [senior-dev] `features/dashboard`: primary layout (§12) — profiles bar (single), sidebar shell, session grid (static, no drag in P1), status bar; TanStack Query on `Session.List` invalidated by session events (D6)  prio:P1  status:todo  deps:T4,T12,T13
- [ ] T15 [architect] User-facing docs: README overview + getting-started/setup (what CMC is, how it fits, install/run)  prio:P3  status:todo  deps:T14

### Phase 1 close-out
- [ ] T16 [reviewer] Independent review of Phase 1 backend+frontend + integration (design, correctness, standards, memory mitigation, no magic strings across the IPC seam)  prio:P1  status:todo  deps:T6,T7,T8,T9,T10,T12,T13,T14
- [ ] T17 [tester] Validate Phase 1 vs AC: launch flow, external-session badge, embedded-terminal parity with system terminal, <2s discovery, persistence + crash-reconciliation across restart, sleep/wake memory test (§15 <300MB)  prio:P1  status:todo  deps:T16

---

## Phase 1.5 — Distribution + update check  (v1 scope per SRS §8/§10.16/§22 D4/D9 — NOT a stub)
Parallelizable with Phase 2; does not block the Phase 1 core loop.
- [ ] T18 [devops] Cross-platform release CI: signed/notarized macOS `.dmg`+`.pkg`, Windows NSIS `.exe` (`wails build -nsis`), Linux AppImage; publish to GitHub Releases  prio:P2  status:todo  deps:T2
- [ ] T19 [devops] Self-detecting install scripts on GitHub Releases: `install.sh` (macOS/Linux, detects OS+arch, `curl|sh`) + `install.ps1` (Windows, `irm|iex`); same script doubles as the update mechanism (re-run to update)  prio:P2  status:todo  deps:T18
- [ ] T20 [senior-dev] `internal/update` (§10.16): throttled GitHub-Releases version check on startup, emit `update:available`; in-app non-blocking notification directs user to re-run the install command (no silent self-replacing binary — deferred)  prio:P2  status:todo  deps:T3
- [ ] T21 [reviewer] Review T18–T20  prio:P2  status:todo  deps:T18,T19,T20

---

## Phase 2 — Organization: Views, Groups, layout engine, expanded workspace  (BACKLOG — expand at phase start)
Full §10.5–§10.10, §13: multi-View (§9.3), Groups (§9.4, default folder), drag/resize/pin/collapse layout engine at 60 FPS (react-grid-layout, transform-based, commit on drag-end — see design.md), expanded workspace = file explorer + Monaco (tabs, syntax, find/replace, immediate-to-disk writes) + `fsys` recursive fsnotify tree + git-status decorations. D3 Monaco/WebKitGTK rendering spike lands before Monaco work.
- [ ] P2 [architect] Expand Phase 2 into tasks when Phase 1 closes  prio:P2  status:todo  deps:T17

## Phase 3 — Multi-profile, notifications, context tracking  (BACKLOG — expand at phase start)
Full §10.11–§10.13: auto-discover all `~/.claude*` profiles + usage/limits/reset + live new-profile detection (fsnotify); notifications = 5 triggers × 4 channels (beeep goroutine+timeout, D2) + resolve-on-view; context tracking with thresholds already set in design.md.
- [ ] P3 [architect] Expand Phase 3 into tasks when Phase 2 closes  prio:P2  status:todo  deps:P2

## Phase 4 — History + global search + full persistence  (BACKLOG — expand at phase start)
Full §9.5–§9.6, §10.14–§10.15, §14: global history archive (independent of Views), metadata-only global search (assumption #7), full workspace restore (Views/layouts/groups/window state/recent/prefs) within the <2s startup budget.
- [ ] P4 [architect] Expand Phase 4 into tasks when Phase 3 closes  prio:P3  status:todo  deps:P3

## Phase 5 — Hardening + cross-platform polish  (BACKLOG — expand at phase start)
Sustained-memory budgeting under long background runs (D3 overnight-growth risk), 3-OS behavior parity (§16), performance-budget verification (§15), packaging polish. Some hardening (memory, sleep/wake) begins at T17 and continues here.
- [ ] P5 [architect] Expand Phase 5 into tasks when Phase 4 closes  prio:P3  status:todo  deps:P4
