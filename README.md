# Claude Mission Control (CMC)

A cross-platform desktop application that provides a unified control center for managing
[Claude Code](https://docs.claude.com/en/docs/claude-code) sessions running across multiple folders,
repositories, and Claude profiles.

CMC does not replace Claude Code — it augments it. Claude Code stays the execution engine; Mission
Control becomes the operating layer around it, letting you launch, discover, organize, monitor, and
interact with many concurrent Claude Code sessions from one window instead of a wall of terminal tabs.
Every terminal interaction inside CMC is backed by a real PTY, so a session behaves exactly as it
would in your system terminal.

> **Vision:** Claude Mission Control is to Claude Code what VS Code is to terminal-based development.

See [`Project Plan.md`](./Project%20Plan.md) for the full product vision and requirements (SRS/SOW).

---

## Current status

CMC is delivered as the full v1 scope landed in phases (SRS §23). **Phase 1 — the core walking
skeleton — is built:** a vertical slice that proves the whole stack end to end.

**Built and working today (Phase 1):**

- **Session launching** — a two-step (folder + profile) new-session flow that spawns a real
  `claude` PTY.
- **Session discovery** — externally launched `claude` sessions are auto-detected and appear with a
  "Just Launched" badge.
- **Embedded terminal** — every session card hosts a live, interactive xterm.js terminal wired
  straight to its PTY (keyboard input, ANSI colors, scrollback).
- **Crash reconciliation** — on startup, persisted sessions are liveness-checked; dead ones are
  moved to history as crashed, orphaned-but-alive ones are badged (never auto-killed).
- **Single default profile** — the one `~/.claude` config is discovered and shown.
- **Working dashboard** — profiles bar, sidebar shell, folder-grouped session grid, and status bar,
  with live updates driven by backend events.
- **SQLite persistence** — sessions and app state survive restarts.

**Not yet built (Phase 2 and later — see [`.claude/task-board.md`](./.claude/task-board.md)):**

- Multi-profile discovery, usage/limits/reset tracking (Phase 3)
- User-defined Views, Groups, and the drag/resize/pin/collapse layout engine (Phase 2)
- The expanded IDE-style workspace (file explorer + Monaco editor) (Phase 2)
- Notifications (desktop/sound/badge/highlight) (Phase 3)
- Global history archive and search (Phase 4)

The cross-platform release pipeline and self-installing/updating scripts (Phase 1.5 — T18/T19) and the
in-app update check (T20) are built (see "Installing CMC" below) but **no version has been tagged and
released yet**, so there is nothing on GitHub Releases for them to install from today. The "Getting
started" steps further down are for developers working on CMC itself.

---

## Installing CMC

> Once a version is tagged and published (`.github/workflows/release.yml`, T18), CMC installs with a
> single OS-appropriate command that downloads the right packaged artifact from
> [GitHub Releases](https://github.com/AayushGour/claude-mission-control/releases) and installs it.
> Re-running the same command later updates CMC to whatever is newest (see §10.16/D9) — there's no
> separate uninstall/reinstall step.

**macOS / Linux:**

```sh
curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.sh | sh
```

Detects your OS/architecture, downloads the matching artifact (`cmc.dmg` on macOS — a universal binary
covering Intel and Apple Silicon; `cmc-linux-amd64.AppImage` on Linux), and installs it (macOS: mounted
into `/Applications`; Linux: placed at `~/.local/bin/cmc`).

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex
```

Downloads and silently runs the NSIS installer (`cmc-amd64-installer.exe`).

Both scripts are hosted at the repo root (stable `raw.githubusercontent.com` URLs, per D4) — see their
own header comments for exactly what each step does. There's no Homebrew Cask / winget / Scoop
submission in v1 (§8/§22 D4); this is the one supported install path.

---

## Uninstalling CMC

Mirror-image counterpart of the install scripts above (T38), same hosting convention:

**macOS / Linux:**

```sh
curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.sh | sh
```

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.ps1 | iex
```

Removes the app itself (macOS: `/Applications/cmc.app`; Linux: `~/.local/bin/cmc`; Windows: runs the
NSIS-generated uninstaller silently). CMC's data directory (session history, SQLite database) is **never
deleted by default** — pass `--purge` (`uninstall.sh`) / `-Purge` (`uninstall.ps1`), or answer the
interactive y/n prompt each script shows when it can reach a terminal, to also remove it. See each
script's own header comment for the exact per-OS data-directory paths and how piped runs handle flags.

---

## Architecture at a glance

CMC is a single installable desktop app with no external services (SRS §7). It is built on
**Wails v2** — a Go backend bound to a React/TypeScript frontend rendered in the OS-native webview
(WebView2 / WKWebView / WebKitGTK), with no bundled Chromium.

| Layer            | Technology                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| Desktop runtime  | Wails v2 (native webview, single Go+JS toolchain)                                               |
| Backend          | Go — PTY management (`go-pty`), process discovery (`gopsutil`), SQLite (`modernc.org/sqlite`), git (system CLI) |
| Frontend         | React 18 + TypeScript + Tailwind CSS, TanStack Query for backend-derived data, xterm.js terminals |
| Frontend↔backend | Wails bound methods (request/response) + Wails events (push) — **not** REST                     |
| Storage          | Local SQLite (offline-first, no cloud dependency)                                               |

The runtime and library choices are recorded with their rejected alternatives in the Architecture
Decision Log (`Project Plan.md` §22) and `.claude/project-context.md`.

---

## Getting started (developing CMC)

### Prerequisites

- **Go** 1.25+ (the toolchain version pinned in [`go.mod`](./go.mod)).
- **Node.js** 20 LTS or newer (22.12+ recommended — the pinned pnpm/corepack toolchain wants a recent
  Node; see `.claude/logs/devops.md`).
- **pnpm** — you do not install it globally. The exact version is pinned in
  [`frontend/package.json`](./frontend/package.json) (`packageManager` field) and invoked through
  **Corepack**, which ships with Node. Enable it once with `corepack enable`.
- **Wails v2 CLI** — install with
  `go install github.com/wailsapp/wails/v2/cmd/wails@latest`, then verify your environment with
  `wails doctor`.
- A working **`claude`** CLI on your `PATH` (Claude Code) to actually launch sessions.

### Install dependencies

```sh
make frontend-install   # corepack pnpm install (frontend deps)
go mod download         # backend deps
```

### Run in development

```sh
make dev                # == wails dev — hot-reloading desktop app
```

`wails dev` builds the Go backend, starts the Vite dev server for the frontend, and opens the app in a
live-reloading native window.

### Run the tests

```sh
make test               # go test ./...  +  frontend vitest
```

Or run each side directly:

```sh
make test-go            # go test ./...
make test-frontend      # cd frontend && corepack pnpm run test  (vitest)
```

### Lint and format

```sh
make lint               # gofmt check + go vet + golangci-lint, then eslint + prettier --check
make fmt                # gofmt/goimports -w, then prettier --write
```

### Produce a build

```sh
make build              # == wails build — binary for the current host OS/arch (build/bin/)
```

Cross-platform targets are wired as separate Make targets:

```sh
make build-darwin       # wails build -platform darwin/universal
make build-windows      # wails build -platform windows/amd64
make build-linux        # wails build -platform linux/amd64 -tags webkit2_41
```

> **Linux builds require `-tags webkit2_41`** (decision D3). The default `webkit2gtk-4.0` link target
> is no longer packaged on Ubuntu 24.04+, Fedora 40+, or Debian 13. A real Linux binary must be
> produced on a Linux host/CI — Wails cannot cross-compile to Linux from macOS.

### Project layout

```text
main.go              Wails app bootstrap (embeds frontend/dist, wails.Run)
internal/
  config/            constants + config (single source of truth)
  store/             SQLite schema, migrations, DAOs
  pty/               go-pty wrapper
  session/           session registry + lifecycle + SessionService
  discovery/         external-session detection (gopsutil)
  reconcile/         crash/orphan reconciliation on startup
  git/               git CLI shell-out
  profile/           Claude profile discovery
  update/            GitHub Releases version check (Phase 1.5)
  app/               Wails app struct, service wiring, event emission
frontend/
  src/
    lib/ipc/         typed wailsjs binding wrappers + event registry
    stores/          Zustand stores (UI state)
    queries/         TanStack Query hooks (backend-derived data)
    features/        session-card, launch, dashboard
    components/      shared presentational components (no IPC inside)
```

Contributor conventions (naming, error handling, DRY/constants rules, how to run each check) live in
[`.claude/coding-standards.md`](./.claude/coding-standards.md).

---

# API & usage reference

Reference for the services and components built in Phase 1, maintained by the developers who built
each (senior-dev's documentation slice per `.claude/instructions.md`). Keep these current when the
corresponding code changes.

## SessionService

`internal/session.SessionService` is a Wails v2 bound-method service (D5 IPC pattern): the frontend
calls it via the generated `wailsjs` bindings (`frontend/wailsjs/go/app/App` — bound as part of `App`,
not `SessionService` directly, see project-context.md D15), wrapped with types in
`frontend/src/lib/ipc/session.ts`. None of the methods take a `context.Context` parameter on the JS/TS
side — Wails v2 does not inject one (that's a v3 pattern); `SessionService` keeps its own internal
`ctx` field instead (D15).

### `List(): Promise<SessionDTO[]>`

Returns every currently-active session, most-recently-launched first. Served entirely from the
in-memory session registry (the single source of truth, project-context.md §9.2) — never re-derived
from the database.

- **Go:** `func (s *SessionService) List() ([]SessionDTO, error)` — bound via `App.List()` (delegates to `a.Session.List()`, D15).
- **Errors:** none expected in normal operation (reads in-memory state only).

```ts
import { listSessions } from "@/lib/ipc";

const sessions = await listSessions();
```

### `Launch(folder, profile): Promise<SessionDTO>`

Starts a new Claude Code session: spawns a real PTY running `claude` in `folder`, persists it, and
registers it in the live registry. The returned session's `status` is already `"running"`.

- **Go:** `func (s *SessionService) Launch(folder, profile string) (SessionDTO, error)` — bound via `App.Launch(folder, profile)`.
- **Params:**
  - `folder` (`string`, required) — a filesystem path, canonicalized and existence/directory-checked
    server-side before use (defense in depth — the IPC boundary is a trust boundary even though the
    frontend also validates).
  - `profile` (`string`, optional) — the Claude profile name; Phase 1 only has the single default
    profile (T10).
- **Errors:** rejects if `folder` is empty, doesn't exist, isn't a directory, or the PTY fails to
  start (e.g. `claude` not on `PATH`).

```ts
import { launchSession } from "@/lib/ipc";

const session = await launchSession("/Users/dev/my-repo", "default");
```

### `Write(sessionID, input): Promise<void>`

Sends `input` to a session's PTY stdin — typed exactly as if entered in a real terminal (§10.3).

- **Go:** `func (s *SessionService) Write(id, input string) error` — bound via `App.Write(id, input)`.
- **Errors:** rejects if `sessionID` doesn't match a live session.

```ts
import { writeToSession } from "@/lib/ipc";

await writeToSession(session.id, "ls -la\n");
```

### `Resize(sessionID, cols, rows): Promise<void>`

Resizes a session's pseudo-terminal. Call this on every detected terminal size change (e.g. an
xterm.js `FitAddon` resize) — resize is never signal-driven (Windows has no SIGWINCH equivalent).

- **Go:** `func (s *SessionService) Resize(id string, cols, rows int) error` — bound via `App.Resize(id, cols, rows)`.
- **Params:** `cols`/`rows` — note the parameter order (matches `internal/pty.PTY.Resize`, not the
  reverse).
- **Errors:** rejects if `sessionID` doesn't match a live session.

```ts
import { resizeSession } from "@/lib/ipc";

await resizeSession(session.id, 120, 40);
```

### `Close(sessionID): Promise<void>`

Explicitly closes a session (e.g. the user closes its card). The resulting terminal state is always
`"finished"`, never `"crashed"` — an explicit close is never misreported as an abnormal exit. The
`session:ended` event fires asynchronously once the underlying process has actually exited.

- **Go:** `func (s *SessionService) Close(id string) error` — bound via `App.Close(id)`.
- **Errors:** rejects if `sessionID` doesn't match a live session.

```ts
import { closeSession } from "@/lib/ipc";

await closeSession(session.id);
```

### Events

Subscribe via `eventRegistry` (`frontend/src/lib/ipc/registry.ts`), not raw Wails runtime calls:

| Event                  | Payload      | Fires when                                                                                       |
| ---------------------- | ------------ | ------------------------------------------------------------------------------------------------ |
| `session:changed`      | `SessionDTO` | Any session's status (or other field) changes — launch, needs-input, running, finished, crashed. |
| `session:ended`        | `SessionDTO` | A session reaches a terminal state (`finished`/`crashed`) and is removed from the live registry. |
| `pty:data:<sessionID>` | `string`     | One chunk of raw terminal output for that session (UTF-8 text, not base64).                      |

```ts
import { eventRegistry } from "@/lib/ipc";

const unsubscribe = eventRegistry.subscribeSessionChanged((session) => {
  console.log(session.id, session.status);
});
```

### `SessionDTO` shape

```ts
interface SessionDTO {
  id: string;
  title: string;
  folderPath: string;
  repo: string;
  profile: string;
  launchTime: number; // unix milliseconds
  status: string; // "just-launched" | "running" | "needs-input" | "finished" | "crashed"
  contextCurrent: number;
  contextMax: number;
  branch: string;
  notificationState: string;
}
```

## SessionCard component

`frontend/src/features/session-card` (design.md §2) — the primary dashboard unit: an 8-element card
with an embedded live terminal. Import from the feature's barrel, not individual files:

```ts
import { SessionCard } from "@/features/session-card";
```

### `<SessionCard session={session} onExpand={onExpand} />`

| Prop      | Type                          | Required | Notes                                                                                                                                     |
| --------- | ------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `session` | `SessionDTO`                   | yes      | Render input; the card derives everything (title fallback, duration, context %, notification icons) from this one object.                  |
| `onExpand`| `(session: SessionDTO) => void`| no       | Called when the footer's Expand button is clicked. Phase 1 has no Expanded Workspace to open — omit this prop and the button is a no-op stub (intentional, task-board.md T12); Phase 2 wires it to the view-swap (design.md §5). |

```tsx
import { SessionCard } from "@/features/session-card";
import { useSessionsQuery } from "@/queries"; // T14 — see "Dashboard" below

function SessionGrid() {
  const { data: sessions = [] } = useSessionsQuery();
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
      {sessions.map((session) => (
        <SessionCard key={session.id} session={session} />
      ))}
    </div>
  );
}
```

**Behavior:**

- **Status** (design.md §2.2): dot + label, top-left; `needs-input`/`crashed` add a colored left
  border, `crashed` swaps the dot for a triangle-alert icon (redundant coding beyond color, AC-A2).
  `just-launched` renders as a pill next to the title instead of the usual inline label (see
  project-context.md D16 point 4 for why).
- **Notifications** (design.md §2.3): reads `session.notificationState` as a comma-separated list of
  trigger keys — `needs-input` | `finished` | `crashed` | `context-limit` (see
  `features/session-card/constants.ts`'s `NOTIFICATION_TRIGGERS`; Phase 1's backend always sends `""`
  since the trigger system itself is Phase 3, project-context.md D16 point 1). The badge clears the
  instant the card receives focus (`onFocus`, bubbles from any descendant) or Expand is clicked; it
  re-arms if a genuinely new `notificationState` value arrives afterward.
- **Context usage** (design.md §2.4): delegates to the shared `<ContextBar current max />`
  (`frontend/src/components/ContextBar.tsx`) — same `CONTEXT_THRESHOLDS`/`getContextBand()` as
  everywhere else in the app, never re-derived.
- **Terminal**: an embedded `<Terminal sessionID={session.id} />` (xterm.js) — keystrokes go out via
  `writeToSession`, PTY output comes in via `eventRegistry.subscribePTYData`. Bounded scrollback
  (2000 lines) and an off-screen flush throttle (coalesces to ~1 write/sec while the card is scrolled
  out of view, via `IntersectionObserver`) bound memory/render cost (project-context Constraints D3).
  Press `Escape` to move focus out of the terminal (AC-B3 — it would otherwise capture all keystrokes).
- **Footer**: Expand (see above), Kill (only shown while the process is alive; confirms via
  `window.confirm` before calling `closeSession`, AC-C4), and an overflow menu (Copy Path/Copy Branch
  are wired via `navigator.clipboard`; Pin/Move to Group/Open in File Manager/Remove from View render
  disabled — they depend on Phase 2 Views/Groups/file-explorer state, project-context.md D16 point 5).

## Dashboard (`features/dashboard`) + `queries`

`frontend/src/features/dashboard` (design.md §3, task-board.md T14) — the app's home screen: profiles
bar, sidebar, grouped session grid, status bar, wired to T13's `LaunchModal` and T12's `SessionCard`.
Rendered once, at the app root:

```tsx
// App.tsx
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Dashboard } from "@/features/dashboard";

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>
  );
}
```

### `queries` — TanStack Query hooks (Decision D6)

The Go backend's in-memory session registry stays the single source of truth (§9.2); these hooks only
cache it and re-fetch when the backend pushes a change event — never a second, independently-mutated
copy of session/profile state.

| Hook                 | Query key      | Notes                                                                                                                                                     |
| --------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useSessionsQuery()`  | `["sessions"]` | Wraps `listSessions()`. Subscribes to `session:changed`/`session:ended`/`session:discovered` via `eventRegistry` and calls `invalidateQueries` on each — the grid updates with no manual refresh (story 1/2 AC). |
| `useProfilesQuery()`  | `["profiles"]` | Wraps `listProfiles()`. Phase 1 has no profile-change event yet (live multi-profile discovery is Phase 3) — fetches once per mount/staleness window.        |

```ts
import { useSessionsQuery, useProfilesQuery, SESSIONS_QUERY_KEY } from "@/queries";

const { data: sessions = [], isLoading, isError } = useSessionsQuery();
const { data: profiles = [] } = useProfilesQuery();
```

`SESSIONS_QUERY_KEY`/`PROFILES_QUERY_KEY` are exported so callers (e.g. `Dashboard`'s
`onSuccess` handler after a launch) can invalidate the same cache entry directly instead of
re-typing the key string.

### `<Dashboard />`

No props — it is the composed home screen. Internally:

- **Loading** (design.md §3.4): while either query is loading, renders `<SessionGridSkeleton />`
  (`SKELETON_CARD_COUNT` = 3 shimmer `SessionCardSkeleton` placeholders) instead of a blank spinner.
- **Empty states** (design.md §3.2, both required, mutually exclusive — profiles checked first):
  - Zero profiles (`listProfiles()` returns `[]`) → "No Claude profiles found" + `~/.claude` setup
    guidance, `data-testid="empty-no-profiles"`.
  - Zero sessions with ≥1 profile → "No sessions yet" + an inline `+ New Session` CTA (in addition to
    the top-bar one, Nielsen #6), `data-testid="empty-no-sessions"`.
- **Populated**: `<SessionGrid sessions={sessions} />` — sessions grouped by folder (default grouping,
  story 8 AC) via `groupSessionsByFolder()` (`features/dashboard/groupSessions.ts`), sorted
  alphabetically by group label with the no-folder-path fallback bucket (`UNGROUPED_LABEL`) always
  sorted last. Each group is a static, non-collapsible `<section>` with a `(count)` header
  (design.md §3.1 scope note — collapse/reorder is Phase 2, §10.8) containing an
  `auto-fill, minmax(320px, 1fr)` CSS grid of `SessionCard`s.
- **Launch flow**: the profiles-bar `+ New Session` button and the empty-state CTA both open T13's
  `<LaunchModal onClose={...} onSuccess={...} />`. `onSuccess` invalidates `SESSIONS_QUERY_KEY`
  directly (belt-and-suspenders alongside the backend's own `session:changed` event) so the new card
  appears with no manual refresh, per story 2's AC.
- **Status bar** (design.md §3.1): live `sessions.length` / `profiles.length` counts and a hardcoded
  `APP_VERSION` placeholder (`"v0.1.0"` — real versioning lands with T20's `internal/update`,
  Phase 1.5). No update-available indicator yet (T20 scope).
- **Sidebar**: one static, active "All Sessions" View entry (multi-View + "+ New View" is Phase 2, not
  rendered at all in Phase 1) plus inert (non-interactive, `aria-disabled`) History/Notifications/
  Settings/Search placeholders so the layout matches design.md's wireframe without implying
  functionality that doesn't exist yet.

Sub-components (`ProfilesBar`, `Sidebar`, `SessionGrid`, `SessionGridSkeleton`, `SessionCardSkeleton`,
`StatusBar`, `EmptyState`) and `groupSessionsByFolder` are all exported from the feature's barrel
(`@/features/dashboard`) for direct reuse/testing, but `<Dashboard />` is the one intended integration
point for app code.

## File Explorer (`features/workspace`)

`frontend/src/features/workspace/FileExplorer.tsx` (design.md §5.2a, task-board.md T33) — the Expanded
Workspace's left panel: a virtualized, lazily-watched file tree with git decorations, inline search,
and full WAI-ARIA Tree View keyboard support. Slots into `<Workspace>` (T32); import from the feature's
barrel:

```ts
import { FileExplorer } from "@/features/workspace";
```

### `<FileExplorer sessionId={id} rootPath={folder} onOpenFile={onOpenFile} />`

| Prop         | Type                        | Required | Notes                                                                                                                                                       |
| ------------ | --------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sessionId`  | `string`                    | yes      | Scopes `fsys:changed:<sessionID>` event subscription and the `FileTreeService` path-ownership check.                                                        |
| `rootPath`   | `string`                    | yes      | The session's folder — always shown expanded at depth 0 (design.md §5.1's wireframe never renders the root itself as a collapsible row).                    |
| `onOpenFile` | `(path: string) => void`    | no       | Called when a file row is activated (click or Enter/Space). This is the Monaco editor panel's integration seam — `Workspace.tsx` wires it to `EditorPanel`'s imperative `openFile` handle (see below).       |

**Must be mounted with a stable `key` per session** (e.g. `key={session.id}`) — a session switch is
expected to be a genuine unmount+remount so `useFileTree`'s lazy watches are torn down cleanly, not an
in-place prop update:

```tsx
<FileExplorer key={session.id} sessionId={session.id} rootPath={session.folderPath} onOpenFile={openInEditor} />
```

**Behavior:**

- **Virtualized tree** (`@tanstack/react-virtual`, Decision D23): the expanded-tree state flattens to a
  visible-rows list (`fileTree.ts`'s `buildVisibleRows`) before being windowed — only rows near the
  viewport are mounted, so the panel stays responsive on large repos.
- **Lazy expand**: `listFiles`/`watchFiles` are called for a directory only when the user expands it
  (never an eager whole-tree walk) — the root is the one exception, fetched+watched once on mount so
  the panel has something to show. Collapsing a directory calls `unwatchFiles`; closing the workspace
  (unmount) unwatches everything this instance ever watched.
- **Git decorations** (AC-A5): `DirEntryDTO.gitStatus` (`M`/`U`/`D`/`R`) renders as a redundant-coded
  badge — letter + color, `D` additionally strikes through the filename. A directory with any changed
  descendant (already-loaded subtree) shows a neutral aggregate dot, not a letter.
- **Inline search** (`explorer-search-toggle`): filters the already-fetched tree client-side, ~150ms
  debounced, auto-expanding ancestors of a match — never a backend call per keystroke (`FileTreeService
  .Search` is scoped to one directory's own children, not a recursive tree search, so a folder that was
  never expanded can't be searched into; documented limitation, not a bug).
- **Live refresh**: subscribes to `fsys:changed:<sessionID>`; a non-paused event for a tracked directory
  triggers a refetch. A `paused: true` event (watch-cap eviction, D23) surfaces a visible "live updates
  paused" indicator on that row (or next to the "Explorer" header if the root itself was evicted) instead
  of refetching — re-expanding the directory re-issues `watchFiles` and resumes.
- **Keyboard nav** (`role="tree"`/`role="treeitem"`, AC-B10): Up/Down moves focus, Right expands/moves
  into the first child, Left collapses/moves to the parent, Enter/Space opens a file or toggles a
  folder, Home/End jump to the first/last visible row.
- **Empty/loading/error states** (design.md §5.2a): a 6-row shimmer skeleton while the root loads, a
  `role="alert"` banner if the root folder becomes inaccessible, and a centered "No files in this
  folder"/"No files match '<query>'" (+ Clear search) panel for the empty cases — the rest of the
  workspace stays fully usable in every case.

`useFileTree(sessionId, rootPath)` (the panel's data layer) and the pure `buildVisibleRows` flatten
function are also exported from the barrel for direct testing/reuse.

---

## Monaco Editor Panel (`features/workspace`)

`frontend/src/features/workspace/EditorPanel.tsx` (design.md §5.2b, task-board.md T34) — the Expanded
Workspace's editor: a VS Code-familiar tab strip + overflow, ONE shared Monaco editor instance with a
model swapped per open tab, immediate write-to-disk (debounced), and a "recently changed" (never a
dirty/unsaved) indicator. Slots into `<Workspace>` (T32) next to the File Explorer (T33); import from
the feature's barrel:

```ts
import { EditorPanel, type EditorPanelHandle } from "@/features/workspace";
```

### `<EditorPanel ref={editorPanelRef} sessionId={id} />`

| Prop        | Type                    | Required | Notes                                                                                                     |
| ----------- | ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `sessionId` | `string`                | yes      | Scopes which session's open tabs this panel owns; used only for the mount-lifetime teardown effect.        |
| `ref`       | `Ref<EditorPanelHandle>`| no       | Exposes `openFile(path: string): void` — the integration point `Workspace.tsx` wires to `FileExplorer`'s `onOpenFile` (design.md §5.2a/§5.2b: "Opening files: only from the Explorer"). |
| `adapter`   | `EditorAdapter`         | no       | Test-only injection seam (defaults to the real `monacoEditorAdapter`). Production callers never pass this. |

**Must be mounted with a stable `key` per session** (e.g. `key={session.id}`), same convention as
`FileExplorer` — a session switch is a genuine unmount+remount so every open model/pending write is
flushed and disposed cleanly, not reset in place:

```tsx
const editorPanelRef = useRef<EditorPanelHandle | null>(null);
<EditorPanel key={session.id} ref={editorPanelRef} sessionId={session.id} />;
// Explorer wiring:
<FileExplorer onOpenFile={(path) => editorPanelRef.current?.openFile(path)} ... />;
```

**Behavior:**

- **Lazy-loaded, out of the initial bundle (Decision D22, reviewer-enforced AC):** Monaco's own code is
  fetched via a dynamic `import('monaco-editor')` inside `editorAdapter.ts`'s `mount()`, called only from
  `EditorPanel`'s own mount effect — which only ever runs once `Workspace` mounts, i.e. on a real
  workspace-expand. Verified against real `pnpm build` output, not just the dynamic-import syntax: the
  app's initial entry chunk (`dist/assets/index-*.js`) contains zero occurrences of Monaco's internal
  source markers, and only a single lazy chunk-URL reference to the separately-emitted `editor.main-*.js`
  chunk (~973KB gzip, matching Decision D22's own estimate) plus Monaco's per-language and worker chunks
  (`ts.worker`, `json.worker`, `css.worker`, `html.worker`, etc.) — all fetched only on first expand.
- **One shared editor instance, model-per-tab:** `EditorPanel` calls `adapter.mount()` exactly once; every
  open file gets its own `adapter.createModel()` call, and switching tabs calls `adapter.setModel()` on
  the SAME instance — never a second `mount()`. This is what makes scroll position/cursor/undo history
  survive a tab switch (standard Monaco multi-file behavior).
- **Thin adapter boundary (`editorAdapter.ts`):** `EditorPanel`/`useEditorTabs.ts` never import
  `monaco-editor` or reference its types at the value level — only the small `EditorAdapter` interface
  (`mount`/`createModel`/`setModel`/`getValue`/`onDidChangeContent`/`onDidBlurEditorText`/`focus`/
  `triggerFind`/`dispose`). A future swap to the Decision D22 CodeMirror 6 fallback (only if a real-
  hardware check ever triggers it) means writing a new module implementing this same interface, not
  rewriting the panel/tab logic.
- **Tab strip + overflow** (`EditorTabStrip.tsx`): each tab shows a file icon (same extension mapping as
  the Explorer), filename, and a trailing close `×` (always in the DOM and keyboard-reachable — `Delete`/
  `Ctrl+W` also close the focused tab — never hover-only) or the "recently changed" dot when not hovered/
  focused. When more tabs are open than the (measured, or a fixed fallback) strip width can fit, the
  least-recently-used excess tabs collapse into a "N more ▾" dropdown — reusing `components/Listbox.tsx`,
  the same dropdown convention as the Views/Groups toolbar controls.
- **Find/replace, line numbers:** Monaco's own built-in widgets — `Cmd/Ctrl+F`/`Cmd/Ctrl+H` work natively
  once the editor has focus; nothing is reimplemented.
- **Immediate write-to-disk (Decision D25 point 1):** an edit debounces a `writeFile(path, content)` call
  ~400ms after the last keystroke (`EDITOR_WRITE_DEBOUNCE_MS`), and flushes immediately (cancelling the
  debounce) on editor blur, switching away from the tab, or closing it — never lost mid-debounce.
- **"Recently changed," not dirty (AC-C5):** once a write lands, the tab shows a small dot for
  `EDITOR_RECENTLY_CHANGED_MS` (~2s) then fades — a passive "yes, that reached disk" confirmation, never
  implying unsaved risk (nothing in this model is ever unsaved).
- **Unsupported files:** a NUL byte or an over-large read (`EDITOR_MAX_FILE_SIZE_CHARS`) renders a
  "Preview not available for this file type" panel instead of handing binary content to Monaco.
- **Diff View:** explicitly absent (Assumption #8, out of v1 scope) — opening a modified (`M`) file just
  opens its current content, identical to any other file.

`useEditorTabs(sessionId, adapter?)` (the panel's tab/write-pipeline data layer), `partitionVisibleTabs`/
`maxVisibleTabsForWidth` (the pure tab-overflow logic), `languageForPath` (extension → Monaco language
id), and `monacoEditorAdapter`/`EditorAdapter` (the adapter boundary) are also exported from the barrel
for direct testing/reuse.

---

## Verifying a Phase 2 build (tester's how-to)

This section documents only steps actually run and observed to pass while validating Phase 2
(task-board.md T36) — not an aspirational walkthrough. This sandbox has no interactive display, so
"used it like a user" here means: (a) the real packaged app was built and launched as a user would
run it, confirmed alive with no crash, and (b) every interactive flow below (drag, expand, type,
click a tree row, etc.) is exercised through the frontend's own `@testing-library/user-event`-driven
test suites, which dispatch real click/keydown/type events against the real, unmocked component tree
(only third-party rendering libraries — `@xterm/xterm`, `monaco-editor`, `react-grid-layout` — are
mocked at their own boundary, never CMC's own components) — the closest legitimate proxy to manual
GUI testing available without a real screen.

### 1. Build and launch the real packaged app

```sh
wails build -platform darwin/universal   # or your platform
open build/bin/cmc.app                   # macOS; run the platform-appropriate binary elsewhere
```

Observed: a universal Mach-O binary (`x86_64` + `arm64` on macOS) is produced, the app launches, and
the process stays alive with no entry under `~/Library/Logs/DiagnosticReports` — i.e. it doesn't
crash on startup. `wails build` also regenerates `frontend/wailsjs/*` bindings from the current Go
source; if `git status` shows those files unexpectedly modified (not just newly added) after a build,
that's a sign the hand-authored bindings have drifted from the real `App` struct — investigate before
trusting the build.

### 2. Run the full verification suite before trusting any of the above

```sh
gofmt -l . && go vet ./... && golangci-lint run ./...
go test ./... -race -count=1

cd frontend
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm run build
```

All eight commands must exit clean/green. A real `pnpm run build` is also how you confirm Monaco's
lazy-load actually held: check `frontend/dist/assets/` for an `editor.main-*.js` chunk separate from
the `index-*.js` entry chunk — Monaco should never inflate the entry chunk.

### 3. Expand a session into the workspace without losing its terminal (story 5)

Manually: click a running session card to expand it into the workspace, confirm the terminal panel
still shows the exact scrollback the card had a moment before, then click "← Back" and confirm the
card's terminal still shows the same content (not reset).

Automated equivalent actually run here: `Workspace.test.tsx`'s "THE CRITICAL CASE" suite writes PTY
output to the card's terminal, expands it, and asserts the post-expand terminal's write history is
byte-identical to the pre-expand history, using the same underlying xterm.js instance (not a second
one) — this is the test that stands in for the manual check above in this headless environment.

### 4. Explorer: expand a folder, search files, read git decorations (story 6)

Manually: open a workspace, expand a subfolder in the Explorer (only that folder's contents load —
nothing eager-walks the whole tree), type into the search box (results filter after a short debounce,
ancestor folders of a match auto-expand), and confirm modified/added/deleted/renamed files show their
`M`/`U`/`D`/`R` badge (a deleted file's name also shows struck through).

Automated equivalent actually run here: `useFileTree.test.ts` (lazy-expand, watch-cap pause/resume,
live-refresh scoped to the right directory) and `FileExplorer.test.tsx` (the M/U/D/R badges +
strikethrough, by exact `data-testid`/class/`aria-label` assertions).

### 5. Edit a file and confirm it writes to disk without an explicit save (story 7)

Manually: open a file from the Explorer, type, wait briefly, and check the file on disk — it should
already have your change with no save keystroke ever pressed; a small dot appears on the tab briefly
after the write lands, then fades.

Automated equivalent actually run here: `useEditorTabs.test.ts` asserts `writeFile` is NOT called
before `EDITOR_WRITE_DEBOUNCE_MS` has elapsed, IS called exactly once at that boundary, rapid edits
reschedule rather than double-write, and the "recently changed" indicator appears then clears on its
own timer — all via precise fake-timer boundary checks, not approximate waits.

### 6. Drag/resize/pin a card, then restart the app and confirm the layout held (story 8)

Manually: drag a card to a new position or resize it, pin another card, quit CMC, relaunch it, and
open the same View — the layout should be exactly as left, and the pinned card should still be
pinned and exempt from auto-reflow.

Automated equivalent actually run here (added by this task — no such test existed before):
`internal/view/restart_integration_test.go`'s `TestRestartIntegration_ViewLayoutGroupingSortFiltersAndGroupsSurviveRestart`
opens a real on-disk SQLite file, writes a layout/grouping/sort/filters/group through a real
`ViewService`, closes the DB entirely (simulating CMC exiting), reopens a brand-new DB/service pair
over the same file (simulating a restart), and asserts every value survived unchanged.

### 7. Create a second View and confirm it doesn't share state with the first (story 9)

Manually: create a new View, set a different grouping/sort/filter/layout on it than your first View,
switch back and forth, and confirm nothing bled across.

Automated equivalent actually run here (added by this task): `internal/view/service_test.go`'s
`TestViews_LayoutGroupingSortFiltersFullyIndependentAcrossViews` sets different layout/grouping/sort/
filters/custom-groups on two Views simultaneously and asserts neither ever appears on the other.

### 8. Switch grouping mode mid-session without losing a running terminal (story 10)

Manually: with a session actively producing terminal output, switch the Group control (e.g. Folder →
Repository) and confirm the terminal doesn't flash/reset/reconnect.

Automated equivalent actually run here: `SessionGrid.test.tsx` proves this two ways — real DOM-node
reference equality (`toBe`) for collapse/reorder within a stable group set, and (for an actual
grouping-mode switch, which does remount the `SessionCard` subtree by design, see Decision D29)
terminal-instance identity/no-redispose via `lib/terminal`'s host registry, which is the resource this
AC is actually protecting.

### What this section does NOT cover

Pixel-accurate 60 FPS drag/resize performance, Monaco worker-instantiation/typing-latency/RSS numbers
on a real Linux/WebKitGTK webview, and Linux inotify fd-budget behavior at scale all require real
target hardware/OS this sandbox does not have, and are explicitly flagged as untested here rather than
approximated — see `.claude/logs/tester.md`'s T36 entry and `.claude/task-board.md`'s T36 verdict for
the exact scope of what was and wasn't verified.

---

## Contributing & project docs

- **Product spec (SRS/SOW):** [`Project Plan.md`](./Project%20Plan.md)
- **Design/decision record:** [`.claude/project-context.md`](./.claude/project-context.md) (architecture + append-only decision log)
- **Coding standards:** [`.claude/coding-standards.md`](./.claude/coding-standards.md)
- **Task board / roadmap:** [`.claude/task-board.md`](./.claude/task-board.md)
- **UX flows, states, accessibility:** `.claude/design.md`

CMC is developed in phases, each feature-complete and reviewed before the next begins. Completed work
is staged (`git add`) but not committed until explicit go-ahead (SRS §23).
</content>
</invoke>
