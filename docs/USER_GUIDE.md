# CMC User Guide

This is a guide for people who want to *use* Claude Mission Control day to day. If you're looking to
build, test, or maintain CMC itself, see [`README.md`](../README.md) (developer setup),
[`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) (technical internals), [`docs/TESTING.md`](./TESTING.md)
(QA process), or [`docs/PROJECT_STATUS.md`](./PROJECT_STATUS.md) (what's shipped vs. in progress).

**A note on timing:** CMC is being built and shipped in phases, and this guide is written against
what's actually usable *today*. Phase 1 (the core dashboard, launch flow, and live terminals) is done.
Phase 2 (Views, Groups, drag-and-drop layout, and the expanded file-explorer/editor workspace) has its
backend built but its screens aren't wired up in the app yet. Wherever a workflow below isn't available
yet, this guide says so explicitly and points at what you get instead — see
[docs/PROJECT_STATUS.md](./PROJECT_STATUS.md) for the live, up-to-the-minute breakdown.

---

## 1. What CMC is, and why you'd use it

Claude Mission Control is a desktop app for people who run more than one Claude Code session at a time.
If you've ever had five terminal tabs open — one refactoring an API, one running tests in a side
project, one you started an hour ago and forgot about — CMC is the dashboard that keeps track of all of
them for you, in one window, instead of you keeping track of them in your head.

CMC doesn't replace Claude Code. It doesn't intercept or change how Claude Code behaves — every session
you interact with inside CMC runs in a real, honest terminal (a real PTY), so it looks, types, and
scrolls exactly like Claude Code would if you'd launched it yourself. What CMC adds is the layer around
that: it shows you every session running on your machine at a glance — what folder it's in, which
Claude profile it's using, how much context it's used up, whether it's actively working or waiting on
you — so you can manage a dozen concurrent AI coding sessions the way you'd manage a dozen open files in
an editor, not a dozen unlabeled terminal windows.

## 2. Getting started

### Installing

Once a release is published, installing CMC is a single command:

**macOS / Linux:**
```sh
curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.sh | sh
```

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex
```

These scripts detect your OS and CPU architecture, download the right installer from GitHub Releases,
and install CMC (on macOS it lands in `/Applications`; on Linux at `~/.local/bin/cmc`; on Windows via a
standard installer). If you ever want to update CMC later, just run the same command again — re-running
it re-installs whatever is newest, there's no separate update step.

**Current caveat:** as of this writing, no version of CMC has actually been tagged and published to
GitHub Releases yet, so the commands above have nothing to download. If you want to run CMC today,
follow the developer setup in [`README.md`](../README.md) ("Getting started (developing CMC)") to build
and launch it from source. Check [docs/PROJECT_STATUS.md](./PROJECT_STATUS.md) for whether a release
exists yet.

You'll also need the `claude` CLI (Claude Code itself) installed and on your `PATH` — CMC launches and
talks to real Claude Code sessions, it doesn't bundle or replace the CLI.

### Uninstalling

`uninstall.sh` / `uninstall.ps1` — the mirror-image counterpart of the install one-liners above — remove
the app; your session history stays on disk unless you explicitly opt in to deleting it too (`--purge` /
`-Purge`, or an interactive prompt). Full commands and per-OS data-directory paths are in the
[README's "Uninstalling CMC" section](../README.md#uninstalling-cmc).

### First launch, and what you see

When CMC opens, you land on the **Dashboard** — this is the whole app's home screen and, today, its
only screen. From top to bottom:

- A **profiles bar** across the top showing the Claude profile(s) CMC found on your machine (today:
  just the one from your default `~/.claude` config directory — see "What's not here yet" below for
  multi-profile support), plus a **+ New Session** button.
- A **sidebar** on the left with an "All Sessions" entry (currently the only View — see the Views
  section below), and placeholders for History, Notifications, and Settings that aren't wired up yet.
- The **session grid** in the middle — this is where every running session shows up as a card, grouped
  by the folder it's running in.
- A **status bar** along the bottom with a live session/profile count and the app version.

If this is your first time running CMC and nothing is running yet, the grid shows a "No sessions yet"
message with a button to launch your first one. If CMC can't find any Claude profile at all, it tells
you that instead, with a pointer to set up `~/.claude`.

## 3. Core workflows

### How do I launch a new Claude Code session?

Click **+ New Session** (top-right of the profiles bar, or the inline button on the empty-state screen
if you have no sessions yet). This opens a small two-step dialog:

1. **Choose a folder.** Use the folder-picker button, or type/paste a path directly into the field.
   Your 5 most-recently-used folders are listed below the field for one-click reuse. You can't move to
   the next step until you've picked a folder that actually exists.
2. **Choose a profile.** A list of your discovered Claude profiles, with your most-recently-used one
   pre-selected. If a profile is close to its usage limit, you'll see an inline warning here — it's
   informational only, it won't stop you from launching.

Click **Launch**. The button shows a brief loading state while CMC spins up a real Claude Code process
in that folder, then the dialog closes on its own and the new session's card appears in the grid — no
manual refresh needed, and no separate terminal window opens anywhere. If something goes wrong (for
example, the `claude` CLI isn't installed), the dialog stays open, shows you a plain-language error, and
keeps your folder/profile choices so you don't have to redo them.

You can cancel out of the dialog at any point with **Esc** or the **×** button — nothing is created
until you actually click Launch, so there's nothing to lose by backing out.

### How do I read a session card at a glance?

Every session — whether you launched it from CMC or it was picked up automatically (see below) — shows
up as a card with the same 8 pieces of information, so you never have to open a session just to know
what it's doing:

| What you see | Where | Meaning |
|---|---|---|
| Status dot + label | top-left | Is it running, waiting on you, finished, crashed, or newly detected? See the status table below. |
| Conversation title | top, next to the status | What the session is about (falls back to the folder name if nothing better is known yet). |
| Folder path | just under the title | Which directory the session is running in. |
| Claude profile | small chip | Which Claude account/profile it's using. |
| Git branch | small chip | The current branch, or "—" if the folder isn't a git repo. |
| Launch time / duration | top-right area | When it started, and how long it's been running (updates roughly every 30 seconds — not a live stopwatch, so it doesn't flicker). |
| Context-usage bar | its own row, under the header | How much of the model's context window is used up, as a bar plus a percentage and token count. |
| Terminal | the biggest part of the card | A fully live, interactive terminal wired to the real session — you can type into it, scroll it, copy/paste from it, right there in the card. |

**Status colors**, so you can scan a busy dashboard in a glance:

- **Blue, "Just Launched"** — CMC spotted this session running but you didn't start it from CMC (see
  next section). Turns into "Running" the moment you click into it.
- **Green, "Running"** — actively working.
- **Amber, "Needs Input"** — Claude has stopped and is waiting on you. The card also gets a colored
  left edge so this is never just a color you might miss.
- **Neutral gray, "Finished"** — the process exited cleanly. The card dims slightly but stays on your
  dashboard (it isn't yanked away the moment it's done) and its terminal output stays fully scrollable.
- **Red, "Crashed"** — the process exited abnormally. Same idea — the card stays put, its left edge
  turns red, and (unlike a normal exit) it gets a warning-triangle icon instead of a plain dot, and its
  last terminal output is preserved so you can see what happened right before it died.

**Context-usage bar colors** (this is a *separate* system from the status dot above — a session can be
green/Running and still show a red context bar):

- **Green (0–59% used)** — plenty of room left, no action needed.
- **Yellow (60–79% used)** — worth noticing, no urgency yet.
- **Orange (80–92% used)** — worth planning around; this is also the point where CMC first warns you
  about the session getting close to its limit (once notifications ship — see below).
- **Red (93–100% used)** — the session may get truncated soon; time to wrap up or start a fresh one.

The percentage and raw token count (e.g. "64% · 82.4K / 128K") are always shown as text next to the
bar, never color-only, so it's readable even if you're colorblind or your display is in grayscale.

### What happens when a session needs input, finishes, or crashes?

- **Needs input:** the card's status flips to amber "Needs Input" and picks up a colored left border.
  Nothing else happens automatically yet (see "What's not here yet" — desktop notifications for this
  aren't built) — you'll notice it by glancing at the dashboard or scanning for amber cards.
- **Finishes normally:** the status flips to gray "Finished," the card dims a little to signal it's no
  longer active, but it stays on your dashboard — you can still read back through its terminal output.
  It doesn't disappear on you or get silently swept away.
- **Crashes:** the status flips to red "Crashed" with a warning-triangle icon and a red left border, the
  card stays visible, and its scrollback is preserved read-only so you can see exactly what it was doing
  right before it died — useful for figuring out what went wrong.

None of these three states currently pop up a desktop notification, sound, or badge — that's Phase 3
work, not built yet (see §5 below). Today, the way you find out is by looking at the dashboard.

### How do I find a session I launched outside CMC?

If you (or a script, or a habit you haven't broken yet) run `claude` directly in a terminal instead of
through CMC's launch flow, CMC still finds it. On a short interval CMC scans for running `claude`
processes on your machine; anything it finds that it didn't launch itself shows up as a new card with a
blue **"Just Launched"** badge next to its title.

That badge stays until you actually interact with the card — click into it, or focus its terminal — at
which point it quietly becomes a normal "Running" card. It never disappears on its own on a timer, so
you won't miss that a new session showed up just because you didn't look at the dashboard for a minute.

### How do I organize sessions with Views and Groups?

**Today (Phase 1 behavior):** there's exactly one dashboard — labeled "All Sessions" in the sidebar —
and it isn't customizable yet. Inside it, sessions are automatically clustered into sections by the
folder they're running in (a small heading per folder, with a count), and within a folder's section
they're laid out in a simple grid. You can't currently create additional Views, switch the grouping
(by repository/profile/branch/status/custom), sort, filter, drag cards around, resize them, or pin
anything — the sidebar shows inert placeholders for future features rather than working controls.

**Coming (Phase 2, backend already built, screens not wired up yet):** the plan is for unlimited
custom Views (e.g. a "Backend" view, a "Needs Input" view) that each remember their own grouping, sort
order, filters, and card layout; a grouping switcher (Folder / Repository / Profile / Branch / Status /
your own custom groups); drag-to-reorder and resize on cards; pinning cards so they don't get
auto-rearranged; and collapsible group sections. None of this changes what a session actually is or
does underneath — Views and Groups are purely how sessions are organized on screen. Check
[docs/PROJECT_STATUS.md](./PROJECT_STATUS.md) for whether this has landed since this guide was written.

### How do I expand a session into the full workspace (file explorer + editor + terminal)?

**Today:** the **Expand** button is present on every card's footer, but clicking it doesn't do anything
yet — it's a placeholder waiting on the workspace screen described below. Your only way to interact
with a session right now is through the terminal embedded directly in its card.

**Coming (Phase 2, backend already built, screens not wired up yet):** clicking Expand will swap the
dashboard for a full in-place workspace view for that one session — the same live terminal you already
had (not a second, disconnected one), plus a file-explorer panel showing that session's folder with git
status decorations and inline search, and a code editor (with tabs, find/replace, and multiple open
files) where edits are written straight to disk as you make them — no explicit "save" step, and no diff
view (that's intentionally out of scope for this first version). A "← Back" link returns you to the
dashboard without interrupting the session in any way.

### How do I check for updates?

CMC checks GitHub Releases for a newer version automatically on startup (throttled to roughly once a
day). If one is available, you'll see a small non-intrusive indicator/toast in the app — it won't pop
up a blocking dialog or interrupt what you're doing. To actually install the update, re-run the same
install command from §2 ("Installing") — CMC doesn't self-update in the background, you re-run the
one-liner and it re-installs over the top.

## 4. Keyboard shortcuts

CMC is designed to be fully usable without a mouse. What's wired up today, and what's specified for
later:

**Available today:**
- **Tab** — moves focus through the launch dialog in order: folder field → recent-folders list →
  profile choices → Cancel/Launch buttons.
- **Enter** — submits the focused step (advances Folder → Profile, or triggers Launch on the final
  step); typing a folder path and pressing Enter works without ever touching a mouse or the folder
  picker.
- **Esc** — cancels the launch dialog from any step, no confirmation needed (nothing has been created
  yet at that point, so there's nothing to lose).
- **Escape**, while a session's terminal has focus — moves keyboard focus out of the terminal and back
  to the rest of the app (otherwise the terminal would capture every keystroke, including ones meant
  for CMC itself).

**Specified, not wired up yet** (arriving with the Views/search/workspace screens):
- **⌘K / Ctrl+K** — opens global search (also reachable via a visible sidebar entry once it exists, so
  the shortcut is a shortcut, never the only way in).
- Arrow keys to reposition or resize a card, and a full keyboard equivalent for card drag/resize/group
  reordering (Enter to start "move mode," arrows to move, Enter to commit, Escape to cancel) — planned
  so nothing in CMC's layout is mouse-only.
- Standard file-tree keyboard navigation (Up/Down to move, Right to expand a folder, Left to collapse,
  Enter to open a file) and editor shortcuts (Cmd/Ctrl+F to find, Cmd/Ctrl+H to find-and-replace) inside
  the expanded workspace, once it ships.

## 5. What's not here yet

To avoid any confusion about what CMC can do today, here's what's explicitly **not** built yet, grouped
by when it's planned:

- **Views, Groups, drag/resize/pin layout, and the expanded file-explorer/editor workspace** — backend
  is built, the on-screen controls aren't (Phase 2, in progress — see §3 above for what you get instead
  today).
- **Multiple Claude profiles shown with live usage/limits/reset countdowns, and switching between
  them** — today CMC only discovers your one default `~/.claude` profile (Phase 3, not started).
- **Desktop notifications, sounds, or badges** when a session needs input, finishes, crashes, or nears
  its context limit — today you have to look at the dashboard to notice (Phase 3, not started).
- **A global History of past sessions, and global search** across titles/folders/repos/profiles/history
  — today, once a session's card is removed there's no permanent archive to look it back up in yet
  (Phase 4, not started).
- **Full cross-restart restore of your workspace layout** (Views, panel sizes, open editor tabs, etc.)
  — some of this (sessions, basic app state) already survives a restart today; the rest lands with
  Phase 4.

For the live, currently-accurate breakdown of what's shipped vs. in progress vs. backlog, see
[`docs/PROJECT_STATUS.md`](./PROJECT_STATUS.md) — this guide describes behavior, that document tracks
build status, and the two are kept deliberately separate so this guide doesn't need rewriting every time
a task moves from "todo" to "done."
