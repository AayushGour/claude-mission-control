# CMC Technical Risk Register

Owner: product-engineer (feasibility/spike domain). This is **not** the architecture overview (`.claude/project-context.md` §Architecture) and **not** the project status/changelog (`docs/PROJECT_STATUS.md`) — it exists so nothing here gets duplicated. This document answers one question per entry: **what could break, how do we know (or not know) it won't, and what happens if it does.**

Source material: `Project Plan.md` §22 (D1–D4), `.claude/project-context.md` Decisions D3/D13/D22/D23/D24/D25/D26/D28, `.claude/task-board.md` T17/T21/T23 verdicts, `.claude/logs/senior-dev.md` (T24/T26/T27).

Every entry below was either (a) benchmarked/measured by someone (cited), or (b) a reasoned GO verdict from a spike that explicitly has **not** been run against real target hardware yet. Both kinds are marked plainly — do not read a "GO" verdict as "verified."

Status legend: **RESOLVED** (closed, evidence exists) · **MITIGATED** (a real design/fallback exists, but the underlying condition isn't eliminated) · **OPEN** (unverified, no real-hardware evidence either way).

---

## R1 — Windows idle memory budget (~316MB for an *empty* scaffold)

**What it is:** Independent benchmarks (cited in `Project Plan.md` §22 D3) measured ~316MB idle RSS for a bare, empty Wails v2 scaffold on Windows — before a single line of CMC's own application code (SQLite, session registry, PTYs, xterm instances, TanStack Query cache) is loaded. The SRS's own §15 performance budget is **<300MB**. This means the budget is already blown by the platform itself, before CMC adds anything.

**Current status: OPEN.** This is the single most concrete, already-quantified risk in the project — it's not a hypothesis, it's a number, and it's already over budget. T17 (Phase 1 tester) explicitly attempted and could not test this: "not testable on this macOS dev machine... this is a Windows-measured risk (D3, ~316MB for an empty scaffold) with no meaningful way to reproduce here." No CMC build has ever been run on real Windows hardware or a Windows CI runner (T18's Windows release job has been read/linted, never executed — see R9).

**What would need to happen to close it out:** A real Windows machine or GitHub Actions `windows-latest` runner, running the actual packaged `cmc-amd64-installer.exe` build, with RSS measured via Task Manager/`Get-Process` (a) at idle immediately after launch, (b) with a realistic session count (multiple PTYs + cards), and (c) across a sleep/wake cycle (see R7 — related but distinct). If app-code RSS pushes materially past the ~316MB scaffold floor, this needs an explicit decision: relax the §15 budget, or invest in a real mitigation (harder card/xterm virtualization, capping concurrent live PTYs, lazy-disposing off-screen terminal buffers more aggressively than the existing 2000-line scrollback cap).

**Blast radius if it goes wrong:** High, and highly visible — this is the kind of thing a user sees in Task Manager within the first five minutes and forms a permanent opinion about ("this Electron-alternative app uses as much RAM as Electron"). Hard to recover from post-release: if the root cause turns out to be structural (e.g. WebView2's own footprint, not something CMC's code controls), the fix is either accepting a revised budget publicly or a genuine architecture change, not a patch. This is a **release-blocking unknown**, not a nice-to-have measurement.

---

## R2 — Linux WebKitGTK build/runtime quirks

**What it is:** Two related but distinct risks: (a) the `webkit2gtk-4.0` package is gone on Ubuntu 24.04+/Fedora 40+/Debian 13 — Wails must be built with `-tags webkit2_41` (`Project Plan.md` §22 D3); (b) WebKitGTK as a rendering engine has "multiply-documented DOM-heavy performance issues (drag-select freezes, stale repaints, GPU-compositing artifacts) shared across the whole WebKitGTK-based webview family" (D3) — a general class-of-issue risk, not one specific bug.

**Current status:**
- Build-flag requirement (a): **RESOLVED at the CI level.** T18's release workflow builds with `-tags webkit2_41` on `ubuntu-22.04`, and `actionlint`/YAML validation pass. But the Linux job in `.github/workflows/release.yml` has **never actually executed** — no tag has been pushed (see R9) — so "the build compiles with the right flag" is confirmed by static analysis + template-reading, not a real Linux build/run.
- General rendering-class risk (b): **OPEN, still theoretical for CMC specifically.** Nothing in the codebase has ever rendered on a real WebKitGTK surface. The dashboard grid (many cards, drag/resize — R4) and the Expanded Workspace (Monaco — R3) are exactly the kind of DOM-heavy, GPU-composited surfaces this class of bug tends to hit, but there's no CMC-specific data point yet either way.

**What would need to happen to close it out:** A real Linux desktop (or a CI VM with an actual display, not headless/Xvfb-only — compositing/GPU artifact bugs specifically don't reproduce reliably headless) running the packaged AppImage interactively: launch, populate a realistic number of session cards, drag/resize, open a workspace, type in Monaco.

**Blast radius if it goes wrong:** Medium-high. Linux is one of three explicitly supported target platforms (§16 platform parity). A WebKitGTK-specific rendering failure would be platform-scoped (macOS/Windows unaffected) but could make CMC unusable specifically for Linux users while looking fine everywhere else in demos/dev — the worst kind of bug to catch late because it's invisible until someone actually runs it there. Recoverable via the fallback libraries already identified for the two highest-risk surfaces (R3, R4), but only if someone actually executes the fallback trigger, which requires first noticing the problem on real hardware.

---

## R3 — Monaco worker loading + typing latency on real Linux/WebKitGTK (D22)

**What it is:** The Expanded Workspace's code editor (Phase 2, story 7) is Monaco. D3 flagged Monaco+WebKitGTK explicitly as needing an early rendering spike before committing to it in the design.

**Current status: MITIGATED (spike GO verdict), but the verdict itself is reasoned, not measured on target hardware.** T23's spike (`.claude/project-context.md` D22) verified, on this **macOS dev machine only**: Vite 7 auto-emits Monaco's worker chunks with zero manual config (94 chunks incl. 4 real worker files, measured empirically), and Wails v2 serves the frontend via the `wails://` scheme / embedded AssetServer, not `file://` — which sidesteps Monaco's one documented hard blocker (HTML5 forbids Workers from `file://`). This is a sound engineering argument, but it is an argument, not a WebKitGTK measurement. The T23 spike log says as much directly: "WebKitGTK rendering/FPS/memory itself NOT verifiable on this macOS sandbox."

**The explicit fallback trigger** (D22, verbatim): switch to CodeMirror 6 "ONLY if the T36 real-hardware check shows Worker creation genuinely fails / silently main-thread-falls-back on WebKitGTK, or typing latency/memory on WebKitGTK is unacceptable per §15." **Has this trigger condition ever been tested? No.** T36 (Phase 2 tester validation, which is explicitly scoped to include "execute the D22/D23/D24 real-Linux/WebKitGTK hardware gaps") is still `status:todo` on the task board, and T34 (the Monaco panel itself) hasn't been built yet either. This is 100% theoretical as of today — there is no data point, positive or negative, from any real WebKitGTK surface.

**What would need to happen to close it out:** T34 built, then T36 executed on real Linux/WebKitGTK hardware measuring exactly the three things D22 already named: (1) does the Worker actually instantiate under `wails://` on WebKitGTK, (2) keystroke-to-render typing latency, (3) RSS delta immediately after first workspace expand (this also feeds directly into R1's Windows headroom number).

**Blast radius if it goes wrong:** Medium. Scoped to one feature (Expanded Workspace editing) in a phase that hasn't shipped yet, not a Phase 1 release blocker. But D22 itself is explicit that the fallback "is a real UX tradeoff — loses the VS Code chrome design.md §5 invokes — flagged, not a drop-in swap," so discovering this late costs real rework, not just a config flip. Would block Phase 2 close-out (T35 reviewer / T36 tester) if it fails.

---

## R4 — react-grid-layout 60fps under realistic card counts on real hardware (D24)

**What it is:** §15 requires 60fps drag/resize; design.md §6 mandates a transform-based, commit-on-drag-end pattern for the dashboard's layout engine (story 8).

**Current status: MITIGATED (spike GO verdict), same caveat as R3 — reasoned, not measured.** T23's spike confirmed `react-grid-layout`'s `useCSSTransforms` defaults to `true` (GPU-compositable `transform`) and that it already commits the layout array to persistence only on `onDragStop`/`onResizeStop` while per-move updates are visual-only — i.e., design §6's required pattern is the library's out-of-the-box behavior, confirmed by reading the library's actual behavior (deepwiki-cross-checked), not by running it. **Has the fallback trigger been tested? No.** The explicit fallback trigger is "switch ONLY on measured dropped frames on real WebKitGTK" — no frames have ever been measured on any real WebKitGTK (or Windows) hardware, because T30 (the layout-engine feature itself) is still `status:todo`, let alone T36's FPS trace.

**What would need to happen to close it out:** T30 built, then T36's FPS trace during drag/resize at a realistic card count (design's own bar: 320px-min cards, enough to fill a monitor) on real WebKitGTK and Windows/WebView2 hardware.

**Blast radius if it goes wrong:** Medium. Dashboard drag/resize is core, everyday-use UX (not an edge feature) and §15 names 60fps explicitly as an acceptance bar — dropped frames during drag are highly visible/janky in a way users will notice immediately, unlike a background memory number. A library-level fallback (`dnd-kit` + manual grid math) is already identified, but D24 is explicit that grid math becomes CMC's own code at that point — real, not free, engineering cost if triggered.

---

## R5 — fsys watch-cap / fd budget on Linux inotify + macOS kqueue at real scale (D23)

**What it is:** The Expanded Workspace's file explorer (Phase 2, story 6) needs live file-tree updates via `fsnotify`, which is not natively recursive and is backed by a genuinely limited OS resource (inotify instances/watches on Linux, one fd *per watched file* — not per directory — on macOS kqueue, which D23 calls out as "a much tighter ceiling than Linux inotify").

**Current status: MITIGATED by design, unverified at scale.** T26 (`internal/fsys`, D28) implemented every piece of the D23 design: one shared `fsnotify.Watcher` app-wide, lazy-watch (only on user-expand, never an eager tree walk), a `MaxWatchedDirs=2000` cap enforced via LRU eviction with a graceful "paused beyond N" degrade (not a crash), and 150–300ms debounce/coalescing. This is real, tested code — but **every one of T26's 39 tests uses a boundary-interface fake, and zero tests touch a real filesystem or a real fsnotify handle** (confirmed by reading `internal/fsys`'s test files directly, not taking the log's word for it). D23 itself flagged that "the macOS half is verifiable in-sandbox and should be spiked by T26's builder" — that spike was not done; only the design/degrade-path was implemented.

**What would need to happen to close it out:** An actual fd-consumption measurement against a real, large repo (not a fixture) on both Linux inotify and macOS kqueue, to confirm the `MaxWatchedDirs=2000` constant is actually a safe number under kqueue's tighter per-file-fd model — not just "tunable" in theory. The macOS half of this is achievable without new hardware (any dev machine); the Linux half needs a real Linux box.

**Blast radius if it goes wrong:** Medium. The cap being wrong for kqueue specifically could mean a large-monorepo macOS user exhausts real OS fd limits before CMC's own cap kicks in, which would manifest as OS-level fd-exhaustion errors (potentially affecting other parts of the app, since it's one shared machine resource) rather than CMC's own clean "paused" UI state. The graceful-degrade path limits worst-case blast radius somewhat (it's not designed to crash), but that degrade path itself has never been exercised against a real watcher under real load.

---

## R6 — go-pty Windows child-process cleanup bug + no-SIGWINCH resize (D3, D13)

**What it is:** Two related upstream limitations in `aymanbagabas/go-pty`, inherited by CMC, not caused by CMC: (a) an open bug where child processes spawned under the PTY don't reliably close when the parent is canceled/closed on Windows (no ConPTY-level guarantee); (b) no SIGWINCH equivalent on Windows, so terminal resize must be polled from the frontend rather than signaled.

**Current status: MITIGATED, not resolved — by design, since it can't be resolved by CMC.** `internal/pty` (D13) does track the child PID and best-effort-kills it on `Close()`, but this is documented inline as "a mitigation only — not a claimed fix for the known upstream go-pty/ConPTY bug"; a more invasive fix (manual process-tree walk / Windows Job Objects) was deliberately not attempted per the task brief. Resize is implemented as an explicit polled method call (never a signal handler), which correctly works around (b) rather than trying to fix it.

**What would need to happen to close it out:** This can never be fully "closed" by CMC alone — it's an upstream library limitation. What CMC *can* close: real-Windows verification that the best-effort child-kill mitigation actually cleans up realistic process trees `claude` itself might spawn (e.g. if Claude Code shells out to `npm`/`git`/other tooling mid-session, does killing the tracked top-level PID leave those running?). This has never been tested — no Windows hardware has run a real `claude` session under CMC's PTY yet.

**Blast radius if it goes wrong:** Medium. Not a data-loss or crash risk — the failure mode is orphaned/zombie processes surviving a session `Close()` on Windows, silently consuming CPU/memory over time. Particularly relevant because CMC is explicitly designed as a long-running background app (compounds with R1/R7): a slow resource leak from orphaned children is the kind of thing that only shows up after hours of real use, exactly the scenario this project has the least real-hardware coverage of. Recovery requires the user to notice and manually kill processes via Task Manager — annoying, not catastrophic, but erodes trust in "CMC accurately reflects session state."

---

## R7 — Sustained/sleep-wake memory growth (Windows, long-running background app)

**What it is:** Distinct from R1's *idle baseline* number: D3 separately cites "multiple open Wails issues report[ing] unresolved memory growth (200MB→1.3GB overnight)" specifically across sleep/wake cycles — a growth-over-time leak pattern, not a one-time-too-high floor. This matters more for CMC than for a typical Wails app because CMC is explicitly designed to be left running in the background for extended periods (the whole point is "never lose track of a session").

**Current status: OPEN.** T17 (Phase 1 tester) attempted this exact test and explicitly could not run it: "not testable on this macOS dev machine as anticipated; this is a Windows-measured risk... with no meaningful way to reproduce here; no fake measurement attempted." It's carried forward as an explicit Phase 5 hardening item on the task board ("sustained-memory budgeting under long background runs (D3 overnight-growth risk)"), meaning the team has already acknowledged this needs its own dedicated real-hardware pass, separate from a quick idle-RSS check.

**What would need to happen to close it out:** A genuine multi-hour-to-overnight run on real Windows hardware, including at least one real sleep/wake cycle, with RSS sampled over time (not just at start and end) to distinguish "grows then plateaus" from "grows unbounded."

**Blast radius if it goes wrong:** High, same class as R1 but arguably worse because it's a silent, delayed failure mode — a quick smoke test or demo will never catch it, only real sustained use will, meaning it could ship undetected and surface as a wave of "CMC ate all my RAM overnight" reports post-release, directly undermining the core value proposition of a background session-tracking tool.

---

## R8 — No real end-to-end GUI testing has happened on *any* platform yet

**What it is:** Not one of the 7 requested items explicitly, but surfaced directly by T17's own testing notes and worth naming plainly because it's the precondition for verifying most of the risks above: as of today, `build/bin/cmc.app` (macOS) exists and is a valid, buildable Mach-O bundle, but per T17's own words it "wasn't launched interactively" — no one has clicked through the actual running app, on any of the three target OSes, at any point in this project. All Phase 1 verification (launch flow, external-session badge, terminal parity, discovery timing) was done at the Go/component/unit-test level, which is real and valuable, but is explicitly *not* the same as a human or scripted UI driver exercising the real Wails window.

**Current status: OPEN.**

**What would need to happen to close it out:** At minimum one real interactive session per target OS — launch the packaged binary, click through the launch flow, verify terminal I/O with a live `claude` process, resize/drag, before any "v1" claim is made publicly. This is also the only way several of the above (R2, R3, R4, R6) can move from "reasoned GO" to "verified."

**Blast radius if it goes wrong:** High in the sense that it's not really a single risk — it's the reason R1–R7 all still say "OPEN" or "MITIGATED, unverified." Shipping without ever having interactively run the app is the highest-leverage single gap to close.

---

## R9 — Release CI pipeline has never executed end-to-end (no tag ever pushed)

**What it is:** `.github/workflows/release.yml` (T18) builds macOS/Windows/Linux artifacts and publishes them; `install.sh`/`install.ps1` (T19) fetch those exact artifact names. Per explicit instruction during T18/T19, no tag was ever pushed, so **the entire pipeline has been validated by static analysis only** (`actionlint`, YAML parsing, reading Wails' own templates) — plus two commands re-run for real on the local macOS dev machine (`wails build -platform darwin/universal`, the `hdiutil` `.dmg` step). The Windows NSIS packaging and Linux AppImage packaging steps have never actually executed on their respective runners.

**Current status: OPEN, with one confirmed near-miss.** A real bug (B1: a glob-vs-`mv` collision in the Linux AppImage step that would have broken every Linux release and made `install.sh`'s Linux path 404) was found and fixed during T21's review, but only because the reviewer traced the shell logic by hand — it was explicitly *not* caught by any of the linters, because it's a runtime glob-expansion bug, not a syntax error. This is direct evidence that "lint-clean" is not the same as "will actually work," and there's no reason to assume the Windows/Linux jobs don't have a second B1-shaped bug still latent, since neither has ever run.

**What would need to happen to close it out:** Push one real test tag (e.g. `v0.1.0-rc1`) and watch all three platform jobs + the publish job actually run and produce working, installable artifacts, then run `install.sh`/`install.ps1` against that real release.

**Blast radius if it goes wrong:** High but narrow — if it fails, there is no v1 release at all (the distribution mechanism *is* the release), but it's also the cheapest risk on this list to close (one tag push) and fails loudly/immediately rather than silently, unlike R1/R7.

---

## R10 — macOS distribution ships unsigned/un-notarized (no Apple Developer secrets configured)

**What it is:** T18's macOS signing/notarization path is fully wired but gated behind 5 GitHub Secrets that don't exist in this environment yet. Until they're added, every `.dmg` CMC produces is unsigned, and `install.sh` best-effort strips the `com.apple.quarantine` xattr as a workaround so Gatekeeper doesn't block the freshly-installed app outright.

**Current status: MITIGATED (documented, functional workaround exists), acceptable gap for now.**

**What would need to happen to close it out:** An Apple Developer account + the 5 secrets (`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`) — a business/account decision, not an engineering one; the pipeline needs zero code changes once they exist.

**Blast radius if it goes wrong:** Low-medium. Worst case is a rougher first-run experience (Gatekeeper friction for any user whose quarantine-strip step fails for some reason) — not a functional break, and self-resolves the moment secrets are added.

---

## Prioritized punch list

**Should block a real v1 release:**
1. **R9 — Push a real release tag and verify the CI pipeline end-to-end.** Cheapest to close, and nothing else can ship without it working. Do this first; it may also surface Windows/Linux-specific build issues that inform R1/R2's real-hardware passes.
2. **R8 — At least one real interactive run per OS.** Everything else on this list is unverifiable without this.
3. **R1 — Windows idle memory measurement against a real build.** Already quantified as over-budget at the scaffold level; needs a real number with CMC's own code included before anyone can claim the §15 budget is met.
4. **R7 — Windows sustained/sleep-wake memory test.** Same family as R1, but specifically the failure mode most likely to go undetected until after release; the team already flagged it for Phase 5, but it should happen before a public v1 claim, not after.

**Acceptable known-gaps to ship with and monitor (revisit once real hardware access exists, don't let them block Phase 2/3 progress):**
- R2 — Linux WebKitGTK general rendering-class risk (build succeeds; no CMC-specific failure observed yet — monitor once R8 happens on Linux).
- R3 — Monaco on WebKitGTK (Phase 2 feature, not built yet; GO verdict is well-reasoned with a real fallback; close out via T36 when Phase 2 reaches that point, not before).
- R4 — react-grid-layout FPS (same shape as R3 — Phase 2, not built, reasoned GO, real fallback, close via T36).
- R5 — fsys fd budget at scale (safe graceful-degrade path already implemented; the cap number itself just needs eventual real-scale confirmation, not a blocker since it fails soft not hard).
- R6 — go-pty Windows upstream bugs (not CMC's bug to fix; best-effort mitigation exists; monitor for real resource-leak reports once R8/R1 testing happens on Windows).
- R10 — Unsigned macOS distribution (functional workaround exists; closing it is an account/business action, not engineering work).
