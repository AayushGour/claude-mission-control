# Testing CMC — verified how-to

Owner: tester (per this project's documentation convention — architect writes the overview/setup in `README.md`, senior-dev writes the API/usage reference in commit/task notes, tester writes this: the verified how-to). Everything below is either (a) an exact command I ran myself and confirmed the output of, or (b) a manual step I walked through against the built app / component tests and confirmed the result of. Where something could not be run on this machine, it's called out explicitly in §3 rather than described as if it passed.

**Snapshot timestamp: 2026-07-16 (T36, Phase 2 close-out)**, grounded in `.claude/task-board.md` (T17 Phase 1 verdict, T21 Phase 1.5 verdict, T35 Phase 2 review verdict, T36 Phase 2 tester verdict — this task) and `.claude/logs/tester.md`. **Phase 2's frontend has now landed** (T30–T34: layout engine, Views/Groups UI, workspace shell, file explorer, Monaco editor) and been validated end to end (T36) — §2.9 below is rewritten from its earlier "no UI yet" note, and §2.11–§2.16 are new, covering stories 5–10.

Companion docs: `docs/PROJECT_STATUS.md` (project-manager's phase/task synthesis), `docs/RISKS.md` (product-engineer's risk register — same hardware gaps as §3 here, from the risk-impact angle instead of the how-to-verify angle), `.claude/project-context.md` (the 15 user stories + AC this doc is testing against), `README.md`'s "Verifying a Phase 2 build" section (a shorter, story-by-story quick-reference version of §2.11–§2.16 below).

---

## 1. Running the automated test suites

Run all of these from the repo root (`/Users/aayushgour/Desktop/projects/unified-claude-view`) unless noted. All of them are also wired as `make` targets (`Makefile`, T2) — either form works; the raw commands are given here because that's what was actually run and confirmed clean at this snapshot.

### Go backend

```sh
gofmt -l .                      # must print nothing — any output is an unformatted file
go vet ./...                    # must exit 0
golangci-lint run ./...         # must report 0 issues
go test ./... -race -count=1    # every package's tests, with the race detector, no cached results
```
Equivalent shortcuts: `make lint-go`, `make test-go`. As of T36's re-verification, all four commands are clean/passing across every `internal/*` package (`config`, `store`, `pty`, `session`, `discovery`, `reconcile`, `git`, `profile`, `update`, `fsys`, `view`, `app`). PTY/discovery/reconcile tests do NOT require a real `claude` binary on PATH — they inject the exec boundary (D13/D14), so this is safe to run on any dev machine.

### Frontend (React/TS)

Run from `frontend/` (or prefix each with `cd frontend &&`; the Makefile does this via `corepack pnpm` — see D10 for why `corepack pnpm`, not a bare `pnpm`, is the reproducible invocation):

```sh
corepack pnpm install           # first time / after a dependency change
corepack pnpm exec tsc --noEmit # type-check with no emit
corepack pnpm lint              # eslint . --max-warnings=0
corepack pnpm run format:check  # prettier --check .
corepack pnpm test              # vitest run
corepack pnpm run build         # tsc && vite build
```
Equivalent shortcuts: `make lint-frontend`, `make test-frontend`. As of T36's re-run: `tsc --noEmit` clean, `pnpm lint` 0 warnings, `pnpm test` → **598/598 passing** (up from 171/171 at Phase 1 close — the Phase 2 UI landed 427 new tests), `pnpm run build` → clean. `lib/ipc` and the Wails event bus are mocked in every component/hook test (coding-standards.md) — no test calls a real bound method or spawns a real backend. Heavy third-party rendering libraries (`@xterm/xterm`, `monaco-editor`, `react-grid-layout`, `@tanstack/react-virtual`) are mocked strictly at their own module boundary, never CMC's own component logic — this codebase's one established convention for "not meaningfully exercisable under happy-dom."

A real `pnpm run build` is also how Monaco's lazy-load claim (D22) is verified, not just asserted: check `frontend/dist/assets/` for a separately-emitted `editor.main-*.js` chunk (~974KB gzip) distinct from the `index-*.js` entry chunk (~218KB gzip) — grep the entry chunk for `monaco-editor`/`MonacoEnvironment`/`IStandaloneCodeEditor`; it should have zero hits, only a lazy-import filename pointer.

### Real packaging build (`wails build`)

This is the one step that actually proves the two toolchains link into a working app bundle, not just that each side's unit tests pass in isolation. Requires the `wails` CLI on PATH (`wails doctor` to check, or `$(go env GOPATH)/bin/wails` if it was installed via `go install` rather than a system package) and, on Linux, the `-tags webkit2_41` build tag (D3 — the default `webkit2gtk-4.0` tag is broken on Ubuntu 24.04+/Fedora 40+/Debian 13).

```sh
wails build -platform darwin/universal         # macOS, both architectures
wails build -platform linux/amd64 -tags webkit2_41
wails build -platform windows/amd64 -nsis     # also emits the NSIS installer .exe
```
Equivalent: `make build` / `make build-linux` / `make build-windows`. **Verified for real at T36**: `wails build -platform darwin/universal` (Wails CLI v2.13.0) actually ran on this machine, produced a working universal Mach-O `build/bin/cmc.app` (confirmed both `x86_64` and `arm64` slices via `file`), and `open`ing it left the process alive (`ps aux` showed it running, no crash report appeared under `~/Library/Logs/DiagnosticReports`) until it was quit cleanly. The build also regenerates `frontend/wailsjs/*` from the current Go `App` struct — after this run, `git status` showed those files still exactly as previously staged (`A`, no unstaged modification), confirming the hand-authored bindings (D14/D15's necessary workaround for this sandbox having no `wails` CLI at binding-authoring time) have NOT drifted from what a real generation produces. The Windows/Linux variants were validated by reading Wails' own `.nsi`/`wails_tools.nsh` templates and running `actionlint`/`shellcheck` against `.github/workflows/release.yml` (T18/T21) — still not executed on this machine, no Windows/Linux runner available here.

### CI

`.github/workflows/release.yml` runs the macOS/Windows/Linux build+package matrix and publishes to GitHub Releases on a `v*` tag push. It has been validated statically (`actionlint`, YAML parse, local partial execution of the macOS steps) but never triggered by an actual tag push (T18/T21/T36 all avoided doing that, out of scope) — if you push a real `v*` tag, watch the Actions run and confirm all three OS jobs go green and the release gets three assets (`cmc.dmg`, `cmc-amd64-installer.exe`, `cmc-linux-amd64.AppImage`); nobody has watched a real run of this pipeline yet.

---

## 2. Per-feature manual verification

Everything in this section describes what a developer should physically do against a built `cmc.app` (or, where the display/GUI isn't available, the closest thing that was actually run — noted per item) and what a PASS looks like. Every item below was driven at the Go/component-test level (documented per-item); nobody has clicked through the actual Wails GUI end-to-end on this sandboxed machine (no display available) — if you have a real display, these are the exact clicks to try that as the missing final layer.

### 2.1 Launch a new session (story 2, §10.2)

**Do:** Build and run `cmc.app` (or `wails dev`). Click **"+ New Session"** (top of the sidebar / empty-state button — `Dashboard.tsx`'s `actionLabel`). Step 1 (`FolderStep.tsx`): type a real folder path into the manual path field (the native OS folder picker is a documented gap — Wails' `runtime` dialog package wasn't available at build time, D16/T13 — so manual path entry is the only way in v1) or pick one of up to 5 recent folders. An empty/nonexistent path should keep **Next** disabled / show an inline "this folder doesn't exist" error. Step 2 (`ProfileStep.tsx`): the single discovered profile is pre-selected as a radio option. Click **Launch**.

**PASS looks like:** the modal closes, a new session card appears in the grid with no manual refresh (TanStack Query invalidation on `session:changed`, D17), and the card's embedded terminal is running a real `claude` process in the chosen folder — type into it and see real Claude Code output. No separate OS terminal window opens.

**What's actually verified today:** `internal/session.SessionService.Launch`'s unit tests cover persistence, PID/`process_create_time` capture, and error paths against a fake exec boundary; `internal/reconcile/restart_integration_test.go` additionally proves Launch's exact field-population logic against a genuinely spawned real OS process. `features/launch`'s component tests (`LaunchModal.test.tsx` et al.) cover folder validation gating Next, profile pre-selection, launch success closing the modal, launch failure showing an inline error and preserving state, Esc-to-cancel, and keyboard tab order — all against a mocked `lib/ipc` seam, not a real backend. **Not yet verified:** clicking through the real GUI end-to-end (no display in this sandbox).

### 2.2 External-session detection ("Just Launched" badge, story 1, §10.1)

**Do:** With `cmc.app` running, open a plain system terminal, `cd` into any folder, and run `claude` directly (bypassing CMC entirely).

**PASS looks like:** within the discovery budget (§15, <2s) a new card appears in CMC's grid, badged **"Just Launched"** (the pill next to the title, per D16's placement fix — not a duplicate status-dot label), with no action taken in CMC itself.

**What's actually verified today:** `internal/discovery/scanner_test.go`'s `TestScan_RegistersNewClaudeProcess` (and siblings) genuinely exercise detection → persistence (`StatusJustLaunched`) → event (`EventSessionDiscovered`) together in one `Scanner.Scan()` call — confirmed by T17 reading the test bodies, not just trusting their names. **Not yet verified:** the literal "run `claude` in a terminal, watch CMC's window" flow, and real-world timing against dozens/hundreds of live processes.

### 2.3 Embedded terminal parity (story 3, §10.3)

**Do:** In any session card's terminal, type commands, run something with color output (`ls --color`, a colorized linter, etc.), resize the window, scroll back through output, try copy/paste.

**PASS looks like:** keyboard input, ANSI colors, resize, and scrollback all behave indistinguishably from a native terminal. No visible truncation/garbling; scrollback is bounded (2000 lines, D16) rather than unbounded, which is intentional (memory mitigation, not a bug).

**What's actually verified today:** `internal/pty/pty_test.go` covers write / read (via `Output()`) / resize / close / exit-detection through a real exec-boundary interface — ANSI passthrough is true by construction (Go never interprets PTY bytes, it's a raw byte pipe). `frontend/src/features/session-card/Terminal.tsx` (thinned by T32 onto the shared `lib/terminal` host, still the same real xterm.js wiring) genuinely wires real `@xterm/xterm` + `@xterm/addon-fit` (not a stub). **Not yet verified:** actual rendered ANSI-color fidelity, real mouse/copy-paste OS integration, real latency — all need a real rendered browser surface, which this sandbox doesn't have.

### 2.4 Session card content (story 4, §10.4)

**Do:** Look at any card. Confirm all 8 elements are present: title, folder, profile, context-usage indicator, launch time, duration, status, branch.

**PASS looks like:** all 8 render with no exceptions, even on a freshly-launched or externally-discovered session (title falls back to `"Untitled session — <folder basename>"` per assumption #5 if no title source resolves; branch comes from a real `git` shell-out via `internal/git`, not fabricated).

**What's actually verified today:** covered by `SessionCard.test.tsx`'s component tests against mocked `SessionDTO` fixtures. Not independently re-driven against a real repo with real branches in this session — reasonable to spot-check if you have a display.

### 2.5 Persistence + crash reconciliation across restart (§9.6/§14, story 1's "closed/crashed sessions are removed/flagged automatically")

**Do (if you have a display):** Launch a session, quit CMC without closing the session (force-quit the app, not a graceful shutdown, to simulate a crash), relaunch CMC. Separately: launch a session, close it normally from within CMC's own kill button, relaunch CMC.

**PASS looks like:** a session still alive at PID/`process_create_time` match after restart is badged as recovered/orphaned (no terminal re-attach — genuinely impossible, D7) with a manual "mark as ended" option, never auto-killed. A session that died while CMC was closed shows up as `crashed` in the session list, with `last_heartbeat` as its approximate end time.

**What's actually verified today:** `internal/reconcile/restart_integration_test.go` (T17) persists a session through a real file-backed SQLite DB for a real spawned OS process, closes that DB handle (simulating app exit), reopens a brand-new DB/DAO/Reconciler trio over the same file (simulating a real restart), and runs the real `Reconciler.Run` with the real `gopsutilChecker`. Both branches — alive+matching → orphaned/never-killed, and dead → crashed with `last_heartbeat` preserved — pass reliably under `-race`.

### 2.6 Kill a session

**Do:** Click the kill action on a card's footer menu.

**PASS looks like:** a confirm dialog appears; confirming ends the real PTY process and the card either disappears or shows a `finished`/`crashed` state.

### 2.7 Update-available notification (story from §10.16, Phase 1.5)

**Do:** This one can't produce a real positive case without a tagged GitHub release ahead of the running binary's version (none has been tagged yet). What you can check: the status bar for a small "update" text + dot indicator (`features/dashboard/UpdateIndicator.tsx`).

**What's actually verified today:** `internal/update`'s GitHub Releases version-check logic and the `update:available` event emission are covered by Go unit tests. `UpdateIndicator.test.tsx` and `Dashboard.test.tsx` cover the frontend rendering/dismiss logic against a mocked event. **Not yet verified:** an actual real-version-mismatch end-to-end firing, since no tag has been pushed yet.

### 2.8 Distribution / install scripts (Phase 1.5, story from §10.16/D9)

**Do (once a real tagged release exists):** on macOS/Linux, `curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.sh | sh`; on Windows, `irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex`.

**What's actually verified today:** `shellcheck -s sh install.sh` → 0 issues. Neither script has been run against a real published release, because none has been tagged yet — the first real tag push is the first real end-to-end test of the entire distribution pipeline.

### 2.9 Phase 2 UI (Views/Groups/layout engine/workspace/explorer/Monaco) — landed and validated (T30–T36)

Unlike the earlier snapshot of this doc, Phase 2's frontend is now fully built (T30–T34) and independently validated (T35 review, T36 this task). See §2.11–§2.16 below for story-by-story manual-verification steps + what's actually been run. The short version: every interactive flow (drag/resize/pin, Explorer expand/search/git-decorations, Monaco tabs/find-replace/immediate-write, Views create/rename/delete, grouping-mode switch) is exercised by a real `@testing-library/user-event`-driven test against the real, unmocked component tree (only `react-grid-layout`/`monaco-editor`/`@tanstack/react-virtual`/`@xterm/xterm` are mocked at their own library boundary) — 598/598 frontend tests green, all 12 Go packages green. What remains unverified is the literal pixel-on-a-real-screen click-through (no display in this sandbox, §3) and the real-hardware perf numbers (§3).

### 2.10 Shared `ConfirmDialog` component (T29)

**Do:** `corepack pnpm test -- ConfirmDialog` from `frontend/` (or just let it run as part of the full suite).

**PASS looks like:** `ConfirmDialog.test.tsx` passes, covering `role="dialog"`/`aria-modal`, focus trap, and Esc/Cancel behavior (AC-C4). Now wired into Delete-View/Delete-Group (§7.5/§8.2) as well as kill-session, per T31/T35.

### 2.11 Expand a session into the workspace without losing its terminal (story 5, §10.5)

**Do:** Click a running session card to expand it into the full IDE-like workspace. Confirm the terminal panel shows the exact scrollback the card had a moment before — not a fresh/empty terminal. Type into it; confirm it's driving the same session (not a second connection). Click "← Back" (or press Esc while focus is outside the terminal); confirm the card's terminal still shows everything, uninterrupted.

**PASS looks like:** file explorer + editor + terminal + git/metadata bar all appear in place; the terminal is a continuation, never a reset; only one workspace can be open at a time (expanding a second session while one is open replaces it, never stacks).

**What's actually verified today (T36):** `Workspace.test.tsx`'s "THE CRITICAL CASE" suite writes real PTY output to the card's terminal BEFORE expanding, then asserts the post-expand terminal's write history is byte-identical to the pre-expand scrollback, the underlying xterm.js instance is the SAME object (`toBe`, not a new one), and `subscribePTYData` was subscribed exactly once (never a second live client) — this is a genuine content-survival proof, not merely "the DOM node moved." Back navigation, Escape-guarded-by-terminal-focus, and no-second-workspace-stacking are also covered by real assertions in the same file.

### 2.12 File Explorer: expand, search, git decorations (story 6, §10.6)

**Do:** In an open workspace, expand a subfolder (only that folder's contents should load — nothing eager-walks the whole tree on open), collapse it again, type into the search box (🔍 icon) and confirm results filter live with ancestor folders auto-expanding, clear the search. Confirm modified/added/deleted/renamed files show `M`/`U`/`D`/`R` badges (a deleted file's name is also struck through); a directory with a changed descendant shows a neutral dot even when collapsed.

**PASS looks like:** tree expand/collapse works, search filters in place with a visible way out (`×`/Esc), git decorations are redundant-coded (letter + color, never color alone).

**What's actually verified today (T36):** `useFileTree.test.ts` proves lazy-expand for real (`listFiles`/`watchFiles` are NOT called for a subdirectory until `expand()` is invoked — only the root is eager), unwatch-on-collapse/unmount, live-refresh scoped correctly to the directory an `fsys:changed` event actually names (an event for an untracked directory is a no-op), and the watch-cap "paused" eviction state (marks `watching:false` without a spurious refetch, and re-expanding after eviction re-issues `watchFiles` to resume). `FileExplorer.test.tsx` asserts the exact `M`/`U`/`D`/`R` badge letters, colors (`text-warning-500`/`text-success-500`/`text-danger-500`), `aria-label`, and `line-through` on a deleted file's name — by exact assertion, not just presence.

### 2.13 Edit a file, confirm it writes to disk immediately, use find/replace (story 7, §10.7)

**Do:** Open a file from the Explorer, type a change, wait roughly half a second, and check the file on disk directly (`cat` it, or reload it in another editor) — it should already reflect your change with no save keystroke ever pressed. A small dot briefly appears on the tab after the write lands, then fades. Open a second file; confirm switching tabs preserves each file's own scroll/cursor/undo history. Press `Cmd/Ctrl+F` to find, `Cmd/Ctrl+H` to replace — Monaco's own native widgets should appear, not a custom one.

**PASS looks like:** no explicit save step exists anywhere in the UI; tabs, syntax highlighting, line numbers, and find/replace all work; opening a modified (`M`) file just opens its current content — there is no diff view anywhere.

**What's actually verified today (T36):** `useEditorTabs.test.ts` uses precise fake-timer boundary assertions — `EDITOR_WRITE_DEBOUNCE_MS - 1`ms after an edit: zero writes; 2ms later (crossing the boundary): exactly one `writeFile` call. Rapid successive edits reschedule the same timer rather than firing twice. The "recently changed" indicator appears only after the write lands and clears on its own separate timer (`EDITOR_RECENTLY_CHANGED_MS`) — never a persistent "unsaved" flag, because nothing in this data model is ever unsaved. Blur, tab-switch-away, and close all flush a pending write immediately through one shared `flushPendingWrite` path (verified: switching tabs flushes the PREVIOUSLY active tab's pending write, not the newly active one). **Diff View absence independently re-confirmed at T36:** grepped the entire `frontend/src` tree for `diff.?view`/`diffEditor`/`showDiff` (excluding the unrelated git diff-*stat* feature) — zero hits.

### 2.14 Drag/resize/pin a card, then restart the app and confirm the layout held (story 8, §10.8)

**Do:** Drag a card's drag-handle to reorder it (or use the keyboard alternative: Tab to the handle, Enter to enter move mode, arrow keys to reposition, Enter to commit, Escape to cancel). Resize a card from its corner handle (or the dedicated keyboard resize button). Pin a card via its overflow menu. Quit CMC entirely and relaunch it; open the same View again.

**PASS looks like:** the layout — every card's position/size, and which card is pinned — is exactly as you left it. A pinned card stays draggable/resizable by you directly, but is exempt from any automatic reflow.

**What's actually verified today (T36):** this was a real gap closed this task. Every prior persistence test for Views (`internal/view/service_test.go`) wrote and read through ONE never-closed in-memory SQLite handle — which cannot actually prove survival of a restart. Added `internal/view/restart_integration_test.go` (`TestRestartIntegration_ViewLayoutGroupingSortFiltersAndGroupsSurviveRestart`), following the exact pattern `internal/reconcile/restart_integration_test.go` (T17) already established: opens a real on-disk SQLite file, writes a layout/grouping/sort/filters blob and creates+collapses a custom group through a real `ViewService`, closes that DB handle entirely (simulating CMC exiting), opens a brand-new DB/DAO/`ViewService` trio over the SAME file (simulating a real restart), and asserts every one of design.md §7.6's "what persists per View" fields survived — while confirming an untouched sibling View was NOT accidentally modified too. Passes. Separately, `LayoutGrid.test.tsx` proves the 60 FPS budget's structural precondition (commit-on-drag-end, never per-frame) by asserting `react-grid-layout` is wired with only `onDragStop`/`onResizeStop`, never `onDrag`/`onResize` — the actual frame-rate number itself is a real-hardware item, §3.

### 2.15 Create a second View and confirm it doesn't share state with the first (story 9, §10.9)

**Do:** Click "+ New View" in the sidebar, name it, set a different Group/Sort control and a different layout on it than your first View, switch back and forth between the two Views, and confirm nothing bled across (a card pinned/positioned in View A doesn't move in View B; View B's filters don't apply to View A).

**PASS looks like:** each View owns its own groups, layout, filters, and sorting completely independently.

**What's actually verified today (T36):** a real gap closed this task. The only pre-existing cross-View independence test (`TestMoveToGroup_ScopedToView_SameSessionIndependentInEachView`) proved custom-group MEMBERSHIP doesn't leak between Views — it never proved the broader AC. Added `TestViews_LayoutGroupingSortFiltersFullyIndependentAcrossViews` to `internal/view/service_test.go`: sets a DIFFERENT layout, grouping mode, sort mode, filters blob, and custom group on two Views simultaneously, then asserts neither ever shows up on the other. Passes.

### 2.16 Switch grouping mode without losing a running terminal (story 10, §10.10)

**Do:** With a session actively producing terminal output, change the `Group:` control (e.g. Folder → Repository → Profile → Branch → Status). Confirm the terminal doesn't flash, reset, or reconnect — output keeps flowing exactly as before.

**PASS looks like:** cards visually re-cluster into the new groups; no session's terminal is ever interrupted.

**What's actually verified today (T36):** `SessionGrid.test.tsx` proves this two different ways depending on what actually changes, and the distinction is worth understanding (it was independently confirmed at T36, not just taken from the log): for collapse/reorder WITHIN a stable set of groups, the test asserts real DOM-node reference equality (`toBe`) — a genuine remount would fail this. For an actual grouping-MODE switch (which, by design — Decision D29 — DOES remount the `SessionCard`'s own React subtree, since each rendered group gets its own `LayoutGrid` instance), the test instead asserts terminal-host-instance identity: still exactly one `xterm.js` instance ever constructed for that session, the SAME instance, never disposed. That's the actually-expensive resource the AC is protecting, and it survives one layer below the DOM regardless of which parent currently renders the card.

---

## 3. Known untestable-on-this-machine items

Carried forward honestly from T17's Phase 1 findings and updated at T36 (Phase 2 close-out) with what was and wasn't achievable once Phase 2's D22/D23/D24 real-hardware items actually came due. Same underlying gaps `docs/RISKS.md` covers from the risk-impact angle — this is the "how would someone actually go verify this" angle instead.

- **Windows sleep/wake memory budget, <300MB (§15, D3).** Not testable on this macOS dev machine — there is no way to fake a meaningful RSS measurement for a Windows-specific memory-pressure/idle scenario from here.
  **Steps to run once a Windows machine/CI runner is available:** build with `wails build -platform windows/amd64 -nsis` (or `make build-windows`), install via `install.ps1`, launch the app, open Task Manager (or `Get-Process cmc | Select WorkingSet64`), let it idle, put the machine to sleep and wake it, launch a handful of real sessions, and record RSS over at least a 30–60 minute idle window. PASS = stays under 300MB.
- **Monaco worker instantiation, typing latency, RSS delta (incl. Windows headroom) on real Linux/WebKitGTK (D22).** **NOT TESTABLE** on this macOS arm64 sandbox — there is no Linux/WebKitGTK renderer available here, and WebKitGTK-family webviews have multiply-documented DOM-heavy performance issues that genuinely can't be predicted from a macOS/WKWebView dev machine. What IS verified here (T34, re-confirmed T36): the STRUCTURAL half of D22's AC — a real `pnpm run build` shows zero Monaco markers in the initial JS entry chunk and a correctly separately-emitted `editor.main-*.js` chunk (~974KB gzip) plus 4 separate worker chunks. The RUNTIME half (actual worker-instantiation stall, keystroke-to-paint latency, RSS delta, Windows' own documented ~316MB idle-memory headroom risk stacking with Monaco's cost) is untested.
  **Steps to run once a Linux machine with a real WebKitGTK webview (and T30–T34, already landed) is available:** `wails build -platform linux/amd64 -tags webkit2_41`, install, expand a session into the workspace and open a large-ish file in Monaco — watch for worker-load stalls, measure keystroke-to-render latency, and record RSS before/after opening it.
- **react-grid-layout 60 FPS trace under realistic card counts (D24).** **NOT TESTABLE** on this machine for the same reason — no real compositor/paint-timing profiler against a real WebKitGTK (or even a real browser) surface is available under headless `vitest`/happy-dom. What IS verified here (T30, re-confirmed T36): the STRUCTURAL precondition the 60 FPS budget depends on — `LayoutGrid.test.tsx` asserts `react-grid-layout` is wired with `onDragStop`/`onResizeStop` only, `compactType={null}`, `useCSSTransforms` — never a per-frame `onDrag`/`onResize` state commit, confirmed by reading `LayoutGrid.tsx`'s actual prop wiring, not just its test. The actual measured frame rate at a realistic card count (~10–20 cards) remains untested.
  **Steps to run once a real device is available:** drag/resize a dashboard with ~10–20 cards and watch for dropped frames via the browser/webview's own performance profiler if accessible, or a visible-stutter judgment call if not.
- **fsys fd budget — Linux inotify at scale (D23).** **NOT TESTABLE** on this machine — there is no Linux kernel here, and inotify's limits (`fs.inotify.max_user_watches`/`fs.inotify.max_user_instances`) are structurally different from kqueue's (per-file-descriptor budget vs. macOS kqueue's own per-watched-directory-fd model) — nothing on this machine approximates them.
  **Steps to run once a Linux machine is available:** expand enough file-tree nodes in a real repo to approach `internal/fsys`'s `config.MaxWatchedDirs` (2000) and confirm the "live-updates-paused beyond N" degrade message (`FsysChangeDTO.Paused`) appears instead of a crash, an `EMFILE`, or silently-dropped updates; separately check `cat /proc/sys/fs/inotify/max_user_watches` on the target distro against the 2000 constant to see if the OS default itself needs raising for very large monorepos.
- **fsys fd budget — macOS kqueue at scale (D23).** **TESTED FOR REAL at T36**, since kqueue genuinely IS this dev machine. Added `internal/fsys/kqueue_fd_budget_test.go` (`TestRealHardware_KqueueSustainsConfiguredWatchCap`), which bypasses the fake-watcher test double every other test in that package uses and drives a REAL `*fsnotify.Watcher` (real kqueue) to open `config.MaxWatchedDirs` (2000) genuine, distinct, on-disk directory watches, then confirms a live kqueue event actually fires when a file is created inside one of them. Passes in ~0.2s at this machine's default `ulimit -n` (1,048,576). **Caveat (stated in the test's own doc comment):** this proves the cap is sustainable at THIS machine's very high default fd budget — it does NOT simulate a resource-constrained target machine with a materially lower `ulimit -n`, which remains a different, untested scenario. Run `ulimit -n <lower-value>` in the shell that launches `go test` and re-run this specific test if you want to probe that.
- **Real-world <2s session-discovery timing at scale (§15).** `internal/discovery/scanner.go` is structurally O(n) with O(1) known-PID lookups and no sleeps — nothing would blow the budget by construction — but no test asserts a wall-clock bound against dozens/hundreds of real live processes.
  **Steps to run once available:** launch/leave running a large number (dozens+) of real `claude` sessions across terminals, then time how long CMC's own startup scan takes to surface all of them.
- **Full end-to-end GUI click-through (all phases, including Phase 2's §2.11–§2.16 above).** Every item in §2 above was verified at the Go-unit/component-test level, not by literally clicking the built `cmc.app`, because this sandbox has no display. `build/bin/cmc.app` exists, was actually built fresh and launched at T36 (confirmed alive via `ps aux`, no crash reports), but interactive clicking was never possible here.
  **Steps to run once a display is available:** open `cmc.app`, and walk §2.1–§2.16 above literally, step by step, exactly as written.
- **A real tagged release round-trip (install.sh/install.ps1 against a live GitHub Release, §2.8).** No tag has been pushed yet, so this pipeline has never run for real end to end.
  **Steps to run once ready:** push a `v*` tag, watch `.github/workflows/release.yml` go green on all 3 OS jobs in the Actions tab, confirm 3 assets land on the GitHub Release, then run the actual `curl|sh` / `irm|iex` one-liners from a clean machine/VM of each OS and confirm CMC installs and launches.

---

## 4. If something looks broken — where to look first

This codebase's layout (`coding-standards.md` §"Folder / module layout") makes triage predictable — the failure surface tells you which package to open first.

1. **Run the full suite first** (§1 above) — `gofmt -l .`, `go vet ./...`, `golangci-lint run ./...`, `go test ./... -race -count=1`, then frontend `tsc --noEmit` / `pnpm lint` / `pnpm test` / `pnpm run build`. A broken build/lint/test step is almost always faster to fix than a manually-observed symptom is to diagnose blind.
2. **Backend runtime issue** (session won't launch, terminal doesn't show output, discovery doesn't fire, crash reconciliation looks wrong, View/layout doesn't persist): check package-level Go tests for the specific area first — `internal/pty` (PTY I/O), `internal/session` (lifecycle/state machine, `SessionService`), `internal/discovery` (external detection), `internal/reconcile` (startup crash/orphan handling), `internal/store` (persistence/migrations), `internal/view` (Views/Groups persistence — including the restart-integration test), `internal/fsys` (file tree/watch/git-decoration data), `internal/git` (branch/status/diff-stat shell-outs). Each package's own `_test.go` files are the fastest way to isolate whether the bug is in that layer or a layer above it.
3. **IPC/event mismatch** (frontend not updating when the backend clearly did something): grep both sides for the event/constant name — Go event names live in `internal/config`, frontend names in `frontend/src/lib/ipc/events.ts`. This is the single most common "workflow-team" failure mode in this codebase given the dual-toolchain IPC seam (D5).
4. **Frontend rendering/interaction issue**: check the relevant `features/*` component's own `.test.tsx` first (co-located, same directory), then `lib/ipc` for whether the mock/real seam is doing what's expected. Remember `lib/ipc` mocks are load-bearing in every frontend test (coding-standards.md) — a passing component test only proves the component's logic, not the real Wails bridge; if the bug only reproduces in a real running app and not in tests, suspect the IPC boundary itself or `wailsjs/` binding drift (regenerate via `wails generate module` if the `wails` CLI is available — see D14 point 8 / D15 for why hand-authored bindings have drifted before).
5. **Terminal/PTY not surviving an expand/collapse/re-group**: `lib/terminal/terminalHost.ts`'s module-level registry (T32) is the single source of truth for whether a session's xterm/PTY instance is shared correctly — `terminalHost.test.ts`/`useTerminalHostReconciler.test.ts` are the fastest way to isolate a regression there from a symptom in `Workspace.tsx`/`SessionGrid.tsx` that merely consumes it.
6. **Task/agent history for context on a specific area**: `.claude/task-board.md`'s per-task lines and verdict blocks (search for the `T<id>` in question) carry the actual implementation decisions and known gaps for that area — read the relevant task's line and any verdict block above/below it before assuming something is a new bug; it may be a documented, accepted gap (e.g. §3 above, or the N1–N4 follow-ups in T35's Phase 2 review verdict).
7. **Logs**: `.claude/logs/tester.md` (this file's own history — prior verdicts + exact repro/evidence), `.claude/logs/reviewer.md`, `.claude/logs/senior-dev.md` per area. These are the team's shared memory of what was actually checked and how, not just what shipped.
