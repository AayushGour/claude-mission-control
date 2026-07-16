# Coding standards — Claude Mission Control (CMC)

Owner: architect (seed) · senior-dev refines. Grep this before building; match it.

> **Note (2026-07-16):** this file was reconstructed after `.claude/*.md` reverted to blank templates on disk mid-session. Everything through "Test framework + how to run" below is recovered verbatim from a pre-wipe inspection; Naming conventions onward is rebuilt consistent with the rest of this doc and `project-context.md`.

## Non-negotiables (every project, every agent, regardless of stack)
- **DRY** — no copy-pasted logic. Extract to a shared function/module the *second* a real duplicate appears (not preemptively).
- **No magic strings/numbers** — every literal used more than once, or that carries meaning (status codes, keys, routes, error messages, thresholds), lives in one `constants` module. Nothing else hardcodes it inline.
- **Config in one place** — all env vars read through a single config module (e.g. `config.py` / `config.ts`); rest of the codebase imports from it. Never scatter raw `process.env.*` / `os.environ.*` calls through business logic.
- **Consistency** — one way to do a thing per project (naming, error handling, file layout). New code matches existing patterns; don't introduce a second convention.
- **Reusability + separation of concerns** — one module = one responsibility. Business logic separate from I/O/framework glue. Prefer composition over duplication.
- **Lint clean, enforced not optional** — formatter + linter run and pass before handoff (pre-commit or CI gate, not manual discipline). Zero new lint errors on touched files.

---

This is a two-toolchain repo: **Go backend** + **React/TS frontend**, bundled by **Wails v2**. Standards below are split by side. Both sides obey the Non-negotiables above.

## Language + version
- **Go** 1.22+ (matches modernc.org/sqlite + go-pty support; pin exact version in `go.mod`).
- **TypeScript** 5.x, strict mode on (`"strict": true` in `tsconfig.json` — no implicit `any`).
- **Node** 20 LTS for the frontend build toolchain; **pnpm** as the package manager (lockfile committed).

## Framework(s)
- Runtime: **Wails v2** (locked, project-context D1). Frontend↔backend via bound methods (request/response) + Wails events (push) — **not REST** (project-context D5).
- Backend: Go stdlib + locked libs (D2): `aymanbagabas/go-pty`, `modernc.org/sqlite`, `fsnotify`, `gen2brain/beeep`, system `git` via `os/exec`. Process-enumeration lib set by the Q1 spike (D8).
- Frontend: **React 18 + TypeScript + Tailwind CSS**. State: **Zustand** (UI state) + **TanStack Query** (backend-derived data), split per D6. Terminal: `xterm.js`. Editor (Phase 2): `Monaco` — lazy-loaded on workspace-expand, fallback CodeMirror 6 (D22). Layout (Phase 2): `react-grid-layout` (D24). Tree virtualization (Phase 2): `@tanstack/react-virtual` (D23).

## Formatter / linter
- **Go:** `gofmt` + `goimports` (format), `golangci-lint run` (lint). Both must pass clean on touched files before handoff. Recommended enabled linters: `govet, staticcheck, errcheck, ineffassign, gocritic`.
- **Frontend:** `prettier --check` (format), `eslint .` (lint) with `@typescript-eslint` + `eslint-plugin-react-hooks`. Zero new warnings on touched files.
- One command per side (add to `Makefile`/`package.json` scripts): `make lint` (Go) and `pnpm lint` (frontend). CI runs both. Linux Wails builds MUST use `-tags webkit2_41` (project-context D3).

## Test framework + how to run
- **Go:** standard `testing` package (table-driven tests preferred) + `testify/require` for assertions. Run: `go test ./...`. Devs write unit tests for every package they touch (Non-negotiable / instructions). PTY, discovery, and reconcile logic must have tests that don't depend on a real `claude` binary (inject the exec boundary via an interface).
- **Frontend:** **Vitest** + **React Testing Library** for components/hooks. Run: `pnpm test`. Mock the `wailsjs` bindings and event bus at the `lib/ipc` seam — never call real bound methods in unit tests.
- No feature ships without tests. Tester validates against the AC in project-context; devs' own unit tests are separate from that.

## Naming conventions
- **Go:** packages lowercase single-word (`session`, `pty`, `discovery`); exported types/functions `PascalCase`, unexported `camelCase`. Bound-method service types suffixed `Service` (`SessionService`, `ProfileService`, `GitService`, `SystemService`) — matches the D5 IPC pattern and keeps generated `wailsjs` bindings self-explanatory on the frontend. Event names are `domain:action[:id]` string constants in `internal/config` (`session:changed`, `session:ended`, `session:discovered`, `pty:data:<id>`, `update:available`) — never an inline string literal at the call site.
- **Frontend:** components `PascalCase` (`SessionCard.tsx`), hooks `useCamelCase` (`useSessionEvents.ts`), Zustand stores `useXStore` (`useViewStore.ts`), TanStack Query hooks `useXQuery`/`useXMutation`. Tailwind tokens follow `design.md`'s naming exactly (`color.ink`, `radius.lg`, etc.) via `theme.extend` — no ad hoc hex/px in component files.

## Error handling pattern
- **Go:** always wrap with context via `fmt.Errorf("doing X: %w", err)`; never swallow an error silently. Bound methods return `(T, error)` — Wails serializes a returned error to a rejected JS promise, so the frontend's error handling is just a `try/catch`/`.catch()` on the call, no separate error-envelope convention needed. Background goroutines (heartbeat writer, notification dispatch, discovery scan) must recover from panics and log, never crash the whole app — a stuck/misbehaving Claude process must not take CMC down with it.
- **Frontend:** `lib/ipc` wraps every bound-method call so IPC failures surface as typed results the UI can render (inline error banner per `design.md` §4.2's launch-failure pattern) — no raw error objects or stack traces reach user-facing copy. Event-handler callbacks must not throw; log and continue.

## Folder / module layout
```
cmd/cmc/            main.go — Wails app bootstrap only, no business logic
internal/
  config/            constants, env/config loading (single source, Non-negotiable)
  store/             SQLite schema, migrations, DAOs
  pty/               go-pty wrapper
  session/           Session registry + lifecycle + SessionService
  discovery/         external-session detection (gopsutil, D8)
  reconcile/         crash/orphan reconciliation on startup (D7)
  git/               git CLI shell-out
  profile/           Claude profile discovery
  update/            GitHub Releases version check (§10.16)
  fsys/              recursive lazy-watch file tree + read/write (Phase 2, D23)
  view/              ViewService: View/Group CRUD + layout persistence (Phase 2, D25)
  app/               Wails app struct, service wiring, event emission helpers
frontend/
  src/
    lib/ipc/         typed wailsjs binding wrappers + event registry (D5)
    stores/          Zustand stores (D6)
    queries/          TanStack Query hooks (D6)
    features/
      session-card/
      launch/
      dashboard/
      workspace/      expanded workspace: explorer + Monaco + terminal split-pane (Phase 2)
      layout-engine/  react-grid-layout drag/resize/pin (Phase 2, D24)
      views/          Views sidebar CRUD + Groups UI (Phase 2)
    components/       shared, presentational only — no IPC calls inside `components/`
build/                 Wails build config, platform bundling assets
install.sh, install.ps1   distribution scripts (D9)
```
One Go package = one responsibility (Non-negotiable); a package that starts doing two things splits, it doesn't grow a second concern inside it.

## Commit style
Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`, `docs:`) — subject ≤50 chars, body only when the "why" isn't obvious from the diff. **Never auto-commit** (project-context Constraints, SRS §23): stage completed work with `git add` and stop; commit only on explicit user go-ahead.

## Security musts
- **Process spawning:** every `os/exec` call (git shell-out, PTY launch) uses argument slices (`exec.Command(bin, arg1, arg2)`), never a shell string (`sh -c "..."`) — no user-controlled folder path or branch name ever gets concatenated into a shell command.
- **Input validation:** folder paths from the native picker or manual text field are canonicalized and existence-checked before use (§4.2's inline "This folder doesn't exist" validation is also a security boundary, not just UX).
- **No hardcoded secrets** — CMC has none by default (fully local-first, §18); if any external API key is ever introduced (e.g. for update checks against a private endpoint), it goes through `internal/config`, never inline.
- **IPC boundary is a trust boundary** — the frontend is a webview; bound methods must not assume frontend-supplied IDs/paths are already validated. Re-validate on the Go side even though the frontend also validates (defense in depth, cheap given the SRS's local-only threat model).
- **SQLite:** always parameterized queries via the DAOs in `internal/store` — no string-built SQL anywhere else in the codebase.
