# Claude Mission Control (CMC)
 ## Software Requirements Specification (SRS) / Statement of Work (SOW)

**Version:** 1.0 (Initial Specification) 
 **Status:** Draft 
 **Project Type:** Cross-platform Desktop Application 
 **Target Platforms:** macOS, Windows, Linux

---

# 1. Vision

Claude Mission Control (CMC) is a cross-platform desktop application that provides a unified control center for managing Claude Code sessions running across multiple folders, repositories, and Claude profiles.

Rather than replacing Claude Code, CMC augments it by providing an operational layer that enables developers to launch, organize, monitor, interact with, and manage multiple concurrent Claude Code sessions from a single interface.

The goal is to eliminate the need to manage dozens of terminal windows while preserving the native Claude Code experience.

---

# 2. Vision Statement

> **Claude Mission Control is to Claude Code what VS Code is to terminal-based development.**

Claude Code remains the execution engine.

Mission Control becomes the operating system around it.

The application should feel like a natural extension of Claude Code rather than a separate tool.

---

# 3. Problem Statement

Developers frequently run multiple Claude Code sessions simultaneously across various repositories.

Current workflow challenges include:

- Losing track of active Claude sessions.
 - Confusion about which terminal belongs to which task.
 - Switching constantly between terminal windows.
 - No centralized management for multiple Claude profiles.
 - No global visibility into running sessions.
 - No notifications when sessions require user input.
 - No unified history across repositories.
 - Difficulty organizing work by projects rather than terminals.
 - Limited awareness of context usage.
 - No way to manage Claude Code like a workspace.

Claude Mission Control addresses these challenges by introducing a centralized, interactive workspace specifically designed for Claude Code.

---

# 4. Product Goals

The application should allow users to:

- View every Claude Code session running on the machine.
 - Launch new Claude Code sessions.
 - Interact with sessions without leaving the application.
 - Organize sessions into customizable workspaces.
 - Monitor session activity and health.
 - Receive actionable notifications.
 - Track history across all repositories and profiles.
 - Manage multiple Claude profiles simultaneously.
 - Browse and edit project files without opening another editor.
 - Reduce cognitive load when managing many AI coding agents.

---

# 5. Product Philosophy

CMC should never replace Claude Code.

Instead, it should:

- Launch Claude Code.
 - Organize Claude Code.
 - Monitor Claude Code.
 - Enhance Claude Code.
 - Preserve Claude Code behavior.

Every Claude interaction should behave exactly as if it were executed directly in a terminal.

---

# 6. Target Users

Primary audience:

- Heavy Claude Code users
 - AI-assisted software developers
 - Engineers managing multiple repositories
 - Developers using multiple Claude accounts/profiles
 - Power users running concurrent AI workflows

---

# 7. High-Level Architecture

Although internally separated into frontend and backend components, Claude Mission Control is distributed as **a single installable desktop application**.

```text
 ┌────────────────────────────────────────────────────┐
 │ Claude Mission Control │
 │ │
 │ ┌────────────────────────────┐ │
 │ │ React UI │ │
 │ └─────────────┬──────────────┘ │
 │ │ │
 │ Internal IPC / WebSocket │
 │ │ │
 │ ┌─────────────▼──────────────┐ │
 │ │ Mission Control Engine │ │
 │ │ │ │
 │ │ • Session Discovery │ │
 │ │ • PTY Manager │ │
 │ │ • Filesystem │ │
 │ │ • Notifications │ │
 │ │ • Process Manager │ │
 │ │ • SQLite │ │
 │ └─────────────┬──────────────┘ │
 └────────────────┼───────────────────────────────────┘
 │
 ─────────────────┼───────────────────────────────────
 │
 Operating System

 Claude Code Sessions
 PTYs
 Filesystem
 Git
 ```

The user installs a single application.

No external services should be required.

---

# 8. Packaging

The application shall be distributed as a native desktop application.

Recommended technology stack:

Frontend

- React
 - TypeScript
 - Tailwind CSS

Runtime

- **Wails v2** — locked decision, see Architecture Decision Log (§22, D1). Tauri + Go sidecar and Electron were evaluated and rejected.

Backend

- Go

The frontend and backend are bundled together into a single application.

Users should never need to manually start a local server.

Distribution (v1): a single, self-detecting install command per OS family, hosted on GitHub Releases — `curl -fsSL <url>/install.sh | sh` for macOS/Linux (detects OS + arch, fetches the right artifact), `irm <url>/install.ps1 | iex` for Windows. No Homebrew Cask / winget / Scoop submission required for v1 — those are future-roadmap distribution channels, not the primary v1 install path. See §22 D4 and §10.16.

---

# 9. Core Domain Model

## 9.1 Claude Profile

Represents one Claude configuration.

Examples

```
 ~/.claude

~/.claude-work

~/.claude-personal

~/.claude-company
 ```

Properties

- Profile Name
 - Configuration Path
 - Authentication Status
 - Usage Limits
 - Reset Time
 - Active Sessions

---

## 9.2 Session

A Session represents exactly one Claude Code conversation.

A session is unique.

Multiple UI views reference the same underlying session.

Properties

- Session ID
 - Conversation Title
 - Folder Path
 - Repository
 - Claude Profile
 - Launch Time
 - Active Duration
 - PID
 - PTY
 - Current Status
 - Context Usage
 - Branch
 - Notification State

---

## 9.3 View

A View is a user-defined dashboard.

Examples

- All Sessions
 - Backend
 - Frontend
 - Infrastructure
 - Personal
 - Work
 - Needs Input
 - Today

Each View owns:

- Layout
 - Groups
 - Filters
 - Sorting
 - Visibility

---

## 9.4 Group

Logical organization inside a View.

Default grouping:

- Folder

Users may create custom groups.

Examples

- Urgent
 - Research
 - Refactoring
 - Release
 - Client A

Groups only organize sessions visually.

---

## 9.5 Workspace

A Workspace is the complete application state.

Includes:

- Views
 - Layouts
 - Groups
 - History
 - Settings
 - Recent Projects

---

## 9.6 History

Persistent archive of completed sessions.

Searchable.

Filterable.

Never tied to a specific View.

---

# 10. Functional Requirements

## 10.1 Session Discovery

The application shall automatically detect:

- Newly launched Claude sessions
 - Externally launched sessions
 - Closed sessions
 - Crashed sessions

Externally launched sessions should automatically appear with a badge:

> Just Launched

---

## 10.2 Session Launching

Flow:

```
 New Session

↓

Choose Folder

↓

Choose Claude Profile

↓

Launch Claude Code

↓

Create PTY

↓

Automatically appear in current View
 ```

No external terminal window should appear unless configured.

---

## 10.3 Embedded Terminal

Every session card contains a fully interactive terminal.

Requirements:

- Real PTY
 - Keyboard input
 - Mouse support
 - ANSI colors
 - Copy / Paste
 - Resize
 - Scrollback
 - Native Claude behavior

The terminal must behave identically to the system terminal.

---

## 10.4 Session Card

Each card shall display:

- Conversation Title
 - Folder Path
 - Claude Profile
 - Context Usage
 - Launch Timestamp
 - Active Duration
 - Status
 - Current Branch
 - Embedded Terminal
 - Notification Indicators

---

## 10.5 Expanded Workspace

Each session card includes an Expand button.

Expanding opens a workspace similar to VS Code.

Contains:

- File Explorer
 - Editor
 - Terminal
 - Git Information
 - Session Metadata

The expanded workspace should feel like a lightweight IDE.

---

## 10.6 File Explorer

The explorer shall display the complete directory tree of the session's working directory.

Capabilities:

- Expand folders
 - Collapse folders
 - File icons
 - Git decorations
 - Search

---

## 10.7 Editor

Editor should resemble VS Code.

Capabilities:

- Syntax Highlighting
 - Tabs
 - Line Numbers
 - Search
 - Find/Replace
 - Multiple Open Files
 - Diff View (Future)

Changes should immediately update files on disk.

---

## 10.8 Layout Engine

Dashboard supports:

- Drag Cards
 - Resize Cards
 - Pin Cards
 - Collapse Groups
 - Reorder Groups

Layouts persist per View.

---

## 10.9 Views

Views are user-defined dashboards.

Each View owns:

- Groups
 - Layout
 - Filters
 - Sorting

Users may create unlimited Views.

---

## 10.10 Groups

Default grouping:

- Folder

Additional grouping options:

- Repository
 - Claude Profile
 - Branch
 - Status
 - Custom

---

## 10.11 Profiles

Automatically discover all Claude profiles.

Header displays:

- Profile Name
 - Usage
 - Limits
 - Reset Time
 - Active Sessions

---

## 10.12 Notifications

Trigger notifications when:

- Claude requests input
 - Claude finishes execution
 - Session crashes
 - Context nearly exhausted
 - Profile nearing limits

Notification methods:

- Native Desktop Notification
 - Sound
 - Badge
 - Card Highlight

---

## 10.13 Context Tracking

Display:

Current Context

Maximum Context

Percentage Used

Visual Indicator:

Green → Yellow → Orange → Red

---

## 10.14 History

Global searchable history.

Stores:

- Conversation Title
 - Folder
 - Repository
 - Profile
 - Launch Time
 - End Time
 - Duration
 - Status

---

## 10.15 Search

Global search across:

- Conversation Titles
 - Folders
 - Repositories
 - Profiles
 - History

---

## 10.16 Update Checking & Installation

The application shall check GitHub Releases for a newer version on startup (throttled — e.g. once per day) and surface a non-blocking notification when an update is available, consistent with the §10.12 notification pattern.

Update delivery for v1: the same single cross-platform install script used for first install (see §8) doubles as the update mechanism — the notification directs the user to re-run the one-line install command, which detects the currently-installed version and replaces it. No silent background self-replacing binary in v1: Wails has no built-in updater, and native per-OS auto-update frameworks (Sparkle on macOS, Squirrel/MSI delta updates on Windows) are out of scope for v1. See §22 D4.

---

# 11. User Interface

The visual language should closely resemble Claude's official interface.

Characteristics:

- Warm neutral palette
 - Soft rounded corners
 - Minimalistic layout
 - Dense information presentation
 - Smooth animations
 - Consistent spacing

The application should immediately feel familiar to Claude users.

---

# 12. Primary Layout

```
 ┌──────────────────────────────────────────────────────────────┐
 │ Profiles / Limits / Reset Times │
 ├──────────────────────────────────────────────────────────────┤
 │ Sidebar │ Dashboard │
 │ │ │
 │ Views │ Session Grid │
 │ History │ │
 │ Notifications │ │
 │ Settings │ │
 │ │ │
 ├──────────────────────────────────────────────────────────────┤
 │ Status Bar Ready │
 └──────────────────────────────────────────────────────────────┘
 ```

---

# 13. Expanded Session Workspace

```
 ┌──────────────────────────────────────────────────────────────┐
 │ Conversation Title │
 │ Folder Path │
 ├──────────────┬───────────────────────────────────────────────┤
 │ Explorer │ Editor │
 │ │ │
 │ │ │
 ├──────────────┴───────────────────────────────────────────────┤
 │ Terminal │
 ├──────────────────────────────────────────────────────────────┤
 │ Metadata / Git / Context Usage │
 └──────────────────────────────────────────────────────────────┘
 ```

---

# 14. Persistence

Persist:

- Views
 - Groups
 - Layouts
 - Window State
 - History
 - Notifications
 - Recent Projects
 - User Preferences

All data should survive restarts.

---

# 15. Performance Requirements

Startup

< 2 seconds

Memory

< 300 MB

Terminal Latency

Near Native

Session Discovery

< 2 seconds

Smooth drag-and-drop interactions

60 FPS target

---

# 16. Cross Platform

Supported:

- macOS
 - Windows
 - Linux

Behavior should remain consistent across platforms.

---

# 17. Recommended Technology Stack

## Frontend

- React
 - TypeScript
 - Tailwind CSS
 - TanStack Query
 - Zustand
 - React Grid Layout
 - xterm.js
 - Monaco Editor

---

## Desktop Runtime

Locked:

- **Wails v2** — native OS webview (WebView2 / WKWebView / WebKitGTK), no bundled Chromium, single Go+JS toolchain. See Architecture Decision Log (§22, D1) for the evaluation against Tauri + Go sidecar, Electron, and a Node all-in-one alternative.

Rejected:

- Tauri + Go sidecar (3 toolchains, IPC hop, no compensating advantage)
 - Electron (blows the §15 memory budget, drops Go as backend language)

---

## Backend Engine

Preferred:

- Go

Responsibilities and chosen libraries:

- PTY Management — `aymanbagabas/go-pty` (cross-platform, includes Windows ConPTY)
 - Session Discovery
 - Filesystem — `fsnotify` (not natively recursive; walk + `Add()` each subdirectory)
 - Notifications — `gen2brain/beeep`, wrapped in a goroutine + timeout
 - Git — shell out to system `git` CLI via `os/exec` (not `go-git`)
 - SQLite — `modernc.org/sqlite` (pure-Go, avoids cgo cross-compile pain)
 - IPC

---

## Storage

SQLite

Stores:

- History
 - Views
 - Layouts
 - Preferences
 - Workspace State

---

# 18. Non-Functional Requirements

- Offline-first
 - Local-first
 - No cloud dependency
 - Secure local communication
 - Keyboard-first navigation
 - Fast startup
 - Native terminal behavior
 - Automatic recovery after crashes
 - Minimal resource usage

---

# 19. Future Roadmap (Out of Scope for v1)

Potential future enhancements:

- Remote machine support
 - Multi-device synchronization
 - Team collaboration
 - Shared workspaces
 - Plugin ecosystem
 - Session snapshots
 - Timeline playback
 - AI-generated session summaries
 - Cross-session semantic search
 - Command Palette
 - GitHub integration
 - Pull Request awareness
 - Resource monitoring dashboards
 - Mobile companion application
 - Automation rules and workflows

---

# 20. Success Criteria

The application will be considered successful if a developer can:

- Manage dozens of Claude Code sessions without opening multiple terminal windows.
 - Understand the state of every running session at a glance.
 - Receive immediate feedback when a session requires attention.
 - Launch and interact with Claude Code entirely from within the application.
 - Browse project files and edit code without switching to another editor.
 - Organize work into reusable views and layouts.
 - Seamlessly manage multiple Claude profiles from one interface.
 - Resume work quickly after restarting the application.

---

# 21. Guiding Principle

> **Claude Mission Control should become the default workspace for Claude Code power users.**

Every feature should answer one question:

**"Does this reduce the mental overhead of managing multiple AI coding sessions while preserving the native Claude Code experience?"**

If the answer is yes, it belongs in Mission Control.

---

# 22. Architecture Decision Log

Append-only. Only decisions that constrain future work go here.

## D1 — Runtime: Wails v2  (2026-07-16)

**Decision:** Wails v2 + Go backend, native OS webview. Not v3 (alpha, no stable date committed).

**Why:** A multi-agent research pass evaluated three candidate stacks across usability, feasibility, stability, cross-platform portability, resource consumption, webview/Monaco rendering, and library ecosystem/stability:

- **Tauri + Go sidecar** (as originally specified in §8/§17 v1) — rejected. Tauri's native backend is Rust; pairing with Go means running Go as a separate process behind an IPC hop just to host the shell. Three toolchains (Rust + Go + JS) with no advantage over the alternatives below.
- **Electron + Node/node-pty** — rejected. `node-pty` itself is excellent (Microsoft-maintained, same engine as VS Code's integrated terminal), but bundling Chromium+Node makes the SRS's own §15 memory budget (<300MB) hard to hit out of the box, and it drops Go as the backend language entirely.
- **Node all-in-one** (`@nativewindow/webview` + `node-pty`, single process) — rejected. Best theoretical latency (in-process PTY, no IPC hop) and the strongest PTY library of any option, but the webview binding itself was, at time of research, a 4-star / single-maintainer / beta-labeled package (~20 downloads/week, no release in 3+ months) — a foundational single-point-of-failure risk that isn't something you can engineer around.
- **Wails v2 + `go-pty`** — chosen. Keeps Go as the sole backend language end-to-end (matches the SRS's own architecture diagram, §7), single build toolchain besides frontend JS, native webview (no Chromium), smallest binaries of any option evaluated (8–11MB). Known issues (Linux WebKitGTK build-flag requirement, Windows idle-memory headroom, a couple of library gaps) are individually small, documented, and workaroundable — unlike the Node option's foundational risk.

**Alt rejected:** see above.

**Impact:** Locks Go as the only backend language, native-webview architecture (not Chromium-based), and a two-toolchain build (Go + JS, no Rust). Frontend stack (React/TS/Tailwind/xterm.js/Monaco, §17) is unaffected — it runs inside the native webview identically regardless of which of the three options was chosen.

**Files:** §8 (Packaging), §17 (Recommended Technology Stack).

## D2 — Backend library choices  (2026-07-16)

**Decision:**

| Concern | Chosen | Rejected | Why |
|---|---|---|---|
| PTY | `aymanbagabas/go-pty` | `creack/pty` | creack/pty has no Windows ConPTY support at all — disqualifying for a Windows-inclusive terminal feature. |
| SQLite | `modernc.org/sqlite` (pure-Go) | `mattn/go-sqlite3` (cgo) | Avoids a decade-long history of cgo cross-compile pain across the 3 target platforms. ~1.1–2.5x slower under write contention, acceptable for a single-user desktop app. |
| Git | Shell out to system `git` CLI via `os/exec` | `go-git` | go-git uses ~17x more memory than the CLI on large repos, is explicitly not thread-safe, and has buggy sparse-checkout/shallow-clone support. |
| Filesystem watch | `fsnotify` | — | Industry-standard; note it is **not** natively recursive — must manually walk and `Add()` every subdirectory. |
| Notifications | `gen2brain/beeep` | `martinlindhe/notify` (abandoned), `go-toast/toast` (stale, Windows-only) | Only actively maintained cross-platform option; has an open Linux hang bug on some distros, so wrap calls in a goroutine + timeout. |

**Impact:** These are the concrete implementations behind §17's "Backend Engine → Responsibilities" list.

**Files:** §17 (Recommended Technology Stack).

## D3 — Known risks to design around from day one  (2026-07-16)

Not decisions to make, but constraints the implementation must account for from the start:

- **Windows memory budget is tight.** Independent benchmarks measured ~316MB idle RSS for an *empty* Wails v2 scaffold on Windows — already brushing the SRS's §15 target (<300MB) before any application code. Requires active memory budgeting, and explicit testing across sleep/wake cycles — multiple open Wails issues report unresolved memory growth (200MB→1.3GB overnight) specifically on that scenario, which matters here because CMC is a long-running background app by design.
- **Linux build flag required.** Default Wails v2 Linux builds link `webkit2gtk-4.0`, which is no longer packaged on Ubuntu 24.04+, Fedora 40+, or Debian 13. Build with `-tags webkit2_41`.
- **Monaco + virtualized file tree need an early rendering spike**, particularly on Linux/WebKitGTK, which has multiply-documented DOM-heavy performance issues (drag-select freezes, stale repaints, GPU-compositing artifacts) shared across the whole WebKitGTK-based webview family.
- **go-pty on Windows** has no SIGWINCH equivalent (resize must be polled, not signaled) and an open bug where child processes spawned under the PTY don't reliably close on cancel.

## D4 — Distribution & update strategy: single install script, v1 in-scope  (2026-07-16)

**Decision:** v1 ships a single self-detecting install script per OS family (`install.sh` for macOS/Linux, `install.ps1` for Windows), hosted on GitHub Releases — not Homebrew Cask / winget / Scoop submissions. The same script is reused for updates: app checks GitHub Releases on startup (throttled) and notifies the user to re-run the install command when a newer version exists (§10.16). Update checking/notification is **in v1 scope**, not deferred.

**Why:** User's own preference — one command, cross-platform, GitHub-hosted, matching the common pattern used by tools like Deno/rustup/Homebrew's own installer. Avoids the lead time and review overhead of getting listed in Homebrew Cask/winget/Scoop before v1 ships. Silent, self-replacing background auto-update was considered and explicitly deferred: Wails has no built-in updater (confirmed during runtime research, §22 D1), and native per-OS auto-update frameworks (Sparkle/macOS, Squirrel or MSI delta patching/Windows, AppImageUpdate/Linux) are three separate mechanisms to build and maintain — disproportionate for v1 when a "check + prompt to re-run the same install script" satisfies the actual requirement (user stays current) at a fraction of the engineering cost.

**Alt rejected:** Homebrew Cask/winget/Scoop as the primary v1 channel (adds submission/review lead time before any user can install); silent background self-updater via per-OS native frameworks (three-way engineering cost, deferred to future roadmap if ever needed).

**Impact:** Distribution/update work is real v1 scope (not a stubbed later-phase backlog item) — must be reflected in the Phase 1 (or immediate post-core-loop) task split, not deferred indefinitely. Package artifacts per OS (`.dmg`/`.pkg`, NSIS `.exe`, AppImage) are still needed as the *thing the script installs*, per §8.

**Files:** §8 (Packaging), §10.16 (Update Checking & Installation).

---

# 23. Delivery Process

Build the full v1 scope (§10.1–§10.15), landed in phases rather than as one release. Each phase is feature-complete and reviewed before the next phase starts.

On finishing a feature: stage the changes (`git add`) but do **not** commit. Wait for explicit user go-ahead before committing.