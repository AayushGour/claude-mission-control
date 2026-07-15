# Project context — Claude Mission Control (CMC)

The single source of truth for WHAT + WHY. business-analyst seeds it; architect adds design; anyone appends decisions.

> **Note (2026-07-16):** this file was reconstructed after `.claude/*.md` reverted to blank templates on disk mid-session (root cause unconfirmed — see `.claude/logs/` for the original agent handoff notes, which survived). D6–D9 and the tail of D5 below are recovered verbatim from a pre-wipe inspection; everything else is rebuilt from `Project Plan.md` (untouched throughout) and the surviving logs, which independently corroborate the specific numbers/names used here (assumption numbering, module names, etc. are cross-referenced from `design.md` and `task-board.md`).

## Goal
Claude Mission Control (CMC) is a unified control center for developers running many concurrent Claude Code sessions across folders, repositories, and Claude profiles. It eliminates the need to manage dozens of terminal windows — tracking which session is doing what, which need input, and which are near context/usage limits — while preserving Claude Code's native behavior exactly (Project Plan §1–§5). It matters because heavy Claude Code users currently have no centralized visibility, notifications, or organization across sessions (§3), which costs attention and causes missed "needs input" states and context blowouts.

## Users
Heavy Claude Code users, AI-assisted software developers, engineers managing multiple repositories, developers using multiple Claude accounts/profiles, and power users running concurrent AI workflows (§6).

## User stories
Traced 1:1 to Project Plan §10.1–§10.15 and cross-checked against §20 success criteria.

1. As a heavy Claude Code user, I want CMC to automatically detect every running Claude Code session (including ones I launched outside CMC), so I never lose track of one. (§10.1)
   - AC: A session started via `claude` in any terminal appears in CMC within the §15 discovery budget, badged "Just Launched."
   - AC: Closed/crashed sessions are removed/flagged automatically, no manual refresh.
2. As a user, I want to launch a new Claude Code session from within CMC by picking a folder and profile, so I never have to open a separate terminal. (§10.2)
   - AC: Folder → Profile → Launch flow creates a real PTY and the new session's card appears in the current View with no manual refresh.
   - AC: No external terminal window opens unless the user explicitly configures one.
3. As a user, I want every session card to contain a fully interactive terminal, so it behaves identically to my system terminal. (§10.3)
   - AC: Keyboard input, mouse support, ANSI colors, copy/paste, resize, and scrollback all work with no perceptible behavioral difference from a native terminal.
4. As a user, I want each session card to show title, folder, profile, context usage, launch time, duration, status, and branch at a glance, so I can assess a session without opening it. (§10.4)
   - AC: All 8 elements are present on every card with no exceptions (see `design.md` §2.1).
5. As a user, I want to expand any session into a lightweight IDE-like workspace, so I can browse/edit files without leaving CMC. (§10.5)
   - AC: Expand opens file explorer + editor + terminal + git/metadata in place, without losing the session's live PTY.
6. As a user, I want a file explorer showing the session's working directory with git decorations and search, so I can navigate the project without a separate editor. (§10.6)
   - AC: Tree expand/collapse, file icons, git-status decorations, and inline search all function inside the expanded workspace.
7. As a user, I want to edit files in a VS Code-like editor with immediate disk writes, so my edits are never silently lost. (§10.7)
   - AC: Syntax highlighting, tabs, line numbers, find/replace, and multiple open files all work; edits persist to disk immediately (no explicit save step required). Diff view is explicitly out of scope for v1.
8. As a user, I want to drag, resize, and pin session cards and collapse/reorder groups, so I can organize my dashboard the way I work. (§10.8)
   - AC: Layouts persist per View across restarts; drag/resize holds 60 FPS (§15, see `design.md` §7).
9. As a user, I want unlimited custom Views (e.g. "Backend," "Needs Input," "Today"), so I can organize sessions by however I actually think about my work. (§10.9)
   - AC: Views own their own groups, layout, filters, and sorting independently of other Views.
10. As a user, I want sessions grouped by folder by default, with repository/profile/branch/status/custom grouping available, so related sessions are visually clustered. (§10.10)
    - AC: Default View groups by folder; switching grouping re-clusters cards without losing card state.
11. As a user, I want CMC to auto-discover all my Claude profiles and show usage/limits/reset time for each, so I can manage multiple accounts from one place. (§10.11)
    - AC: New profiles appear live with no restart; each profile chip shows name, usage %, limit, reset time, active session count.
12. As a user, I want native desktop notifications when a session needs input, finishes, crashes, or nears its context/usage limit, so I don't have to babysit every card. (§10.12)
    - AC: All 5 triggers (input requested, finished, crashed, context nearly exhausted, profile nearing limit) produce a notification via at least one of: native desktop notification, sound, badge, card highlight; notification visibly resolves once the user views/interacts with the source.
13. As a user, I want a clear visual indicator of context usage per session (current/max/percentage, green→red), so I can act before a session gets truncated. (§10.13)
    - AC: Thresholds and colors are defined once in a shared constants module (see `design.md` §2.4) and never re-derived per component.
14. As a user, I want a global, searchable history of past sessions independent of any View, so I can find what I worked on even after closing a session. (§10.14)
    - AC: History records conversation title, folder, repository, profile, launch/end time, duration, and status; entries are never tied to a specific View and survive View deletion.
15. As a user, I want global search across conversation titles, folders, repositories, profiles, and history, so I can find any session or past work instantly. (§10.15)
    - AC: Search is reachable via `⌘K`/`Ctrl+K` and a visible sidebar entry; results span all 5 categories.

## Business rules
- A Session is unique — multiple UI views (card, expanded workspace) reference the same underlying session/PTY; nothing ever forks session state (§9.2).
- Groups are visual-only organization inside a View; removing a session from a group/View never kills or deletes the underlying session (§9.4).
- History is permanent and independent of Views — deleting a View never deletes History entries for sessions that appeared in it (§9.6).
- Every Claude interaction inside CMC must behave exactly as if run directly in a terminal — CMC augments Claude Code, never replaces or intercepts its behavior (§5).
- Default grouping is by folder unless the user overrides it per-View (§10.10).
- All 5 notification triggers (§10.12) must be covered by at least one channel; a dismissed notification remains visible in the Notifications panel/History (not fully erased).
- All Workspace state (Views, layouts, groups, history, notifications, recent projects, preferences) must survive an application restart (§14).

## Constraints
- **Locked tech stack** (Project Plan §22 D1/D2): Wails v2 (native OS webview, no bundled Chromium) + Go backend. PTY via `aymanbagabas/go-pty`. SQLite via `modernc.org/sqlite` (pure-Go). Git via shell-out to system `git` CLI (`os/exec`), not `go-git`. Filesystem watch via `fsnotify` (not natively recursive — must walk + `Add()` subdirectories). Notifications via `gen2brain/beeep`, wrapped in a goroutine + timeout (known Linux hang bug). Frontend: React + TypeScript + Tailwind CSS, Zustand + TanStack Query, xterm.js, Monaco (Phase 2).
- **Known risks to design around from day one** (Project Plan §22 D3): Windows idle memory measured ~316MB for an *empty* Wails scaffold in independent benchmarks — already brushing the §15 <300MB target before any app code; requires active memory budgeting and explicit sleep/wake testing (multiple open Wails memory-leak reports on that exact scenario, relevant here since CMC is a long-running background app). Linux builds require `-tags webkit2_41` (default `webkit2gtk-4.0` is broken on Ubuntu 24.04+/Fedora 40+/Debian 13). Monaco + virtualized file tree need an early rendering spike, particularly on Linux/WebKitGTK (multiply-documented DOM-heavy performance issues shared across the whole WebKitGTK-based webview family). go-pty on Windows has no SIGWINCH equivalent (resize must be polled) and an open bug where child processes spawned under the PTY don't reliably close on cancel.
- **Performance budget** (§15): startup <2s, memory <300MB, terminal latency near-native, session discovery <2s, 60 FPS drag/resize.
- **Delivery process** (§23): build the full v1 scope, landed in phases — each phase feature-complete and reviewed before the next starts. On finishing a feature: stage changes (`git add`) but never auto-commit — wait for explicit user go-ahead.

## Assumptions / open questions
Numbered for cross-reference — `design.md` and `task-board.md` cite these numbers directly.

1. **External-session detection algorithm** — not specified in the SRS. **Resolved** by product-engineer spike, see Decision D8: `gopsutil` process enumeration, identity = `Cwd()`+`CreateTime()`, profile from `CLAUDE_CONFIG_DIR` env var.
2. **PTY/session-state reconciliation after app crash or force-kill** — not specified. **Resolved** by product-engineer spike, see Decision D7: re-attaching to an orphaned PTY is technically impossible (verified against go-pty's source); policy is mark-crashed-into-history via PID + `process_create_time` liveness check, never auto-kill.
3. **Profile usage-limit behavior mid-session** — the SRS doesn't specify whether CMC should block launches or session continuation when a profile nears/hits its limit. **Assumed:** CMC observes and warns only, never blocks — consistent with "augment, never replace" (§5). Launch flow shows an inline warning but keeps Launch enabled.
4. **Context-usage color thresholds** — the SRS specifies a green→red indicator but not the percentage breakpoints. **Resolved** by ux-designer, see `design.md` §2.4: green 0–59%, yellow 60–79%, orange 80–92%, red 93–100%.
5. **Conversation title source** — the SRS references a "Conversation Title" on every card (§10.4) but doesn't specify where it comes from (first user message? explicit naming? folder name?). **Still open** — flagged to product-engineer. Card renders a fallback (`"Untitled session — <folder basename>"`) if the resolved source is empty, so the card is never blank regardless of how this resolves.
6. **Window model** — whether the Expanded Workspace (§10.5/§13) opens as a new OS window or an in-place view swap. **Assumed/confirmed:** single-window, in-place view swap (not a new OS window), consistent with a lightweight, non-IDE-replacement tool.
7. **Search scope/implementation** — §10.15 specifies search categories but not whether results include full session content or just metadata. **Assumed:** Phase 1 v1 search is metadata-only (titles, folders, repos, profiles, history entries) — full-text session/terminal-content search is not committed to any phase yet and would need its own spec if wanted later.
8. **Diff view** — §10.7 lists "Diff View (Future)" explicitly. **Confirmed out of scope for v1** — see Out of scope below.

## Out of scope
Per Project Plan §19 (Future Roadmap) — none of the following are v1 work: remote machine support, multi-device synchronization, team collaboration, shared workspaces, plugin ecosystem, session snapshots, timeline playback, AI-generated session summaries, cross-session semantic search, Command Palette, GitHub/PR integration, resource monitoring dashboards, mobile companion app, automation rules/workflows. Also explicitly out of scope per §10.7: Diff View.

---

## Architecture  (architect)

- **Stack:** Wails v2 (locked, Project Plan §22 D1) — Go backend, native OS webview (WebView2/WKWebView/WebKitGTK), no bundled Chromium. Frontend: React + TypeScript + Tailwind CSS. See `coding-standards.md` for the full toolchain.
- **Modules → responsibility** (Go, `internal/` packages — one package = one responsibility, per coding-standards Non-negotiables):
  - `internal/config` — single source for paths, DB path, event-name constants, status enum, context thresholds (no scattered literals).
  - `internal/store` — SQLite (modernc.org/sqlite) schema, migrations, DAOs for Session/Profile/app_state.
  - `internal/pty` — go-pty wrapper: create/write/resize/teardown a PTY running the real `claude` CLI; exec boundary behind an interface for testability.
  - `internal/session` — Session registry (single source of truth, §9.2) + lifecycle state machine (just-launched/running/needs-input/finished/crashed) + bound `SessionService` methods + `session:*` events.
  - `internal/discovery` — external-session detection via `gopsutil` (D8).
  - `internal/reconcile` — startup crash/orphan reconciliation (D7).
  - `internal/git` — shell-out to system `git` for branch/repo-root.
  - `internal/profile` — Claude profile discovery (`~/.claude*`).
  - `internal/update` — GitHub Releases version check (§10.16).
  - Frontend: `lib/ipc` (typed seam over generated `wailsjs` bindings + event registry), `features/session-card`, `features/launch`, `features/dashboard` (Phase 1); `features/workspace`, layout engine (Phase 2+).
- **Data model** (SQLite, all §9 entities):
  - `Session` — id, title, folder_path, repo, profile, launch_time, active_duration (derived), pid, `process_create_time`, cwd, status, context_current/context_max, branch (derived via git shell-out), notification_state, `last_heartbeat` (written periodically while running, per D7).
  - `Profile` — name, config_path, auth_status, usage_limits, reset_time.
  - `View` — id, name, layout, groups, filters, sorting.
  - `Group` — id, view_id, name (default: folder-derived), order.
  - `History` — permanent archive, independent of View (§9.6): title, folder, repo, profile, launch/end time, duration, status.
  - `app_state` — window state, recent projects, user preferences, workspace state (§14 persistence).
- **APIs (IPC surface):** Wails bound methods for commands/queries (`SessionService.List/Launch/Write/Resize/Close`, `ProfileService.List`, `GitService.Status`, `SystemService.PickFolder`), Wails events for push (`session:changed`, `session:ended`, `session:discovered`, `pty:data:<id>`, `update:available`) — see Decision D5.

## Decisions  (append-only; only if it constrains future work)

*(D1–D4 live in `Project Plan.md` §22 — runtime/stack choice, backend library choices, known risks, distribution strategy. Numbering continues here for project-specific decisions made during architecture/design.)*

### D5 — IPC pattern: Wails bound methods (commands/queries) + events (push), not REST  (2026-07-16, architect)
Why: Wails generates typed TypeScript bindings directly from Go method signatures — using that natively (request/response for commands/queries, events for anything async/pushed from the backend) gets full type safety across the IPC boundary for free. All PTY terminal output = `pty:data` event stream; all data queries = bound methods invalidated by events. Alt: a single WebSocket/JSON-RPC channel for everything (as §7's diagram loosely suggests) — rejected: throws away Wails' generated TS types and reinvents routing Wails already provides. Impact: no REST layer; frontend talks only to generated `wailsjs` bindings + `runtime.EventsOn`; every async backend signal is an event with a name constant. Files: `internal/app`, `lib/ipc`.

### D6 — Zustand for UI state, TanStack Query for backend-derived data  (2026-07-16, architect)
Why: SRS §17 names both. Clean split: Zustand owns ephemeral/client state (active View, selection, drag state, collapse); TanStack Query owns anything the Go backend is the source of truth for (sessions, profiles, history, search), with backend events driving `invalidateQueries`. Alt: one store for everything — rejected: conflates server-truth (needs cache/invalidation/staleness) with UI-truth, and duplicates Session state the backend already owns (violates §9.2 single-entity rule). Impact: backend is the single source of truth for Session (§9.2); frontend never forks session state, only caches it. Files: `stores/`, `queries/`, `lib/ipc`.

### D7 — Crash reconciliation policy: mark-crashed-into-history, never kill, re-attach impossible  (2026-07-16, architect — confirmed by product-engineer Q2 spike)
Why: Wails shutdown hooks don't fire on crash/force-kill (deepwiki-confirmed), and re-attaching to an orphaned PTY is technically IMPOSSIBLE — product-engineer verified by reading go-pty's `pty_unix.go`: the master fd dies with the owning process and there is no reopen API. Killing a user's running Claude mid-task is destructive and violates §5 "augment, never replace." Policy: on startup, `reconcile` reads persisted `status='running'` sessions and checks PID liveness AND a `process_create_time` match (guards against PID reuse). Alive + matching create-time → treat as recovered/orphaned, badge like an externally-detected session (D8), restore NO terminal I/O (impossible), offer a manual "mark as ended"; do NOT auto-kill. Dead or PID reused → mark crashed in History with `last_heartbeat` as the approximate end time. Alt: auto-kill orphans (rejected — destroys user work); re-attach to orphan PTY (rejected — technically impossible per go-pty source). Impact: persisted Session reconciliation fields are `pid, process_create_time, cwd, profile, launch_time, last_heartbeat, status`; a periodic `last_heartbeat` write is required while a session runs. Files: `internal/reconcile`, `internal/store`, `internal/session`.

### D8 — External-session detection via gopsutil process enumeration  (2026-07-16, architect — confirmed by product-engineer Q1 spike)
Why: §10.1 requires detecting externally-launched `claude` sessions with no specified algorithm; product-engineer validated against the real CLI on this machine. Algorithm: enumerate processes with `shirou/gopsutil/v3/process` (not raw `ps` parsing); a process is a Claude session when `Exe()`/`Name()` basename == `claude` (`claude.exe` on Windows), owned by the current OS user, and its PID is NOT already in CMC's own launch registry (dedupe). Session identity key = `Cwd()` (works via gopsutil, no sudo) + `CreateTime()`. Profile: there is NO `--profile` CLI flag (confirmed via `claude --help`) — profile derives from the `CLAUDE_CONFIG_DIR` env var (default `~/.claude`); read it via gopsutil `Environ()` on Linux/Windows, but gopsutil `Environ()` is UNIMPLEMENTED on macOS so fall back to a `ps eww -p <pid>` shell-out there. Alt: raw `ps` parsing (rejected — brittle across 3 OSes); argv `--profile` inspection (rejected — no such flag exists). Impact: locks `discovery` on the `shirou/gopsutil/v3` dependency and the macOS `ps eww` fallback; residual risks to handle — `CLAUDE_CONFIG_DIR`-as-profile is medium-confidence (do a 15-min verify at task start), and Windows `PROCESS_VM_READ` can be blocked by AV/EDR so degrade gracefully rather than crash the scan. Files: `internal/discovery`.

### D9 — Distribution + update-check are v1 scope: single install script, re-run to update  (2026-07-16, architect, per SRS §8/§10.16/§22 D4)
Why: user decision recorded in SRS D4 — v1 ships one self-detecting install script per OS family (`install.sh` macOS/Linux, `install.ps1` Windows) on GitHub Releases, and update delivery is re-running that same script; in-app update-CHECK (startup, throttled, notify when outdated) is in v1 scope. Alt: Homebrew Cask/winget/Scoop as primary channel (rejected — submission lead time); silent self-replacing binary via Sparkle/Squirrel (rejected — engineering cost, deferred). Impact: distribution/update are real v1 tasks (own phase in the board), NOT stubbed backlog — devops owns scripts + release-artifact CI (`.dmg`/`.pkg`, NSIS `.exe`, AppImage); a dev owns the `update` module + notification. Files: `internal/update`, `build/`, `.github/` release pipeline, `install.sh`, `install.ps1`.
