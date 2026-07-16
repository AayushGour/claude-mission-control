# CMC Architecture

The technical record for Claude Mission Control (CMC) — the system's *shape*, for a
new contributor (or future-you) who needs to understand how the pieces fit without
reading 28+ decision-log entries one at a time.

**Scope of this document.** This is the structural overview: the stack, the module
map, the IPC contract, the data model, the frontend split, and the handful of
non-obvious decisions that constrain everything else. It is deliberately *not* a
getting-started guide — for "what is CMC / how do I install / how do I run and test
it," see [`README.md`](../README.md). It is also not the exhaustive rationale: every
section here points into the append-only decision log in
[`.claude/project-context.md`](../.claude/project-context.md) (referenced as **D1–D28**
below) and the SRS in [`Project Plan.md`](../Project%20Plan.md) (referenced as **§n**)
for the full "why + rejected alternative + impact." When this document and a decision
entry disagree, the decision entry wins and this document is stale — fix it.

**As-built status (2026-07-16).** Phase 1 (core walking skeleton) and Phase 1.5
(distribution + update check) are built, reviewed, and tested. Phase 2's *backend* is
fully landed (`internal/store` Views/Groups, `internal/git` `FileStatus`,
`internal/fsys`, `internal/view`, and the `lib/ipc` seam for both). Phase 2's
*frontend* is only partially landed — the shared `ConfirmDialog` exists, but the
layout engine, Views/Groups UI, and expanded workspace (`features/layout-engine`,
`features/views`, `features/workspace`) are not built yet (task-board T30–T34). Where
that as-built boundary matters below, it is called out explicitly — this document
describes the code that exists, not the plan.

---

## 1. System overview

CMC is a single installable desktop application with **no external services** and **no
cloud dependency** (§7, §18) — everything runs locally against a local SQLite database.

The stack is **Wails v2** (locked, **D1** / Project Plan §22): a Go backend bound to a
React + TypeScript + Tailwind frontend that renders in the operating system's *native*
webview — WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux — with **no
bundled Chromium**. That single choice is the root of most of the architecture:

- One Go+JS toolchain produces one native binary per OS, small and memory-conscious
  relative to an Electron equivalent — which matters because CMC is a long-running
  background app fighting a tight budget (startup <2s, memory <300MB, near-native
  terminal latency, <2s session discovery, 60 FPS drag/resize — §15).
- Because there is no Chromium, there are native-webview quirks to design around from
  day one (WebKitGTK worker/CSP behavior, per-OS packaging, the Linux
  `-tags webkit2_41` build requirement). Those risks are enumerated in **D3** and
  resolved per-surface in **D22–D24**.

The full runtime/library selection with rejected alternatives lives in Project Plan
§22 (D1–D4) and is not re-litigated here. The one-line version: **Go backend + native
webview frontend, talking over Wails' generated bindings, persisting to local SQLite.**

```
┌──────────────────────────────────────────────────────────────┐
│  Native OS webview  (WebView2 / WKWebView / WebKitGTK)        │
│  React 18 + TypeScript + Tailwind                            │
│  Zustand (UI state)   TanStack Query (backend-derived data)   │
│  xterm.js terminals   Monaco (Phase 2, lazy)                  │
│         │                                                    │
│         │  frontend/src/lib/ipc  (typed seam over wailsjs)   │
└─────────┼────────────────────────────────────────────────────┘
          │  Wails IPC:  bound methods (req/resp) + events (push)
┌─────────┼────────────────────────────────────────────────────┐
│  internal/app.App  — the SINGLE bound facade (D5/D15)        │
│         │                                                    │
│  session · discovery · reconcile · pty · git · profile ·     │
│  update · fsys · view · store · config                       │
└──────────────────────────────┬───────────────────────────────┘
                               │
                     modernc.org/sqlite  (local file DB)
```

`main.go` at the repo root is a minimal bootstrap shim only (embed the frontend dist,
call `wails.Run`) — it holds no business logic. `main.go` cannot move into
`cmd/cmc/` as the coding-standards layout literally reads, because Wails' CLI requires
it next to `wails.json` and Go's `//go:embed` can't reach `frontend/dist` with `..`;
the App struct lives in `internal/app` to preserve the standard's intent (**D10**).

---

## 2. Module map (`internal/`)

One Go package = one responsibility (coding-standards Non-negotiables). All packages
listed below are landed as of this writing. Business logic lives in these packages;
`internal/app` is glue only.

- **`config`** — the single source of truth for everything that would otherwise be a
  magic literal: filesystem/DB paths (`os.UserConfigDir()/cmc/cmc.db`), event-name
  constants (`session:changed`, `session:ended`, `session:discovered`,
  `update:available`, `view:changed`, `group:changed`, and the per-session
  `pty:data:<id>` / `fsys:changed:<id>` derivers), the session status enum, the
  context-usage thresholds, the grouping/sort-mode enums, the `AppStateKey*` keys, the
  GitHub repo identity + running `AppVersion`, and the fsys watch-cap/debounce
  windows. Every event string the frontend subscribes to has its byte-identical twin
  here (verified by grep against `lib/ipc`) — nothing hardcodes an event name at a
  call site (**D12**, **D19**, **D26**, **D28**).

- **`store`** — the SQLite layer (`modernc.org/sqlite`, pure-Go, no cgo). Owns the
  hand-rolled migration mechanism (embedded `migrations/*.sql`, applied in
  filename-sorted order inside a transaction that also records `schema_migrations`, so
  a half-applied migration is never marked done; `store.Open` is idempotent), and the
  DAOs: `SessionDAO`, `ProfileDAO`, `AppStateDAO`, `ViewDAO`, `GroupDAO`. All SQL is
  parameterized here and nowhere else (**D12**, **D26**). Two migrations exist:
  `0001_init.sql` (sessions/profiles/app_state) and `0002_views_groups.sql`
  (views/groups/group_members + the seeded default View).

- **`pty`** — the `aymanbagabas/go-pty` wrapper: create a PTY running the real
  `claude` CLI, `Write`/`Resize`/`Close`, and expose stdout as an `Output() <-chan
  []byte` (channel, not callback — composes with a `for range` consumer without
  registration locking). The real process spawn sits behind two small unexported
  interfaces (`ptyStarter`/`ptyHandle`) so unit tests inject a fake and never need a
  real `claude` binary. Knows nothing about session IDs or Wails — it is deliberately
  the one package with zero framework awareness, which keeps it trivially testable
  (**D13**). `Resize` is a plain method, never signal-wired, because Windows has no
  SIGWINCH (**D3**).

- **`session`** — the heart. Owns the in-memory **Session registry that is the single
  source of truth** for live session state (§9.2 — the frontend caches this, never
  forks it), the lifecycle state machine (`just-launched` → `running` ↔ `needs-input`
  → `finished`/`crashed`), the `SessionService` with the core bound operations
  (`List/Launch/Write/Resize/Close`), a periodic `last_heartbeat` writer while a
  session runs (feeds D7 reconciliation), and emission of `session:changed` /
  `session:ended`. `needs-input` is a v1 heuristic (20s of PTY-output silence while
  alive), acknowledged imperfect (**D14**). The event emitter is behind an interface
  for a load-bearing reason: Wails' `runtime.EventsEmit` calls `log.Fatal` on a
  non-Wails context, which would kill the whole test binary otherwise (**D14**,
  **D18**).

- **`discovery`** — external-session detection (§10.1). Enumerates processes via
  `shirou/gopsutil/v3/process`, treats a process as a Claude session when its basename
  is `claude`/`claude.exe`, owned by the current user, and not already in CMC's own
  launch registry (dedupe against `session`). Identity = `Cwd()` + `CreateTime()`;
  profile is derived from `CLAUDE_CONFIG_DIR` (there is no `--profile` CLI flag), read
  via gopsutil `Environ()` with a `ps eww` shell-out fallback on macOS where
  `Environ()` is unimplemented. Emits `session:discovered` + a "Just Launched" badge;
  degrades gracefully (log + skip) when a process read is blocked (**D8**).

- **`reconcile`** — startup crash/orphan reconciliation (**D7**). Re-attaching to an
  orphaned PTY is *technically impossible* (verified against go-pty's source — the
  master fd dies with the owning process), so on startup this reads persisted
  `status='running'` rows and liveness-checks each by **PID + `process_create_time`**
  (the create-time guards against PID reuse). Alive + matching → badge as orphaned,
  offer a manual "mark ended," **never auto-kill** a user's running Claude (§5).
  Dead / PID-reused → mark crashed in history using `last_heartbeat` as the approximate
  end time.

- **`git`** — shell-out to the system `git` CLI via `os/exec` with argument slices
  (never `sh -c`). `Status(folder)` returns branch + repo root for the card's branch
  field; `FileStatus(folder)` (Phase 2) parses `git status --porcelain -z` into
  per-file M/A-U/D/R decorations. Everything is best-effort: not-a-repo returns empty,
  never an error (**D25**, **D28** for the merge semantics).

- **`profile`** — Claude profile discovery. Phase 1 is the single-profile subset:
  discover the `~/.claude` config dir and expose one `ProfileDTO` via `ProfileService`.
  Multi-profile + usage/limits/reset + live fsnotify detection is Phase 3 (task-board).

- **`update`** — the throttled GitHub-Releases version check (§10.16, **D9**). Runs
  once in the background on startup, compares the running `config.AppVersion` against
  the latest release tag with a hand-rolled `MAJOR.MINOR.PATCH` comparator (no semver
  dep), and emits `update:available`. It records its last-checked timestamp after
  *every* attempt (success or failure) so a persistent network failure degrades to
  once-a-day, not every-startup. It has **zero bound methods** — check-and-emit only,
  no in-app update action (**D19**).

- **`fsys`** (Phase 2) — the expanded-workspace file layer (**D23**, **D28**). One
  shared `fsnotify.Watcher` for the whole app; **lazy-watch** (only `Add()` a directory
  when the user expands it, never an eager full-tree walk); an app-wide watch cap
  (`config.MaxWatchedDirs`, ~2000) with a "live-updates paused beyond N" degrade rather
  than a crash; LRU eviction keyed to explicit `Watch` calls (not to fsnotify traffic);
  debounced/coalesced change events; and per-path echo-suppression so the editor's own
  immediate write doesn't storm back as a spurious change. Directory listing merges
  `git.FileStatus` decorations. The `FileTreeService` bound methods
  (`List/Search/ReadFile/WriteFile/Watch/Unwatch`) take **no `sessionID` parameter** —
  ownership + event audience are derived by matching a path against the live session
  registry's folder set, which simultaneously closes the IPC trust boundary (a
  `../../etc/passwd` escape resolves to a path no live session owns → rejected) and
  scopes the `fsys:changed:<id>` events (**D28**).

- **`view`** (Phase 2) — `ViewService`: View/Group CRUD + layout/grouping/sort/filter
  persistence orchestration over the `store` DAOs. Persistence *only* — the actual
  grouping/sorting/filtering *computation* stays client-side (**D25**), so there is
  exactly one source of session truth. Emits `view:changed` / `group:changed` as bare
  invalidation signals (consumers re-fetch via `List`). Delete-View touches only that
  View's own rows (cascading to its groups/members) and never a Session or History row
  (§9.4/§9.6) — proven at both the DAO and service layers (**D26**, **D27**).

- **`app`** — the Wails App struct and the **single bound facade**. Opens/migrates the
  DB, constructs and wires every service, kicks off the background goroutines
  (reconcile, discovery, update) on `Startup`, and closes the DB + shared fsnotify
  watcher on `Shutdown` (never killing a live PTY — **D7**). Every method the frontend
  can call is a thin delegation defined here; see §3 for why this indirection is
  mandatory rather than stylistic.

---

## 3. IPC pattern — the binding convention (read this before adding a bound method)

CMC does **not** use REST. Wails v2 generates typed TypeScript bindings directly from
Go method signatures, so the contract is:

- **Commands and queries → bound methods** (request/response, fully typed both sides).
- **Anything pushed from the backend → events** (`runtime.EventsEmit` → the frontend's
  `eventRegistry`). All PTY terminal output is the `pty:data:<id>` event stream; all
  data queries are bound methods that the frontend *invalidates* on the matching event.
- Bound methods return `(T, error)`; Wails serializes a returned error to a rejected JS
  promise, so the frontend just `try/catch`es — no error-envelope convention needed.

Rejected: a single WebSocket/JSON-RPC channel for everything — it throws away Wails'
generated types and reinvents routing Wails already provides (**D5**).

### The two rules that a new contributor will otherwise get wrong

**(1) There is exactly one bound struct: `internal/app.App`.** Wails generates
bindings for every exported method on whatever is in `wails.Run`'s `Bind` list, and
that list contains only `App`. Services are **not** bound directly. Instead, each
frontend-callable operation is a thin delegating method on `App` that forwards to the
owning service (`App.Launch` → `a.Session.Launch`, `App.GitStatus` → `a.Git.Status`,
`App.ListViews` → `a.View.List`, `App.ListFiles` → `a.Files.List`, …). Because `App`'s
bound namespace is *flat*, method names are disambiguated there — `SessionService.List`
and `ViewService.List` both exist, so the View one binds as `ListViews`, the file one
as `ListFiles`, etc. This is an established pattern, not a per-service invention
(**D15**, **D27**, **D28**).

**(2) No Wails-bound method may take a `context.Context` parameter.** This is the rule
that has already bitten the project once, so it is worth understanding *why*, not just
obeying it. Wails **v2** does **not** special-case a leading `context.Context` argument
the way v3 does — it exposes it as a real, caller-supplied argument in the generated
TypeScript (`Launch(arg1: context.Context, arg2: string, …)`), which a JS frontend has
no way to construct. During T6 the bindings were hand-authored under the wrong
assumption that v2 injects the context; when the real `wails generate module` was run,
the frontend build failed immediately on argument-count mismatches. The fix — now the
standing convention — is:

- A service that needs the app-lifetime context stores it as a field
  (`s.ctx`, defaulting to `context.Background()`) and receives the real one via an
  exported `SetContext(ctx)` called from `App.Startup`. `SetContext` never appears in
  the bindings *because the service itself is never bound* (see rule 1).
- Background-only services that emit but never answer a query (`reconcile`,
  `discovery`, `update`) expose no bound methods at all — `App.Startup` just calls
  their `RunInBackground(ctx)` (**D15**, **D19**).

The upshot: **any** future bound-method service must follow both rules — route through
an `App` delegating method, and keep `context.Context` off every method the frontend
can reach. This is verified in review by grepping the regenerated `App.d.ts` for
`context.Context` (there should be none) and grepping that Go `config` event names are
string-for-string identical to `lib/ipc`.

---

## 4. Data model (SQLite, at a glance)

All entities live in the local `cmc.db` (`os.UserConfigDir()/cmc/`). Timestamps are
`INTEGER` unix-**milliseconds** throughout, matching gopsutil's `CreateTime()` so D7's
liveness comparison is a direct integer compare with no unit conversion (**D12**). For
the column-by-column DDL, read the migration files — this is the relationship map, not
the schema dump.

```
sessions ────────────────┐        views ────────────┐
  id (uuid, PK)          │          id (PK)         │
  title, folder_path,    │          name, position  │
  repo, profile          │          grouping_mode    │
  launch_time            │          sort_mode        │
  pid ┐                  │          filters_json     │  ← opaque blob
  process_create_time ┘  │          layout_json      │  ← react-grid-layout blob,
  cwd, status            │                           │    ONE commit-on-drag-end write
  context_current/max    │            │ 1:N (ON DELETE CASCADE)
  branch                 │            ▼
  notification_state     │        groups
  last_heartbeat (null)  │          id (PK)
                         │          view_id (FK → views)
profiles                 │          name, position, collapsed
  config_path (PK)       │            │ 1:N (ON DELETE CASCADE)
  name, auth_status      │            ▼
  usage_limits           │        group_members
  reset_time (null)      │          group_id (FK → groups)
                         │          session_key ─────┐
app_state                │          PK (group_id, session_key)
  key (PK)               │                           │
  value (opaque JSON)    │   session_key = folder_path (NOT sessions.id)
```

Key relationships and the non-obvious choices baked in:

- **`sessions`** carries the D7 reconciliation identity pair (`pid` +
  `process_create_time`, both `0` = "not yet known") plus the heartbeat. `status` is a
  Go-side-validated enum, no SQL `CHECK`.
- **`profiles`** are keyed by `config_path` (the `CLAUDE_CONFIG_DIR`) — the natural
  key from D8, no surrogate id.
- **`views` → `groups` → `group_members`** is the Phase 2 organization tree, with
  `ON DELETE CASCADE` at each edge (enabled by `PRAGMA foreign_keys = ON`) — so
  deleting a View removes exactly its own groups/memberships and nothing else. The
  default `'All Sessions'` View is *seeded inside the migration itself*, reusing the
  migration mechanism's run-exactly-once guarantee (**D26**).
- **`group_members.session_key` is the session's `folder_path`, deliberately NOT
  `sessions.id`** — this is the single most important schema decision to know
  (see §6 and **D26**). Groups hold *custom* grouping only; derived groupings
  (folder/repository/profile/branch/status) are computed client-side and never get a
  row.
- **`app_state`** is an intentionally schemaless key-value blob store, so later phases
  (full workspace persistence, §14) add keys without a breaking migration. `store`
  never interprets a value; the owning caller does, through `config.AppStateKey*`.

**History** (§9.5/§9.6) is specified as a permanent, View-independent archive but is a
Phase 4 backlog item — it is not yet a table. Where Phase 1 code says "mark crashed
into history," it currently means the crashed status persists on the session row; the
dedicated archive lands in Phase 4.

---

## 5. Frontend architecture

React 18 + TypeScript (strict) + Tailwind, in feature folders under `frontend/src`.

### The state split (D6) — the rule that keeps one source of truth

Two state systems, with a hard line between them:

- **Zustand → ephemeral/client UI state only** — active View, selection, drag state,
  group collapse. State the backend has no opinion about. (As of this writing the
  `stores/` folder is still a placeholder — no Zustand store has needed to land yet;
  the first ones arrive with the Phase 2 layout engine and Views UI, T30/T31.)
- **TanStack Query → anything the Go backend is the source of truth for** — sessions,
  profiles, and (Phase 2) Views/files. The backend registry is authoritative (§9.2);
  these hooks only *cache* it, and **backend events drive `invalidateQueries`**, never
  a manually-mutated second copy. This split exists specifically so the frontend never
  forks Session state the backend already owns.

The load-bearing detail: **event subscription lives in the query hook, not the
component**. `useSessionsQuery` itself subscribes to `session:changed` /
`session:ended` / `session:discovered` via `eventRegistry` and invalidates — so every
consumer gets live updates for free and no screen re-wires subscriptions (**D17**). The
one shared `QueryClient` is a singleton in `lib/ipc`-adjacent `queryClient.ts`.

### The IPC seam (`frontend/src/lib/ipc`)

Every backend call goes through this typed seam over the generated `wailsjs` bindings —
components never import `wailsjs` directly. It also owns the `eventRegistry` (typed
`subscribe*` wrappers over `runtime.EventsOn`) and the event-name constants that must
match Go `config` exactly. Unit tests mock at this seam — never a real bound method
(coding-standards). Seams for `session`, `profile`, `git`, `update`, `fsys`, and
`view` are all landed.

### Feature folders

Landed: `features/session-card` (the 8-element card + embedded xterm.js terminal, with
bounded scrollback + off-screen flush throttle for memory — **D16**), `features/launch`
(the two-step Folder→Profile modal), `features/dashboard` (profiles bar, sidebar,
folder-grouped grid, status bar, update indicator — **D17**), and the shared
`components/ConfirmDialog` (**D25** point 4). Presentational-only code lives in
`components/` and makes no IPC calls.

Planned but **not yet built** (Phase 2 frontend, T30–T34): `features/layout-engine`
(`react-grid-layout`, transform-based, commit-on-drag-end — **D24**), `features/views`
(Views sidebar + Groups UI, extending the client-side `groupSessions.ts`), and
`features/workspace` (the in-place view-swap expanded workspace: virtualized file
explorer via `@tanstack/react-virtual` + lazy Monaco editor + a terminal pane that
**reuses the same live PTY** as the card, never a second terminal — §9.2, **D22**,
**D23**).

---

## 6. Key non-obvious decisions worth knowing up front

The eight below are the most load-bearing. Each has full rationale + rejected
alternative + impact in `.claude/project-context.md`; read the pointer when a change
touches that area.

- **D7 — Crash reconciliation: mark-crashed, never kill, re-attach is impossible.**
  Re-attaching to an orphaned PTY was *verified impossible* against go-pty's source, so
  on startup CMC liveness-checks persisted `running` sessions by PID +
  `process_create_time` (create-time guards PID reuse): alive → badge as orphaned +
  offer manual "mark ended," **never auto-kill** (§5); dead → mark crashed using
  `last_heartbeat` as the end time. This is why sessions carry a heartbeat and that
  identity pair at all.

- **D8 — External sessions via gopsutil, identity = `Cwd()` + `CreateTime()`.**
  There is no `--profile` CLI flag, so profile derives from `CLAUDE_CONFIG_DIR`
  (gopsutil `Environ()`, with a macOS `ps eww` fallback because `Environ()` is
  unimplemented there). The scan degrades gracefully rather than aborting when a
  process read is blocked. Locks `discovery` onto gopsutil.

- **D15 — Wails v2 bindings: no `context.Context`, single `App` facade.** The single
  most important thing to internalize before touching IPC — see §3. v2 does not inject
  a context the way v3 does; it exposes it as an unconstructable JS argument. Services
  are never bound directly; they route through `App` delegating methods and receive
  their context via `SetContext`. This is now the whole-project binding convention.

- **D24 — Layout engine: `react-grid-layout` out-of-the-box, no hand-rolled second
  drag path.** The library already does exactly what design §6 requires:
  `useCSSTransforms` (GPU-compositable transforms for 60 FPS) with the layout persisted
  **once on `onDragStop`/`onResizeStop`**, not per frame. The rule: do **not** add a
  manual `requestAnimationFrame` throttle on top — that fights the library and creates
  the forbidden "second drag path." Commit-on-drag-end → one `UpdateViewLayout` blob
  write. (Owning frontend task T30 is not built yet.)

- **D26 — Group membership keyed by `folder_path`, not `sessions.id`.** A session's id
  is a fresh UUID on every launch, so keying custom-group membership to it would
  silently orphan a group the moment a session is closed and relaunched in the same
  folder. `session_key = folder_path` makes membership durable across relaunches — the
  same natural identity the default folder-grouping already uses. Accepted tradeoff:
  two concurrent sessions in the identical folder aren't distinguishable (a limitation
  folder-grouping already had). This is why the schema has a `session_key` column, not
  a foreign key to `sessions`.

- **D22 — Monaco is viable in the native webview; lazy-load on expand, shared instance
  + model-per-tab.** The Phase 2 editor spike came back GO. Monaco loads via dynamic
  `import()` gated behind the workspace-expand action — it must stay **out of the
  initial chunk** (it's ~972KB gzip) to protect the <2s startup / <300MB budget. Vite
  auto-emits Monaco's worker chunks with zero manual config, and Wails serves over the
  `wails://` scheme (not `file://`), sidestepping Monaco's one hard worker blocker.
  Fallback CodeMirror 6 only if a real-hardware WebKitGTK check fails (T36).

- **D23 — File tree: virtualized frontend + single-shared-watcher lazy backend.**
  `@tanstack/react-virtual` on the frontend (flatten the expanded tree to a
  visible-rows array); on the Go side, **one** shared `fsnotify.Watcher`, watch a
  directory only on user-expand, cap total watches app-wide with a graceful "paused"
  degrade, and debounce/coalesce events to survive `git checkout` / `npm install`
  storms. `fsnotify` is not recursive, and macOS kqueue costs an fd per watched file —
  both are budgeted for, not discovered later.

- **D5/D6 — the two contracts everything else assumes.** D5: IPC is bound methods +
  events, never REST — the backend is reached only through generated bindings and named
  event constants. D6: Zustand for UI truth, TanStack Query for backend truth, events
  drive invalidation — so the backend registry stays the single source of Session truth
  (§9.2) and the frontend never forks it. If you internalize nothing else, internalize
  these two plus D15.

---

*Maintenance: this is the architect-owned technical record. When a decision changes the
system's shape — a new package, a schema change, a new bound-method convention, a
frontend-state rule — update the relevant section here in lockstep with the decision
entry in `.claude/project-context.md`. A decision that constrains future work is not
made until it is written down.*
