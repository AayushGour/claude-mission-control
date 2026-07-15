# Design — Claude Mission Control (CMC)

Owner: ux-designer. Devs build from this; tester verifies the accessibility AC. Source of truth for WHAT/WHY: `.claude/project-context.md`. Layout/UI-language mandate: `Project Plan.md` §11–§13.

Scope note (delivery phasing, per SRS §23 and product-engineer's Phase 1 plan): design system, Session Card, Primary Dashboard, and Launch Flow are specified at full build-ready detail — Phase 1 (walking skeleton). Expanded Workspace, drag/resize layout engine, Groups, and multi-View are specified at architecture-ready (lighter) detail — Phase 2+. Nothing here designs past the 15 user stories; anything not traceable to a story/AC is flagged, not built.

**Brand source (2026-07-16):** §1's token set is re-grounded in `DESIGN-claude.md` — the extracted real Claude/Anthropic brand system (claude.com marketing site) — replacing an earlier invented terracotta approximation. See §1.1's contrast-finding note and the Decisions log for what transferred, what didn't, and why.

---

## 0. Design principles (how this spec resolves "resemble Claude's interface")

1. Warm-neutral, not cold-gray. Backgrounds lean cream/paper, not blue-gray or pure white/black. Accent is Claude's signature terracotta/clay, used sparingly (primary actions, focus, active states) — not painted across the UI.
2. Soft rounded corners everywhere a surface has an edge (cards, buttons, inputs, modals) — no sharp 0px corners on interactive elements.
3. Dense but calm: tight spacing scale, small type scale, but generous enough line-height and padding that density doesn't read as clutter. Information hierarchy via weight/size, not color noise.
4. One pattern per thing (Nielsen #4): one modal pattern, one card pattern, one status-badge pattern, one color meaning per role. Session status and context-usage are visually distinct systems (different shapes/positions) so they're never confused even though both use color.
5. Motion is confirmation, not decoration: transitions communicate state change (card appearing, status flipping, panel expanding) at 150–250ms ease-out. Never blocks input. Respects `prefers-reduced-motion`.

---

## 1. Design system / token set

All tokens are named for direct mapping into `tailwind.config.ts` (`theme.extend`). Values are the ux-designer's recommendation; architect/senior-dev may adjust exact hex/px during implementation but must preserve the *roles* and *relationships* (e.g. contrast ratios, the 4-step spacing rhythm) — do not introduce a second token system alongside this one.

### 1.1 Color — Claude's real brand tokens, adapted for a dense app UI

**Re-grounded 2026-07-16** against `DESIGN-claude.md` (the extracted claude.com brand system), replacing the earlier invented terracotta approximation below. Base neutrals now come directly from the real cream/ink ramp; the coral accent is Claude's actual signature color (`#cc785c`), not an invented substitute. Marketing-scale elements (96px section rhythm, 64px serif display type) do NOT transfer — see §1.2/§1.4 for what does and doesn't carry over, and the new Decisions log entries at the bottom for the reasoning behind each call.

Base neutrals (real cream/ink ramp — `DESIGN-claude.md` Colors §Surface/§Text):

| Token | Hex | Usage |
|---|---|---|
| `color.canvas` | `#FAF9F5` | App background (light mode) — cream, replaces old `neutral.0` |
| `color.surface.soft` | `#F5F0E8` | Sidebar / status-bar background, subtle section fill — replaces old `neutral.50` |
| `color.surface.card` | `#EFE9DE` | Card background, input background — replaces old `neutral.100` |
| `color.surface.cream-strong` | `#E8E0D2` | Selected/emphasized section bands (e.g. active category tab) — new tier, not in the old ramp |
| `color.hairline` | `#E6DFD8` | Card border, dividers — replaces old `neutral.200` |
| `color.hairline.soft` | `#EBE6DF` | Barely-visible divider inside a band — new tier |
| `color.muted.soft` | `#8E8B82` | **Decorative/icon use only — fails AA for text, see contrast note below.** Replaces old `neutral.400`. |
| `color.muted` | `#6C6A64` | Secondary text (timestamps, captions, meta) — replaces old `neutral.500`; also fixes a latent contrast gap the old `neutral.400` had at this same usage (see below) |
| `color.body` | `#3D3D3A` | Body text on light surfaces — replaces old `neutral.600`/`700` (collapsed to one token, the real system doesn't distinguish two body weights here) |
| `color.body.strong` | `#252523` | Emphasized paragraphs, lead text — new tier |
| `color.ink` | `#141413` | Headings, high-emphasis text — replaces old `neutral.800` |

Dark surfaces (real dark-navy family — genuinely useful here, not just marketing chrome: use for the embedded terminal and Monaco editor regions specifically, which are dark by convention in every terminal/editor on earth and in the SRS's own §12/§13 mockups):

| Token | Hex | Usage |
|---|---|---|
| `color.surface.dark` | `#181715` | Terminal/editor background, footer-equivalent chrome — replaces old `neutral.900` |
| `color.surface.dark-elevated` | `#252320` | Elevated panels inside dark regions (e.g. a settings row inside the terminal's own chrome) |
| `color.surface.dark-soft` | `#1F1E1B` | Code block background nested inside a larger dark region |
| `color.on-dark` | `#FAF9F5` | Text on dark surfaces — same cream tone as canvas, so dark mode still reads "warm," not slate |
| `color.on-dark.soft` | `#A09D96` | Secondary text on dark surfaces |

App-wide dark mode (Phase 2+, unless product-engineer flags Phase 1) reuses this same dark family for the whole app shell, not just terminal/editor — token structure already supports it via CSS variables.

Brand / accent (Claude's real coral — **not** the old invented `#C96442`):

| Token | Hex | Usage |
|---|---|---|
| `color.accent.500` | `#CC785C` | Links, active nav item, focus-adjacent brand touches, large-surface accents (≥18px text, icons, dots) |
| `color.accent.600` | `#A9583E` | **Default primary-button background** (not just a hover/press state — see contrast note below), active nav underline |
| `color.accent.disabled` | `#E6DFD8` | Disabled button background (same hex as `hairline` — reads as "one elevation step," matching the real system's own design) |
| `color.accent.100` | `#F3DCCF` | Accent-tinted backgrounds (selected row, active tab underline bg) — kept from the old system, no real-brand equivalent exists at this specific tint |
| `color.accent.50` | `#FBF0E9` | Faint accent wash (hover background on list rows) — same rationale |

**Contrast finding — primary button color must NOT be `accent.500`:** white text on `#CC785C` measures **~3.3:1**, below AA's 4.5:1 for normal-size text (CMC's 14px button label doesn't qualify for the 3:1 large-text exception). White text on the darker `#A9583E` measures **~5.1:1**, which passes. **Decision: CMC's default (resting-state) primary button uses `accent.600` (#A9583E) as its background, not `accent.500`.** Reserve the lighter `accent.500` for non-text/large-surface brand touches (links at body size sitting on cream — that pairing is fine, computed below) where the AA text math works differently. This is a real correction found during re-grounding, not a stylistic preference — flagging to architect/senior-dev so the button component isn't built with the "obvious" brand-primary hex.

Semantic roles (map to Tailwind `colors.*`, never used as raw hex inline) — anchored to the real system's own semantic colors where they exist, since `DESIGN-claude.md` does define success/warning/error (marketing forms/status use), just not the session-specific ones CMC needs:

| Token | Hex | Meaning |
|---|---|---|
| `color.status.running` | `#5DB872` (real `success`) | Session actively working |
| `color.status.needsInput` | `#D4A017` (real `warning`) | Session waiting on user |
| `color.status.finished` | `#6C6A64` (`muted`) | Session completed normally — no color, just neutral text, consistent with "not urgent" |
| `color.status.crashed` | `#C64545` (real `error`) | Session crashed / abnormal exit |
| `color.status.justLaunched` | `#3E6FBF` (blue) | Externally launched, not yet claimed by CMC. **Kept as an invented color** — `DESIGN-claude.md` has no blue in its palette at all, and a 5th status hue needs to sit outside the green/amber/red family to stay distinguishable at a glance; introducing the one color the brand system doesn't have is the right call here, not a gap. |
| `color.danger.500` | `#C64545` | Destructive actions, error text, crashed state |
| `color.danger.50` | `#FBE9E4` | Error banner/background wash — no real-brand equivalent, kept from old system at same tint logic |
| `color.warning.500` | `#D4A017` | Warning text/icons |
| `color.success.500` | `#5DB872` | Confirmation text/icons |
| `color.focus.ring` | `#2B6CB0` (blue, NOT accent) | Focus outline — deliberately distinct from accent so focus is never mistaken for a "selected/active" visual state (Nielsen #4, WCAG 2.4.7). Same rationale as `justLaunched`: the brand system has no blue, and that's exactly why it's safe and useful here as a 6th non-colliding hue. |

Context-usage 4-stage ramp (separate token family — see §2.4 for thresholds). Endpoints anchor to the real `success`/`error` colors; the middle two are CMC-owned since the brand system only defines one intermediate tone (`warning`) — the orange stop is interpolated between warning and error to signal escalation:

| Token | Hex | Band |
|---|---|---|
| `color.context.green` | `#5DB872` (real `success`) | 0–59% |
| `color.context.yellow` | `#D4A017` (real `warning`) | 60–79% |
| `color.context.orange` | `#C9822F` (CMC-interpolated — warmer/more saturated than yellow, short of error-red) | 80–92% |
| `color.context.red` | `#C64545` (real `error`) | 93–100% |

**Contrast check (WCAG AA, 4.5:1 body text), redone against the new hexes:**
- `ink` (#141413) on `canvas` (#FAF9F5) ≈ **17.4:1** — headings, comfortably passes.
- `body` (#3D3D3A) on `canvas` ≈ **10.3:1** — default running text, comfortably passes.
- `muted` (#6C6A64) on `canvas` ≈ **5.1:1** — secondary text (timestamps, captions), passes with modest margin at any size.
- `muted.soft` (#8E8B82) on `canvas` ≈ **3.2:1** — **fails AA for text at any size** (the 3:1 large-text exception needs ≥18px regular / ≥14pt bold; CMC's caption/meta text sits at 11–13px). This token is inherited from the real system's own "captions, fine-print" role, but the real system doesn't hold itself to this bar at that role either — for CMC, restrict `muted.soft` to non-text decorative use (icon tint, divider) only. **This also retroactively fixes the old system**: the previous `neutral.400` (#A89C82) — used in §2.1 for timestamps at `text.xs` — had the same class of problem and was never checked against AA in the original pass. Timestamps/meta chips now use `muted` (#6C6A64, ~5.1:1), not `muted.soft`.
- `on-primary` (white) on `accent.600` (#A9583E) ≈ **5.1:1** — passes, confirmed above as the reason it's the default button color, not `accent.500`.
- All status/context colors must still be checked against the specific surface they sit on at implementation time; where a status color sits on `surface.card` background, use the text-safe darker variant for the label and reserve the saturated value for the dot/icon only — never rely on the dot's color alone (see a11y §6).

### 1.2 Spacing scale (4px base rhythm — Tailwind default-compatible)

| Token | px | Tailwind |
|---|---|---|
| `space.0` | 0 | `0` |
| `space.1` | 4 | `1` |
| `space.2` | 8 | `2` |
| `space.3` | 12 | `3` |
| `space.4` | 16 | `4` |
| `space.5` | 20 | `5` |
| `space.6` | 24 | `6` |
| `space.8` | 32 | `8` |
| `space.10` | 40 | `10` |
| `space.12` | 48 | `12` |
| `space.16` | 64 | `16` |

Card internal padding: `space.3` (12px). Card-to-card gutter in grid: `space.3`. Sidebar item padding: `space.2` vertical / `space.3` horizontal. This is dense-but-calm per §11 — don't loosen these without a reason logged as a decision.

### 1.3 Radii (soft rounded corners, per §11 — reconciled onto `DESIGN-claude.md`'s real scale)

**Re-grounded:** the real system's scale is `xs=4 / sm=6 / md=8 / lg=12 / xl=16 / pill`. CMC's old scale (6/10/16) is replaced with these actual values — close enough that nothing about "soft rounded corners everywhere" regresses, but role assignments shift slightly: session cards move from the old `radius.md=10` to the real system's `lg=12` (its own "content card" role), and modals move from the old `radius.lg=16` to the real system's `xl=16` (its own "larger marquee component" role — same pixel value, renamed tier for consistency with the brand scale).

| Token | px | Usage |
|---|---|---|
| `radius.xs` | 4 | Reserved for tiny badge accents |
| `radius.sm` | 6 | Small inline buttons, dropdown items |
| `radius.md` | 8 | Buttons, text inputs, category tabs |
| `radius.lg` | 12 | Session cards, panels, dropdowns |
| `radius.xl` | 16 | Modals, the expanded workspace container |
| `radius.full` | 9999 | Avatar/profile chips, status dots, pill badges |

No 0px radius on any interactive or container surface. Terminal viewport inside a card is the one exception (rectangular by convention, matches every terminal emulator) but its containing card still clips to `radius.lg`.

### 1.4 Typography

**Serif display type does not transfer — deliberately.** `DESIGN-claude.md`'s Copernicus/Tiempos Headline serif is the marketing site's literary-editorial voice for hero headlines; CMC has no hero moments (it's a session dashboard, every screen is functional chrome), and §11's own mandate — "should feel like a natural extension of Claude Code," native, not a distinct web-app aesthetic — argues directly against importing a branded display face. Also note `DESIGN-claude.md` itself flags (Known Gaps) that it documents the marketing site only, not the actual claude.ai product surface, so there's no confirmed evidence the product UI uses serif display type either. **Decision: no serif anywhere in CMC.** All UI text uses the humanist sans.

Font family: StyreneB is the real system's UI sans; where it isn't licensed/available, fall back to the same system-native stack as before (native feel + fast load still matters for "natural extension of Claude Code"):
`font.sans = StyreneB, -apple-system, "Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif`
`font.mono = "SF Mono", "Cascadia Code", "JetBrains Mono", ui-monospace, monospace` — used for: folder paths, branch names, PIDs, token counts, and of course the embedded terminal itself. (Already matched `DESIGN-claude.md`'s own JetBrains Mono choice for code — no change needed here.)

Type scale (dense, per §11 "dense information presentation"):

| Token | px / line-height | Usage |
|---|---|---|
| `text.xs` | 11 / 16 | Timestamps, badge labels, meta chips |
| `text.sm` | 13 / 18 | Card secondary text (path, profile, branch), sidebar items |
| `text.base` | 14 / 20 | Body default, input text |
| `text.md` | 15 / 22 | Card title, section headers |
| `text.lg` | 18 / 26 | Modal titles |
| `text.xl` | 22 / 30 | Page-level headings (Settings, History) |

Weight: `font.normal` 400 (body), `font.medium` 500 (labels, card titles), `font.semibold` 600 (headings, active nav). No weight beyond 600 anywhere — keeps the "minimalistic" mandate.

### 1.5 Elevation (shadows — used sparingly, warm-tinted not pure black)

| Token | Value | Usage |
|---|---|---|
| `shadow.none` | none | Default resting card |
| `shadow.sm` | `0 1px 2px rgba(46,40,32,0.06)` | Card on hover (lift cue) |
| `shadow.md` | `0 4px 12px rgba(46,40,32,0.10)` | Dropdown, popover, dragged card |
| `shadow.lg` | `0 12px 32px rgba(46,40,32,0.16)` | Modal, launch panel |

Shadow color uses `color.ink` (#141413) at low opacity, not `#000`, to stay warm-tinted per the palette — `DESIGN-claude.md` documents this exact value for its own rare-shadow use (`0 1px 3px rgba(20,20,19,0.08)`), a clean real-world confirmation of the same choice.

### 1.6 Motion

| Token | Value | Usage |
|---|---|---|
| `motion.fast` | 100ms ease-out | Hover states, focus ring |
| `motion.base` | 180ms ease-out | Card enter/exit, panel expand/collapse, modal open |
| `motion.slow` | 260ms ease-in-out | Workspace expand transition (card → full workspace) |

All motion tokens must be wrapped so `@media (prefers-reduced-motion: reduce)` collapses them to ≤1ms (a11y, see §6). Drag/resize interactions (§10.8 layout engine) are excluded from token-based easing — they must track the pointer 1:1 every frame; see §7 for the 60 FPS constraint.

### 1.7 Iconography

Single icon set only (recommend Lucide — MIT-licensed, matches a clean/minimal geometric style consistent with §11; avoid mixing icon libraries — a second convention creeping in here is one of the most common silent DRY violations in UI code). Icon sizes: `icon.sm`=14px (inline with `text.xs`/`text.sm`), `icon.md`=16px (default, buttons/nav), `icon.lg`=20px (empty-state illustrations, modal headers).

---

## 2. Session Card component spec

The single most important component in the app — the primary unit of the dashboard (§10.4). All 8 required elements plus the two SRS-required indicator systems (status, context) must be present on every card with no exceptions.

### 2.1 Anatomy (populated / running state)

```
┌─────────────────────────────────────────────────────────┐
│ ●Running   Refactor auth middleware          ⚡🔔      ⋯ │  ← 1 status dot+label · 2 title · notif icons · overflow
│ ~/dev/cmc-backend                                        │  ← 3 folder path (mono, truncated w/ tooltip)
│ 󰀄 work   main                          󰐊 12m ago · 42m   │  ← 4 profile chip · 5 branch chip · 6 launch ts · 7 duration
├─────────────────────────────────────────────────────────┤
│ Context  ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░  64% · 82.4K / 128K       │  ← context-usage indicator (band 2: yellow)
├─────────────────────────────────────────────────────────┤
│ $ claude                                                 │
│ > Refactoring src/auth/middleware.ts...                 │  ← 8 embedded terminal (xterm.js, live PTY)
│ > Reading 3 files...                                     │
│ ▊                                                         │
│                                                           │
├─────────────────────────────────────────────────────────┤
│ [ Expand ⤢ ]                              [ ⏸ ] [ ⋯ ]    │  ← footer actions
└─────────────────────────────────────────────────────────┘
```

Element checklist mapped to §10.4 (all 8 required, all present):

1. Conversation title — `text.md` / `font.medium`, `color.ink`, single line, `truncate` + native `title` tooltip on hover/focus for full text (see Assumption #5 in project-context: title source TBD by product-engineer; card renders whatever the resolved source provides, with a fallback of `"Untitled session — <folder basename>"` if empty so the card is never blank).
2. Folder path — `text.sm`/`font.mono`, `color.muted`, path abbreviated from the right with a leading `~` when under home dir; full path on tooltip/focus.
3. Claude profile — small chip, avatar/initial circle (`radius.full`) + profile name, `text.sm`.
4. Context usage — dedicated bar row, see §2.4.
5. Launch timestamp — relative (`12m ago`) with absolute on tooltip, `text.xs`, `color.muted` (not `muted.soft` — see §1.1 contrast finding, `muted.soft` fails AA at this text size).
6. Active duration — live-ticking (`42m`, rolls to `1h 04m`), `text.xs`, `color.muted`, updates every 30s (not every second — avoids needless re-render/flicker per perf budget, still reads as "live").
7. Status — dot + text label, top-left, see §2.2 for the state machine and colors.
8. Current git branch — chip with branch icon, `text.sm`/`font.mono`; card shows "—" (em dash, not blank) if folder isn't a git repo, so absence is legible rather than looking broken.
9. Embedded terminal — xterm.js instance, live PTY, occupies the largest single region of the card (protects the "control layer, not decoration" principle — the terminal is the point). Minimum visible rows at default card size: 6 lines. Scrollback accessible via card-local scroll once card has focus.
10. Notification indicators — icon cluster top-right (bell = needs-input/finished/crash notification pending; bolt = context-nearing-limit). Cleared the moment the user views/focuses the card (AC from story 9), per §2.3.

Footer actions: `Expand` (primary, opens Expanded Workspace §5) always present; secondary icon-buttons for Pause/Kill (if running) and an overflow `⋯` menu (Pin, Move to Group, Copy Path, Copy Branch, Open in File Manager, Remove from View — remove-from-view is NOT delete/kill, consistent with "groups are visual only," Nielsen #3 user control).

### 2.2 Status states (state machine)

| State | Dot color | Label | Trigger | Notes |
|---|---|---|---|---|
| `just-launched` | `color.status.justLaunched` (blue) | "Just Launched" badge, pill, top-right of title row | Detected external `claude` process not started via CMC (story 1 AC) | Badge persists until user's first interaction with the card (click/expand) OR CMC successfully attributes it a title — then it quietly becomes `running`. Never auto-dismisses on a timer (that would hide state changes the user hasn't seen — violates Nielsen #1). |
| `running` | `color.status.running` (green) | "Running" | PTY active, Claude actively producing output | Default state after launch. |
| `needs-input` | `color.status.needsInput` (amber) | "Needs Input" | Claude is idle waiting on a prompt (detected via PTY output pattern / idle heuristic — architect to define signal) | Triggers notification (story 9). Card gets a highlighted left border (`3px solid color.status.needsInput`) in addition to the dot — redundant coding so it's not color-only (a11y §6). |
| `finished` | `color.status.finished` (neutral) | "Finished" | Process exited 0 | Card dims slightly (terminal region gets a subtle `color.surface.soft` overlay) to visually recede vs active cards, but stays fully readable/interactive (scrollback still browsable). Moves to History (story 12) but the card itself may remain in the View until user dismisses it — clarify with architect whether finished cards auto-remove from the grid or persist (not specified in AC; recommend: persist until user removes, since History is the permanent record and the live View shouldn't silently lose cards out from under the user — Nielsen #3). |
| `crashed` | `color.status.crashed` (red) | "Crashed" | Process exited non-zero / abnormal | Card gets a red left border (same redundant-coding pattern as needs-input, different color+icon: crash uses a triangle-alert icon in the status area, needs-input uses a dot — so the two are distinguishable by shape too, not just hue, for colorblind users). Terminal scrollback preserved read-only so the user can see the last output before it died — critical for diagnosing the crash, don't clear it. |

State transitions animate via `motion.base` (dot color + border crossfade), never an abrupt cut — reinforces Nielsen #1 (visibility of system status) without being distracting.

### 2.3 Notification indicator behavior

- Bell icon appears filled + `color.status.needsInput` tinted when: input requested, execution finished, crash, context nearly exhausted (any of the first four of the five §10.12 triggers that are session-scoped). Profile-nearing-limit (5th trigger) surfaces on the Profile bar, not the card, since it's profile-scoped not session-scoped — but the affected sessions under that profile also get a small profile-limit icon variant so the connection is discoverable (Nielsen #6, recognition not recall).
- Badge clears the instant the card receives focus or the user expands it (per story 9 AC "visibly resolved once viewed/interacted with"). Clearing is a visual state change only — it must NOT also be the only record; the notification remains in the Notifications panel (sidebar) as a read/historical entry, so a user who dismissed one accidentally can still find it (Nielsen #3, undo/recall).
- Multiple simultaneous notification types on one card stack as multiple small icons (max 2 shown + a "+N" overflow chip) rather than being collapsed to one generic bell — the type must stay legible.

### 2.4 Context-usage indicator — thresholds (UX DECISION, project-context Assumption #4)

Assumption #4 explicitly delegates the percentage breakpoints to ux-designer. Decision, with rationale:

**Thresholds:**
- **Green** `0–59%` — plenty of headroom, no action needed.
- **Yellow** `60–79%` — worth noticing; a natural point to start wrapping up a sub-task, but no urgency.
- **Orange** `80–92%` — actionable warning; user should plan a context reset/compaction/new-session soon. This band also is where the "context nearly exhausted" notification (§10.12) first fires (at the 80% crossing), giving the user real runway (an average Claude Code exchange rarely consumes >5–8% of a large context window in one turn, so 80% still leaves several turns to wrap up cleanly rather than firing so late the user gets cut off mid-task).
- **Red** `93–100%` — critical; session may truncate/compact imminently. Red also re-fires the notification once (not repeatedly, to avoid alert fatigue — Nielsen #8) if the user dismissed the orange one and usage kept climbing.

Rationale for asymmetric bands (green is widest, red is narrowest): the cost of a false alarm early is low, but the cost of *not* warning close to the ceiling is high (a mid-task truncation is disruptive and this is one of the pains CMC exists to prevent, per project Goal). Weighting the bands this way — wide safe zone, narrowing bands as risk compounds — matches how the notification (single fire at 80%, not continuous) and the visual system should both behave, and keeps the two systems (badge notification + persistent bar color) telling a consistent story instead of conflicting thresholds a dev would have to reconcile later. This exact breakpoint set (60/80/93) is the constants CMC should hardcode in one place (`constants` module per coding-standards Non-negotiables) — not re-derived per component.

**Visual rendering:** horizontal bar (`radius.sm`, height 6px, full card width) + numeric label `<percent>% · <current>/<max tokens, abbreviated e.g. "82.4K/128K">`. Bar fill color is the band color; bar track is `color.hairline`. Percent text always rendered alongside the bar — color is reinforcement, never the sole signal (a11y §6). At red band, the numeric label additionally goes `font.medium` (weight bump, not just color) so it's distinguishable in grayscale/high-contrast modes too.

### 2.5 Card sizing / responsive behavior

Default card: 320px min-width × auto-height (terminal region flexes), used in the CSS-grid/`react-grid-layout` cell system (§7). Minimum functional size when user shrinks a card (Phase 2 resize, §10.8): 240×180px, below which the terminal region collapses to a "N lines hidden — expand to view" affordance rather than rendering an unreadably tiny xterm instance (constrained/degraded state, not a broken one).

---

## 3. Primary Dashboard — flow + wireframe

Maps directly to Project Plan §12 layout. This is the app's home screen and the object of story 1 ("see every session in one dashboard").

### 3.1 Wireframe — populated state

```
┌────────────────────────────────────────────────────────────────────────────┐
│ 󰀄 Personal  3 active · 42%/wk · resets 6d   |  󰀄 Work  1 active · 12%/wk    │  ← Profiles bar
│                                                              [+ New Session]│
├───────────────┬────────────────────────────────────────────────────────────┤
│ SEARCH  ⌘K     │  All Sessions ▾        Group: Folder ▾      Sort: Recent ▾ │
│                │                                                            │
│ VIEWS          │  ── cmc-backend/ ──────────────────────────────  (2) ⌃    │
│  ● All Sessions│  ┌──────────────┐  ┌──────────────┐                       │
│    Backend     │  │ Session Card │  │ Session Card │                       │
│    Frontend    │  └──────────────┘  └──────────────┘                       │
│    Needs Input │                                                            │
│    + New View  │  ── side-project/ ─────────────────────────────  (1) ⌃    │
│                │  ┌──────────────┐                                          │
│ HISTORY        │  │ Session Card │  ← notification-highlighted (glow ring) │
│ NOTIFICATIONS 3●│  └──────────────┘                                          │
│ SETTINGS       │                                                            │
│                │                                                            │
├───────────────┴────────────────────────────────────────────────────────────┤
│ Ready · 4 sessions · 2 profiles · v1.2.0                    [update ●]      │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Profiles bar** (top, per §10.11 + §12): one chip per discovered profile — name, active-session count, usage %, reset countdown. Chips are clickable and filter the grid to that profile (fast filter, Nielsen #7 efficiency). New profiles appear here live with no restart (story 8 AC) — insertion animates in (`motion.base`) rather than popping, so the user notices the addition (Nielsen #1). Primary `+ New Session` CTA lives here too — top-right, always visible, one canonical entry point (not duplicated as a second FAB elsewhere — Nielsen #4).
- **Sidebar** (left, per §12): Views list (user-created, unlimited per story 7), History, Notifications (with unread-count badge), Settings. Active View is visually marked (accent-100 background + accent-500 left bar, `radius.sm`). Global search entry point pinned at top of sidebar (story 13), `⌘K`/`Ctrl+K` shortcut surfaced inline as a hint (Nielsen #7).
- **Session grid** (main area): grouped per current View's grouping (default Folder, story 8). Each group is a labeled, collapsible section (§10.8 collapse/reorder — Phase 2, but the *static* grouped-section chrome ships Phase 1 since grouping-by-folder-by-default is a Phase 1 AC). Within a group, cards lay out in a responsive multi-column grid (CSS grid `auto-fill, minmax(320px, 1fr)`).
- **Status bar** (bottom, per §12): live counts (sessions, profiles), app version, and the non-blocking update-available indicator (§10.16) — a quiet dot, never a modal interrupt for a routine update check (Nielsen #8, don't compete with essentials).

### 3.2 Empty states (required — not optional per instructions)

- **No sessions at all (first run):** Grid area shows a centered empty-state panel: icon + "No sessions yet" + one sentence ("Launch your first Claude Code session to see it here.") + the same `+ New Session` primary button, duplicated inline so a first-time user isn't forced to hunt for the top-bar button (Nielsen #6). No profiles bar chips yet only if zero profiles are discoverable — in that case the empty state instead reads "No Claude profiles found" with guidance text pointing at `~/.claude` setup (this is a setup/error-adjacent empty state, distinct copy from the zero-sessions case).
- **View has zero sessions matching its filter** (e.g. a "Needs Input" View when nothing needs input): centered message "Nothing needs input right now" + a muted illustration — deliberately calm/positive framing, not styled like an error, since an empty filtered view is good news, not a failure state (real-world match, Nielsen #2).
- **Search with zero results:** "No matches for '<query>'" + suggestion to check History or clear filters — always give a way out (Nielsen #3/#9).

### 3.3 Notification highlight state

A card with an unresolved notification gets: (a) the icon cluster badge (§2.3), (b) a 2px accent-toned glow ring around the card (`box-shadow: 0 0 0 2px color.status.needsInput` or the relevant trigger's color), and (c) if the card is off-screen in a long scrolling grid, its group header shows a small count badge so the user knows to scroll there (Nielsen #1, status visible even when the source isn't in viewport). Ring uses the *triggering* state's color (needs-input=amber, crash=red, context/limit=orange) so glancing at ring color alone hints at urgency — reinforced, not sole, since the icon + label are always present too.

### 3.4 Loading / in-progress state

Cold start must produce a populated dashboard in <2s (story 1 AC / §15). While session discovery is running (should be near-instant, but the state must exist for slow-disk/many-repo edge cases): grid shows skeleton card placeholders (shimmer, `color.surface.card`→`color.hairline` pulse, `motion.slow`) equal to a plausible count, not a spinner-only blank screen — skeletons communicate "structured content incoming" (Nielsen #1) and prevent layout jump when real cards resolve.

---

## 4. Session launch flow

Maps to story 2 and Project Plan §10.2. Implemented as a modal (not a full page navigation) since it's a short, focused, interruptible task — modal keeps the dashboard visible/contextually present behind a scrim (Nielsen #3, easy to cancel back to where you were).

### 4.1 Flow

```
[+ New Session] (profiles bar or empty-state CTA)
        │
        ▼
┌───────────────────────────────────────────┐
│  New Session                          [×]  │  Step 1 — Choose Folder
│                                             │
│  Folder                                    │
│  ┌─────────────────────────────────┐ [📁]  │  ← native OS folder picker button
│  │ ~/dev/cmc-backend                │      │     + manual path field (typeable)
│  └─────────────────────────────────┘       │
│  Recent folders:                           │  ← recognition not recall (Nielsen #6):
│   • ~/dev/cmc-backend                      │     last 5 launched-from folders, one click
│   • ~/dev/side-project                     │
│                                             │
│                          [Cancel] [Next →] │
└─────────────────────────────────────────────┘
        │  (folder chosen — Next enabled only once a valid folder is set;
        │   inline validation: "This folder doesn't exist" if typed path is bad —
        │   error prevention, Nielsen #5, before user can proceed)
        ▼
┌───────────────────────────────────────────┐
│  New Session                          [×]  │  Step 2 — Choose Profile
│                                             │
│  Profile                                   │
│  ○ 󰀄 Personal   (default, last used)       │  ← radio list, one profile pre-selected
│  ○ 󰀄 Work                                  │     (last-used default = Nielsen #7 efficiency)
│  ○ 󰀄 company-clientA                       │
│                                             │
│  ⚠ Personal is at 82% of weekly usage      │  ← inline proactive warning if relevant
│                                             │     (error prevention, Nielsen #5) — not blocking
│                          [← Back] [Launch] │
└─────────────────────────────────────────────┘
        │  Launch clicked
        ▼
   Launching… (button → inline spinner + "Creating session…" label,
                button disabled to prevent double-launch — Nielsen #5)
        │
        ▼
   Modal closes automatically · toast/status-bar confirmation
   "Session launched in cmc-backend" · new card animates into
   the current View's grid (motion.base, from top of its group)
   with no manual refresh (story 2 AC)
```

### 4.2 Steps detail

- **Step 1 (Folder):** Primary input is the OS-native folder picker (consistent with platform convention, Nielsen #4) with a secondary manual-path text field for keyboard-first / power users (§18 keyboard-first navigation requirement) — typing a path and pressing Enter must work without ever touching the mouse. Recent folders list (max 5, most-recent-first) removes repeat picker trips.
- **Step 2 (Profile):** Radio-button list (single-select, native semantics for screen readers), auto-discovered profiles only (story 8 — no manual profile config). Default selection = most-recently-used profile, falling back to the first alphabetically discovered profile on a fresh install. Usage-limit warning is informational only per Assumption #3 (CMC observes, doesn't block) — Launch stays enabled even near/at limit, consistent with "augment, never replace" (§5); the warning is there so the user can make an informed choice, not to gatekeep.
- **Launch action:** Button becomes a disabled/loading state immediately on click (prevents double-submit — a real risk since PTY creation has nonzero latency). No external terminal window opens (AC, §10.2) — the entire flow stays in-app. On failure (e.g. `claude` binary not found, folder became inaccessible), the modal stays open, shows an inline error banner (`color.danger`, plain-language: "Couldn't start Claude Code — is the CLI installed and on your PATH?") directly above the action buttons, and preserves the user's Step 1/2 choices so they don't have to redo them (Nielsen #9, recover without punishment).
- **Escape hatches:** `Esc` key and `[×]` both cancel at any step with no confirmation needed (nothing destructive has happened yet — only confirm-before-losing-work when there's actual data at risk, which there isn't here, so no needless confirm dialog per Nielsen #8 minimalism).

---

## 5. Expanded Workspace (Phase 2+, architecture-ready detail)

Maps to Project Plan §13 and story 5. Opens in-place (single-window view swap per project-context Assumption #6, not a new OS window) via `motion.slow` transition where the card visually "grows" into the full workspace (spatial continuity — Nielsen #6, the user doesn't lose the mental model of which session they're looking at).

### 5.1 Wireframe

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← Back      Refactor auth middleware                    ●Running   [⤢ ⋯]   │  header: title + status + collapse-back
│             ~/dev/cmc-backend                                              │
├───────────────┬──────────────────────────────────────────────────────────┤
│ EXPLORER  🔍   │  middleware.ts ×   auth.test.ts ×   +                     │  tabs (Monaco)
│ ▾ src/         │ ┌──────────────────────────────────────────────────────┐ │
│  ▾ auth/       │ │ 1  import { Request } from 'express'                 │ │
│   M middleware │ │ 2                                                     │ │
│    .ts         │ │ 3  export function auth(req: Request) {              │ │
│    U test.ts   │ │ ...                                                   │ │
│  ▸ routes/     │ │                                                       │ │
│  index.ts      │ └──────────────────────────────────────────────────────┘ │
├───────────────┴──────────────────────────────────────────────────────────┤
│ $ claude                                                                   │
│ > ...                                                                     │  embedded terminal (same PTY as card)
│ ▊                                                                          │
├────────────────────────────────────────────────────────────────────────────┤
│ main ⎇  +12 −4   ·  Personal  ·  Context 64% ▓▓▓▓▓▓▓░░░  ·  Started 42m ago │  metadata/git/context bar
└────────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Spec-level notes for Phase-2 devs

- **Explorer:** virtualized tree (perf spike flagged in project-context Constraints re: Monaco + virtualized tree on WebKitGTK — product-engineer/architect own that spike). File icons by extension (reuse the single icon set, §1.7). Git decorations: `M` (modified, amber), `U` (untracked, green), `D` (deleted, strikethrough+red) as colored single-letter badges next to filename — redundant-coded by letter, not color alone (a11y). Inline search filters the tree in place (§10.6 AC).
- **Editor tabs:** Monaco, VS Code-familiar tab strip (Nielsen #4 — literally reuse the convention users already know from the SRS's own "resemble VS Code" framing for this surface specifically, §10.5/§10.7). Unsaved-state dot on tab — but per AC, edits write to disk immediately, so this is more "recently changed" indicator than a dirty flag; exact semantics to confirm with architect once the immediate-write behavior is implemented (no debounce vs. on-blur — flag for architect, not a UX call). Diff view intentionally absent (out of scope v1, confirmed in project-context).
- **Terminal region:** same live PTY/xterm.js instance as the card (not a second terminal — one session, one PTY, consistent with the business rule "must not fork session state"). Resizes with the panel; standard split-pane drag handle between editor and terminal.
- **Metadata/git/context bar:** condenses the card's status/branch/context/duration elements (§2.1 items 4,5,6,8) into a single dense strip — same data source and thresholds as the card (§2.4), never a second competing display convention.
- Split panes (explorer|editor width, editor|terminal height) are user-resizable, persisted per session/View like the rest of the layout engine (§10.8) — same 60 FPS constraint applies (§7).

---

## 6. Accessibility acceptance criteria (WCAG 2.2 AA — POUR)

Binding, testable by tester. Applies to all Phase 1 surfaces (dashboard, card, launch flow) at ship; Expanded Workspace inherits the same criteria when built in Phase 2.

**Perceivable**
- AC-A1: All body text meets ≥4.5:1 contrast against its background; all large text (≥18px/24px bold+) meets ≥3:1. Verify specifically: card secondary text (`color.muted`/`color.body` on `color.surface.card`), status labels, context-usage percentage text, and the primary-button text/background pairing (`on-primary` on `accent.600` — confirmed ~5.1:1 in §1.1; do NOT substitute `accent.500`, which measures only ~3.3:1).
- AC-A2: No information is conveyed by color alone. Verify: status (dot+text label+left-border+icon-shape for crash), context-usage band (bar+numeric%+weight-bump at red), notification presence (icon+ring+sidebar badge count), git decorations (letter+color).
- AC-A3: All icons that carry meaning (status dot, notification bell, git decoration, branch icon) have an accessible text equivalent (`aria-label` or adjacent visible text) — icons are never the sole carrier of information for assistive tech.
- AC-A4: Live-updating regions (status, duration, context %) use `aria-live="polite"` so screen-reader users get non-intrusive updates without a full page re-announcement; crash/needs-input transitions use `aria-live="assertive"` since they're time-sensitive (Nielsen #1 applies equally to AT users).

**Operable**
- AC-B1: Every interactive element (cards, buttons, nav items, form fields, tabs) is reachable and operable via keyboard alone — no mouse-only interaction anywhere in Phase 1 scope, satisfying §18 "keyboard-first navigation."
- AC-B2: Visible focus indicator on every focusable element, using `color.focus.ring` (distinct hue from accent, §1.1) at minimum 2px outline with sufficient contrast against all surface colors it can appear on (verify against `color.canvas`, `color.surface.card`, `accent.100`).
- AC-B3: No keyboard traps — the embedded terminal (xterm.js) must have a documented, discoverable key combo to move focus out to the rest of the app (e.g. `Esc` then `Tab`, or a "click outside" equivalent reachable by keyboard) since terminals naturally want to capture all key input; this must be explicitly tested, not assumed.
- AC-B4: All interactive hit targets ≥24×24px (icon buttons, badges that act as filters, overflow menu triggers) — undersized targets like the `[×]` modal close or notification icon cluster must be verified in implementation, not just visually assumed from the wireframe spacing.
- AC-B5: Launch flow is fully operable via keyboard: Tab through folder field → recent list → profile radios → Launch button; Enter submits the focused step's primary action; Esc cancels from any step.
- AC-B6: No motion/animation exceeds WCAG's flash threshold (obviously true for this design — no strobing — but stated explicitly as a gate); all transition tokens (§1.6) respect `prefers-reduced-motion: reduce`.
- AC-B7: Global search (`⌘K`/`Ctrl+K`) is reachable both via the documented shortcut and via a visible, tabbable sidebar entry — shortcut is an accelerator, never the only path (Nielsen #7 without violating operability for users who can't use chorded shortcuts).

**Understandable**
- AC-C1: Every form input (folder path field, View name field, any Settings input) has a persistent visible label (not placeholder-only text, which disappears on input and fails WCAG 3.3.2 in spirit).
- AC-C2: Error messages are plain-language, state what went wrong, and state the way out (verified concretely in §4.2's launch-failure copy) — never a raw error code or stack trace surfaced as the primary message.
- AC-C3: Interactive components behave predictably and consistently: one modal pattern, one card pattern, one badge pattern reused everywhere they recur (cross-check during implementation that no second visual convention for "status" or "error" sneaks in elsewhere in the app).
- AC-C4: Destructive/irreversible actions (kill a running session, delete a View) require an explicit confirm step with the consequence stated in plain language; non-destructive actions (cancel a modal, remove-from-view) never show a needless confirm dialog.

**Robust**
- AC-D1: Semantic HTML/ARIA roles used correctly: session grid is a `list`/`listitem` structure (or `role="grid"` if implemented as an actual grid widget with arrow-key navigation — architect/senior-dev to pick one and apply consistently), modals use `role="dialog"` + `aria-modal="true"` + labelled by their title, tabs in the workspace use `role="tablist"`/`tab`/`tabpanel`.
- AC-D2: Status/notification state changes are exposed to assistive tech via ARIA state attributes (e.g. `aria-current`, custom `data-status` mapped to an `aria-label`), not just a CSS class swap invisible to the accessibility tree.
- AC-D3: Focus order follows visual/logical reading order in every screen (profiles bar → sidebar → main content → status bar on the dashboard; folder → profile → actions in the launch modal) — verified by tabbing through each screen top-to-bottom, left-to-right.

---

## 7. Interaction constraint — 60 FPS drag/resize (layout engine, §10.8/§15)

Not a visual spec item but a binding constraint on how the Phase 2 layout engine (card drag, resize, group reorder) must be implemented, flagged here so architect/senior-dev design the data flow around it from the start rather than retrofitting:

- Drag/resize must run off the React render cycle for the duration of the gesture — transform via CSS `transform: translate()/scale()` (GPU-composited) during the drag, committing the final grid position/size to state (and triggering a persist-to-SQLite write, §14) only on drag-end/resize-end, not on every pointer-move frame. Continuous state writes during a drag would both blow the 60 FPS budget and hammer SQLite unnecessarily.
- `react-grid-layout` (already the Project Plan §17 recommended library) supports this pattern natively — do not hand-roll a second drag implementation; if `react-grid-layout` can't hit 60 FPS on WebKitGTK/Linux in the product-engineer's rendering spike (project-context Constraints flags this risk explicitly for Monaco + virtualized tree, and the same WebKitGTK compositing concerns apply to drag), that is a product-engineer/architect spike finding to resolve, not a design change — this spec's requirement is the target FPS and the "one drag pattern" consistency rule, not the library choice itself.
- Visual feedback during drag: dragged card gets `shadow.md` lift + slight scale (1.02) + reduced opacity on the placeholder it left behind — standard direct-manipulation affordance (Nielsen #1, the system shows exactly what's being moved and where it'll land).
- This constraint is Phase 2 scope per the scope note at the top of this doc; called out now so the underlying card component (Phase 1) is built with a stable, transform-friendly DOM structure from day one rather than needing a rewrite when drag lands.

---

## Heuristic self-check (Nielsen's 10)

1. **Visibility of system status** — met: live status dot/label, live-updating context bar and duration, skeleton loading state, launch-flow spinner, toast confirmation on session creation, aria-live regions.
2. **Match between system and real world** — met: plain-language status labels ("Needs Input," not "SIGSTOP"), folder-picker uses OS-native convention, profile chips use user's own profile names, launch failure copy avoids jargon.
3. **User control and freedom** — met: Esc/Cancel at every launch step with no forced confirm, remove-from-view vs. destructive-delete kept distinct, notification-dismiss doesn't erase the underlying record (still in Notifications panel/History).
4. **Consistency and standards** — met: single icon set, single modal pattern, single badge/status pattern, VS Code-familiar tab convention reused deliberately in the one surface (Expanded Workspace) where that mental model is explicitly invoked by the SRS itself.
5. **Error prevention** — met: Next/Launch disabled until valid folder chosen, inline path-validation before submit, usage-limit warning shown before launch (not after failure), double-launch prevented via disabled button state.
6. **Recognition rather than recall** — met: recent-folders list, last-used-profile default, notification icons discoverable rather than requiring the user to remember which card had an issue, visible sidebar nav (not hidden behind a menu).
7. **Flexibility and efficiency** — met: keyboard shortcuts (`⌘K` search, Tab-driven launch flow, Enter-to-submit), profile-bar chips double as quick filters, recent folders skip the picker round-trip for repeat users.
8. **Aesthetic and minimalist design** — met: dense-but-calm spacing scale, motion reserved for state communication not decoration, single accent color used sparingly, no auto-dismissing/interrupting elements for routine events (update check is a quiet status-bar dot, not a modal).
9. **Help users recognize, diagnose, recover from errors** — met: launch failure keeps user's inputs and states cause+fix in plain language; crashed-session card preserves terminal scrollback so the user can diagnose what happened; empty states always include the next action, not just an empty message.
10. **Help and documentation** — partial/deferred: no in-app help/docs system is specified in the 15 user stories or SRS §10 (and Command Palette / help overlays are explicitly out of scope per project-context "Out of scope"). Recommendation logged, not built: a lightweight `?` affordance near Settings linking to external docs/README would satisfy this heuristic cheaply in a later phase — flagging to architect/product-engineer as a possible low-cost backlog item, not adding it to Phase 1/2 scope unilaterally since it isn't traceable to a current story.

---

## Decisions log (UX-owned, for project-context.md cross-reference)

- **Context-usage thresholds (resolves project-context Assumption #4):** Green 0–59%, Yellow 60–79%, Orange 80–92%, Red 93–100%. Notification fires once at the 80% (orange) crossing and once more at 93% (red) if still unresolved; not continuously. Rationale: asymmetric bands — wide safe zone, narrowing bands as truncation risk compounds — and a single re-fire avoids alert fatigue while still catching the case where a user dismissed the first warning. This is now the canonical value; implementation must hardcode it once, in a shared constants module (coding-standards Non-negotiables), not re-derive it per component.
- **Finished-session card lifecycle:** cards for `finished` sessions persist in the live View grid (dimmed) until the user explicitly removes them, rather than auto-vanishing into History — flagged to architect as a confirm-or-override point, not silently assumed.
- **Expanded Workspace opens in-place** (view swap within the single window), consistent with project-context Assumption #6 — this doc does not re-litigate that assumption, just designs to it.
- **Icon set: single library (recommend Lucide)** — flagged so no second icon convention is introduced ad hoc during implementation.
- **Brand re-grounding in `DESIGN-claude.md` (2026-07-16):** replaced the invented terracotta/warm-neutral palette with Claude's real cream/coral/dark-navy tokens. Kept: coral accent, cream canvas/card/hairline ramp, dark-navy family (now used specifically for terminal/editor regions), JetBrains Mono (already matched), radius scale (4/6/8/12/16/pill, replacing the old 6/10/16). Rejected: the 96px marketing section spacing and 64px serif display type — both are marketing-page scale, incompatible with §11's "dense information presentation" mandate and with the "native, not web-app" framing of §5/§11. **No serif anywhere in CMC** — deliberate, not an oversight (see §1.4).
- **Primary button color correction:** default (resting) primary-button background is `accent.600` (#A9583E), not the lighter signature coral `accent.500` (#CC785C) — white text on `#CC785C` measures ~3.3:1, below AA's 4.5:1 for CMC's 14px button label; `#A9583E` measures ~5.1:1 and passes. `accent.500` is kept for non-text/large-surface brand touches only (links, icons, dots).
- **Contrast bug found and fixed in the old system, not just the new one:** the old `neutral.400` (#A89C82), used for `text.xs` timestamps/meta chips, was never checked against AA in the original pass and measures the same ~3.2:1 failure class as its replacement `muted.soft` (#8E8B82). Both now correctly excluded from text use — timestamps/meta use `color.muted` (#6C6A64, ~5.1:1) instead.
