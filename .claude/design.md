# Design — Claude Mission Control (CMC)

Owner: ux-designer. Devs build from this; tester verifies the accessibility AC. Source of truth for WHAT/WHY: `.claude/project-context.md`. Layout/UI-language mandate: `Project Plan.md` §11–§13.

Scope note (delivery phasing, per SRS §23 and product-engineer's Phase 1 plan): design system, Session Card, Primary Dashboard, and Launch Flow were specified at full build-ready detail for Phase 1 (walking skeleton), and shipped. **Updated 2026-07-16 (architect request, Phase 2 planning):** Expanded Workspace (§5), the Layout Engine (§6), Views UI (§7), and Groups UI (§8) are now *also* specified at full build-ready detail — states, wireframes, interaction/keyboard behavior, empty/loading/error states, and testable accessibility AC — matching the rigor of §2–§4. Nothing here designs past the 15 user stories; anything not traceable to a story/AC is flagged, not built (see the open-questions flags called out inline and summarized in the Decisions log).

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

All tokens are named for direct mapping into `tailwind.config.ts` (`theme.extend`). Values are the ux-designer's recommendation; architect/senior-dev may adjust exact hex/px during implementation but must preserve the *roles* and *relationships* (e.g. contrast ratios, the 4-step spacing rhythm) — do not introduce a second token system alongside this one. **This applies to Phase 2 surfaces (§5–§8) exactly as much as Phase 1 — every color/spacing/radius/motion value used below is drawn from this section, none invented.**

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
- All status/context colors must still be checked against the specific surface they sit on at implementation time; where a status color sits on `surface.card` background, use the text-safe darker variant for the label and reserve the saturated value for the dot/icon only — never rely on the dot's color alone (see a11y §9). **Note for §5's dark-surface regions (Explorer/Editor):** the same status/semantic hexes sit on `color.surface.dark`/`color.surface.dark-elevated`, not `canvas` — recompute against those specific backgrounds at implementation time rather than assuming the light-mode numbers above carry over unchanged (see AC-A5).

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

All motion tokens must be wrapped so `@media (prefers-reduced-motion: reduce)` collapses them to ≤1ms (a11y, see §9). Drag/resize interactions (§6 layout engine) are excluded from token-based easing — they must track the pointer 1:1 every frame; see §6.5 for the 60 FPS constraint.

### 1.7 Iconography

Single icon set only (recommend Lucide — MIT-licensed, matches a clean/minimal geometric style consistent with §11; avoid mixing icon libraries — a second convention creeping in here is one of the most common silent DRY violations in UI code). Icon sizes: `icon.sm`=14px (inline with `text.xs`/`text.sm`), `icon.md`=16px (default, buttons/nav), `icon.lg`=20px (empty-state illustrations, modal headers). Already the confirmed Phase 1 choice — `lucide-react` (D16 point 3); §5–§8 below reuse the exact same package, never a second icon library for file-type/git/tree/splitter iconography.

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

Footer actions: `Expand` (primary, opens Expanded Workspace §5) always present; secondary icon-buttons for Pause/Kill (if running) and an overflow `⋯` menu (Pin, Move to Group, Copy Path, Copy Branch, Open in File Manager, Remove from View — remove-from-view is NOT delete/kill, consistent with "groups are visual only," Nielsen #3 user control). **Phase 2 wires Pin (§6.3) and Move to Group (§8.2) — both render today as disabled placeholders (D16 point 5); this update specifies their real behavior, superseding the placeholder.**

### 2.2 Status states (state machine)

| State | Dot color | Label | Trigger | Notes |
|---|---|---|---|---|
| `just-launched` | `color.status.justLaunched` (blue) | "Just Launched" badge, pill, top-right of title row | Detected external `claude` process not started via CMC (story 1 AC) | Badge persists until user's first interaction with the card (click/expand) OR CMC successfully attributes it a title — then it quietly becomes `running`. Never auto-dismisses on a timer (that would hide state changes the user hasn't seen — violates Nielsen #1). |
| `running` | `color.status.running` (green) | "Running" | PTY active, Claude actively producing output | Default state after launch. |
| `needs-input` | `color.status.needsInput` (amber) | "Needs Input" | Claude is idle waiting on a prompt (detected via PTY output pattern / idle heuristic — architect to define signal) | Triggers notification (story 9). Card gets a highlighted left border (`3px solid color.status.needsInput`) in addition to the dot — redundant coding so it's not color-only (a11y §9). |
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

**Visual rendering:** horizontal bar (`radius.sm`, height 6px, full card width) + numeric label `<percent>% · <current>/<max tokens, abbreviated e.g. "82.4K/128K">`. Bar fill color is the band color; bar track is `color.hairline`. Percent text always rendered alongside the bar — color is reinforcement, never the sole signal (a11y §9). At red band, the numeric label additionally goes `font.medium` (weight bump, not just color) so it's distinguishable in grayscale/high-contrast modes too.

### 2.5 Card sizing / responsive behavior

Default card: 320px min-width × auto-height (terminal region flexes), used in the CSS-grid/`react-grid-layout` cell system (§6). Minimum functional size when user shrinks a card (Phase 2 resize, §6.2): 240×180px, below which the terminal region collapses to a "N lines hidden — expand to view" affordance rather than rendering an unreadably tiny xterm instance (constrained/degraded state, not a broken one).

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
- **Sidebar** (left, per §12): Views list (user-created, unlimited per story 7 — full create/rename/delete/reorder flow now specified in §7), History, Notifications (with unread-count badge), Settings. Active View is visually marked (accent-100 background + accent-500 left bar, `radius.sm`). Global search entry point pinned at top of sidebar (story 13), `⌘K`/`Ctrl+K` shortcut surfaced inline as a hint (Nielsen #7).
- **Session grid** (main area): grouped per current View's grouping (default Folder, story 8; full Group/Sort/Filter control spec now in §7.3/§7.4, full Groups behavior in §8). Each group is a labeled, collapsible section (§6.4 collapse/reorder). Within a group, cards lay out in a responsive multi-column grid (CSS grid `auto-fill, minmax(320px, 1fr)`).
- **Status bar** (bottom, per §12): live counts (sessions, profiles), app version, and the non-blocking update-available indicator (§10.16) — a quiet dot, never a modal interrupt for a routine update check (Nielsen #8, don't compete with essentials). **Persists across both the Dashboard and the Expanded Workspace (§5)** — it's global app chrome, not Dashboard-specific, so the user's basic "is the app alive/current" status never disappears mid-task.

### 3.2 Empty states (required — not optional per instructions)

- **No sessions at all (first run):** Grid area shows a centered empty-state panel: icon + "No sessions yet" + one sentence ("Launch your first Claude Code session to see it here.") + the same `+ New Session` primary button, duplicated inline so a first-time user isn't forced to hunt for the top-bar button (Nielsen #6). No profiles bar chips yet only if zero profiles are discoverable — in that case the empty state instead reads "No Claude profiles found" with guidance text pointing at `~/.claude` setup (this is a setup/error-adjacent empty state, distinct copy from the zero-sessions case).
- **View has zero sessions matching its filter** (e.g. a "Needs Input" View when nothing needs input): centered message "Nothing needs input right now" + a muted illustration — deliberately calm/positive framing, not styled like an error, since an empty filtered view is good news, not a failure state (real-world match, Nielsen #2).
- **Search with zero results:** "No matches for '<query>'" + suggestion to check History or clear filters — always give a way out (Nielsen #3/#9).

### 3.3 Notification highlight state

A card with an unresolved notification gets: (a) the icon cluster badge (§2.3), (b) a 2px accent-toned glow ring around the card (`box-shadow: 0 0 0 2px color.status.needsInput` or the relevant trigger's color), and (c) if the card is off-screen in a long scrolling grid, its group header shows a small count badge so the user knows to scroll there (Nielsen #1, status visible even when the source isn't in viewport — this exact badge is formalized as part of the group-header anatomy in §8.3). Ring uses the *triggering* state's color (needs-input=amber, crash=red, context/limit=orange) so glancing at ring color alone hints at urgency — reinforced, not sole, since the icon + label are always present too.

### 3.4 Loading / in-progress state

Cold start must produce a populated dashboard in <2s (story 1 AC / §15). While session discovery is running (should be near-instant, but the state must exist for slow-disk/many-repo edge cases): grid shows skeleton card placeholders (shimmer, `color.surface.card`→`color.hairline` pulse, `motion.slow`) equal to a plausible count, not a spinner-only blank screen — skeletons communicate "structured content incoming" (Nielsen #1) and prevent layout jump when real cards resolve. **This exact shimmer treatment is reused for the Explorer's loading state in §5.2a** — one loading-skeleton convention, not a second one invented for the workspace.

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

## 5. Expanded Workspace — full build-ready

Maps to story 5/6/7, Project Plan §13, §10.5–§10.7, and business rule "a Session is unique — nothing ever forks session state." Opens in-place (single-window view swap per project-context Assumption #6, not a new OS window) via `motion.slow` transition where the card visually "grows" into the full workspace (spatial continuity — Nielsen #6, the user doesn't lose the mental model of which session they're looking at).

**Scope boundary (Assumption #8):** Diff View is explicitly out of v1 scope — no diff icon/action anywhere in this surface (§5.2b restates this at the point it's most tempting to add one).

### 5.0 What replaces what — the view swap

Expanding a card swaps the *entire main content region* (Profiles bar + Sidebar + Session grid) for the Workspace layout below; the Status bar (§3.1) persists unchanged top-level chrome, since it's global app state (version, counts, update dot), not Dashboard-specific — **this is a UX decision worth flagging to architect as a layout-composition call**, not strictly mandated by the SRS wireframe, but recommended so the user never loses the "app is alive" signal mid-task. Only one workspace can be open at a time (opening a second session's workspace while one is already open replaces it, doesn't stack) — consistent with "single-window" (Assumption #6) and avoids an ambiguous multi-workspace navigation model that isn't a story.

### 5.1 Wireframe

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← Back      Refactor auth middleware                    ●Running     [⋯]   │  header: back · title · status · overflow
│             ~/dev/cmc-backend                                              │
├───────────────┬──────────────────────────────────────────────────────────┤
│ EXPLORER  🔍   │  middleware.ts ●   auth.test.ts ×   3 more ▾              │  tabs (Monaco), overflow dropdown
│ ▾ src/         │ ┌──────────────────────────────────────────────────────┐ │
│  ▾ auth/       │ │  1  import { Request } from 'express'                │ │
│   M middleware │ │  2                                                    │ │
│    .ts         │ │  3  export function auth(req: Request) {             │ │
│    U test.ts   │ │ ...                                                   │ │
│  ▸ routes/     │ │                                                       │ │
│  index.ts      │ └──────────────────────────────────────────────────────┘ │
├───────────────┴┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │  ← horizontal split handle
│ $ claude                                                                   │
│ > ...                                                                     │  embedded terminal (same PTY as card)
│ ▊                                                                          │
├────────────────────────────────────────────────────────────────────────────┤
│ main ⎇  +12 −4   ·  Personal  ·  Context 64% ▓▓▓▓▓▓▓░░░  ·  Started 42m ago │  metadata/git/context bar
└────────────────────────────────────────────────────────────────────────────┘
                ┊
                ┊ ← vertical split handle (Explorer | Editor+Terminal)
```

### 5.2 Panel specs

#### (a) File Explorer

- **Panel width:** default 240px, resizable (see 5.2e), min 160px.
- **Header:** "EXPLORER" label (`text.xs`, uppercase, `color.muted`, matches the sidebar's existing "VIEWS"/section-header treatment — one section-header convention app-wide) + an inline search-toggle icon (🔍, `icon.sm`) at the row's right edge.
- **Search/filter (story 6 AC "inline search"):** clicking the search icon reveals a text input beneath the header (`text.sm`, placeholder "Filter files…"). Filters the tree in place as the user types (~150ms debounce, case-insensitive substring match on filename), auto-expanding ancestor folders of any match so results are reachable without manual expand-clicking. A `×` clear affordance resets the filter; `Esc` while the input is focused clears the filter and returns focus to the search-toggle icon (never leaves the tree in a filtered-but-abandoned state with no visible way out — Nielsen #3).
- **Tree rows:** 28px height (comfortable click target, exceeds AC-B4's 24px minimum), indent `space.4` (16px) per depth. Each row: disclosure chevron (▸ collapsed / ▾ expanded, directories only, rotates via `motion.fast`), file/folder icon (single icon set §1.7 — folder icon for directories, extension-mapped icon for files, generic file icon fallback for unrecognized extensions; the exact extension→icon lookup table is a senior-dev implementation artifact, not enumerated line-by-line here, but MUST draw only from the one approved icon library, never a second icon set introduced "just for file types"), filename (`text.sm`, `color.body`; directories `font.medium`/`color.ink`).
- **Expand/collapse:** click the chevron, or double-click/Enter the row. Expand state is retained for the lifetime of the open workspace (collapsing/reopening the same session later in the same app session remembers it); whether it survives a full app restart is a data-model-cost tradeoff, not a UX requirement — **flagged to architect**, recommend yes if cheap (consistent with §14's "all workspace state persists"), acceptable to skip if it adds meaningful storage/complexity for a low-value detail.
- **Git decorations (story 6 AC):** single uppercase-letter badge (`radius.xs`, `text.xs`/`font.medium`) after the filename — redundant-coded (letter differs per state, never color alone): `M` (Modified, `color.warning.500`), `U` (Untracked/Added, `color.success.500`), `D` (Deleted, `color.danger.500` **and** the filename itself renders `line-through` so the removal reads even in grayscale), `R` (Renamed, `color.muted` text on `color.surface.cream-strong` chip — deliberately neutral rather than reusing a danger/warning/success hue, since a rename isn't itself a risk signal the way modified/deleted/untracked are; hovering/focusing an `R` badge shows the old path via tooltip). A directory with any changed descendant shows a small neutral dot (not a letter — an aggregate, not a specific state) so changes are discoverable without expanding every folder, consistent with Nielsen #8 (don't clutter every ancestor row with every descendant's letter).
- **Virtualization:** the tree is windowed/virtualized — only rows in or near the viewport are mounted — required per project-context's explicit Monaco+virtualized-tree WebKitGTK perf-spike flag. This is a hard requirement on the *behavior* (must stay responsive on large repos), not a mandate on which virtualization library — that choice belongs to architect/senior-dev.
- **Keyboard nav (AC-B10):** `role="tree"`/`role="treeitem"` per the WAI-ARIA Tree View pattern — Up/Down moves focus row-to-row (including into open children/back to parent), Right expands a collapsed folder (or moves into its first child if already expanded), Left collapses an expanded folder (or moves focus to its parent if already collapsed), Enter/Space opens a file (adds/activates its editor tab) or toggles a folder, Home/End jump to first/last visible row.
- **Empty/loading/error states:**
  - *Loading* (initial tree walk, large repos): 6 skeleton rows at depth 0, same shimmer token/treatment as §3.4's dashboard skeleton — one loading-skeleton convention reused, not reinvented.
  - *Empty folder* (e.g. brand-new repo): centered "No files in this folder" (`text.sm`, `color.muted`).
  - *Zero search matches*: "No files match '<query>'" + a "Clear search" link (Nielsen #3, always a way out).
  - *Folder became inaccessible* (deleted/moved/permission changed after the session launched): inline error banner at the top of the Explorer panel, `color.danger.500` text on `color.danger.50`, "This folder is no longer accessible." — the rest of the workspace (Terminal, header, Back button) stays fully usable; this never blocks navigating away.

#### (b) Editor

- **Tab strip** (VS Code-familiar convention, Nielsen #4 — the SRS itself invokes this mental model for this surface specifically): each tab shows file icon (same per-extension mapping as the Explorer — one icon convention, not redrawn per surface), filename (`text.sm`), and a trailing indicator that is either a close `×` (on hover/focus) or the "recently changed" dot (see below) when not hovered/focused. The close control must be reachable via keyboard when a tab has focus (`Delete`/`Ctrl+W`-equivalent or a focusable close button within the tab) — never hover-only (AC-B1).
- **Tab overflow:** when open tabs exceed the strip's width, excess least-recently-used tabs collapse into a trailing "N more ▾" dropdown (rather than unbounded horizontal scroll) — clicking/Enter-selecting an entry from the dropdown swaps that file into the visible strip and activates it. Bounded, discoverable, and reuses the same dropdown-interaction pattern as §7.3's Group/Sort controls (AC-B11) rather than inventing a second overflow mechanism.
- **Opening files:** only from the Explorer (click/Enter a file row, §5.2a) — there is no "+" new-file-creation affordance in v1 (file creation isn't part of any of stories 5–10's AC; flagging as new scope if wanted, not designing it unrequested).
- **Active tab:** lifted `color.surface.card`-on-`color.surface.dark` treatment with a 2px `color.accent.500` bottom border — the same "accent-marks-the-active-thing" convention already used for the sidebar's active View (§3.1) and (per §7.1) every View row — one active-state visual language, reused everywhere something can be "the current one."
- **Editor body:** line numbers (gutter, `color.on-dark.soft` on `color.surface.dark`), syntax highlighting via Monaco's theming (the specific Monaco theme JSON must source its background/foreground from `color.surface.dark`/`color.on-dark` rather than Monaco's own default dark theme colors, so the editor doesn't introduce a third dark-surface hex alongside the terminal's — implementation detail, flagged as a constraint not a literal spec).
- **Find/Replace (story 7 AC):** `Cmd/Ctrl+F` opens Monaco's native find widget (top-right overlay of the editor pane — reuse Monaco's own built-in widget, don't rebuild one); `Cmd/Ctrl+H` (or the widget's own replace toggle) opens replace. Standard Monaco shortcuts apply: Enter/Shift+Enter step through matches, Esc closes the widget and returns focus to the editor body (never traps focus — same AC-B3 spirit as the terminal's own escape requirement).
- **Multiple open files (story 7 AC):** each open file keeps its own Monaco model — switching tabs preserves scroll position, cursor position, and undo history per file (standard Monaco behavior, not lost on tab switch — Nielsen #3).
- **Immediate-write-to-disk semantics (story 7 AC — "edits persist to disk immediately, no explicit save step"):** UX specifies what the user *sees*; the exact write-timing mechanism is an architect/engineering call, not decided here (flagged explicitly per this task's brief). What IS specified: the tab shows a small filled dot (`color.accent.500`, `radius.full`, 6px) — a "**recently changed**" indicator, not a "dirty/unsaved" flag, since nothing in this model is ever unsaved. The dot appears immediately after a write lands, stays visible for a short window (recommend ~2s), then fades via `motion.base`. It functions purely as a passive "yes, that reached disk" confirmation (Nielsen #1) — never implies risk, and is fully hidden while the tab is hovered/focused (that's when the close `×` takes its place, per the tab-strip spec above). **Flag to architect:** the write-trigger itself (every keystroke vs. debounced vs. on-blur) determines exactly when this dot's timer starts — pick one, and put the debounce/timing constant in the shared constants module (coding-standards Non-negotiables) rather than inventing it inside the component.
- **Diff View:** explicitly absent (Assumption #8, confirmed out of scope for v1). No diff affordance anywhere in the tab strip, Explorer context menu, or git-decoration interaction — clicking a modified (`M`) file just opens the plain current file, identical to opening any other file, so the UI never implies a capability it doesn't have (Nielsen #2).
- **Unsupported files:** binary or oversized files Monaco can't render show a plain "Preview not available for this file type" panel instead of a blank or broken editor pane.

#### (c) Terminal split-pane

- **Same live PTY/xterm.js instance as the card** — the existing `Terminal` component (`features/session-card/Terminal.tsx`) is re-parented into the workspace layout on Expand, never re-instantiated as a second xterm client against a second PTY (business rule §9.2, "nothing ever forks session state" — this is as much an architecture note as a UX one, flagged because "build a terminal that looks the same" is the easy wrong path to accidentally take). Scrollback and cursor position carry over exactly because it's the same instance, not a fresh connection.
- **Layout:** full width, bottom region under Explorer+Editor (per §13's wireframe), resizable height via the horizontal split handle between the Editor row and the Terminal row (5.2e). Retains the same 6-visible-line minimum floor as the card (§2.5), with materially more room by default in the workspace.
- **No functional difference from the card's terminal** — keyboard input, mouse support, ANSI colors, copy/paste, resize, scrollback all behave identically (story 3 AC, already covered at the component level; this surface just gives it more room).

#### (d) Metadata / git / context bar

- Single dense strip, full width, bottom of the workspace, `color.surface.soft` background, `text.sm`, items separated by `·`:
  - **Branch chip** — icon + name, `font.mono`; `—` em-dash fallback if not a git repo (same convention as card item 8).
  - **Git diff-stat** — `+N −N` aggregate lines changed across the working tree (via the same `git` shell-out used for branch), `font.mono`, `+` in `color.success.500`, `−` in `color.danger.500`.
  - **Profile chip** — same avatar-circle + name pattern as card item 3.
  - **Context usage** — same bar + percentage pattern and thresholds as §2.4, laid out inline/condensed rather than full-width; same rule that color is reinforcement, never the sole signal (numeric % always shown).
  - **Duration** — "Started `<relative>` ago," same tooltip-for-absolute convention as card item 5.
- This bar condenses card elements 4/5/6/8 into one strip — same data source (the same `Session` query the card reads), same thresholds, never a second competing visual convention for status/context (Nielsen #4). Live-updating fields (context %, duration) use `aria-live="polite"`, same as the card (AC-A4).

#### (e) Split-pane resize, header, transition, back navigation

- **Two resizable splits:** (1) vertical — Explorer width vs. Editor+Terminal width; (2) horizontal — Editor height vs. Terminal height. Each is a splitter with a 4px visible line and an 8px+ grabbable hit area (the grab zone is generously larger than the drawn line — standard splitter convention, satisfies AC-B4's ≥24px target via the padded hit area even though the visual line itself is thinner), cursor `col-resize`/`row-resize` on hover, `color.accent.500` highlight on hover/active/focus so the affordance is discoverable (Nielsen #6).
- **Drag mechanics:** same transform-based, off-render-cycle pattern as card resize (§6.5) — track the pointer 1:1, commit the final size to state (and persist) only on drag-end, never on every pointer-move frame (60 FPS budget).
- **Minimum pane sizes** (hard clamp, not a squish into unreadable content — consistent with the card's own minimum-size philosophy, §2.5): Explorer ≥160px, Editor ≥280px, Terminal ≥120px height.
- **Keyboard resize alternative (mandatory — AC-B9):** each splitter is a focusable `role="separator"` element with `aria-orientation` and `aria-valuenow`/`aria-valuemin`/`aria-valuemax` reflecting the split. Left/Right arrow (vertical splitter) or Up/Down arrow (horizontal splitter) resizes in fixed steps (recommend `space.4`/16px per press, Shift+arrow for a larger `space.16`/64px step); Home/End jump to the min/max clamp. This is the exact same keyboard-resize convention used for card resize (§6.6) — one pattern, reused, not reinvented per surface.
- **Persistence:** both split ratios persist per session, and the user's last-used ratio becomes the default for the next workspace opened in the same View (matches "Layouts persist per View," story 8 AC). Exact storage granularity (per-session vs. per-View vs. a single global default) is an architect data-model call — the UX requirement is only that a resize the user makes doesn't silently reset.
- **Card → workspace transition:** on Expand, the clicked card's on-screen rect is the animation's `from` state; `motion.slow` (260ms ease-in-out) scales/translates it to the workspace's full content-area rect while cross-fading the card's compact chrome (footer buttons, notification cluster) out and the workspace header in — spatial continuity so the user tracks which session they're now looking at (Nielsen #6). The terminal region's xterm instance does **not** remount during this transition (per 5.2c) — only its container resizes, so scrollback position survives the transition untouched.
- **Header:** "← Back" (text button, top-left, `text.sm`/`font.medium`, `color.body`, chevron-left icon) is the sole navigation-back control — deliberately not duplicated as a second icon-only "collapse" button elsewhere in the header, keeping one control per action (Nielsen #4; this simplifies the earlier architecture-ready wireframe's dual `[⤢ ⋯]` icon cluster down to a single overflow menu, see below). Status pill reuses §2.2's dot+label exactly. Trailing overflow `⋯` reuses the **same** `OverflowMenu` component/pattern as the card footer (Pin, Move to Group, Copy Path, Copy Branch, Open in File Manager, Remove from View) — one overflow-menu implementation for both surfaces, not two.
- **Back navigation:** clicking/Enter-ing "← Back" returns to the Dashboard with the reverse `motion.slow` transition, restoring the grid's prior scroll position (Nielsen #6, the user doesn't lose their place). `Esc` is a secondary path back to the Dashboard **only when keyboard focus is outside the terminal** — the terminal must retain Esc for whatever the shell/Claude CLI does with it, so workspace-level Esc-to-back is guarded by a focus-scope check, never firing while the terminal has focus (this is the same keyboard-trap concern already flagged for the embedded terminal, formalized as AC-B3, restated for this specific interaction). Neither path needs a confirm dialog — nothing is destroyed by leaving the workspace view; the PTY keeps running regardless of which surface is currently displaying it (business rule, §9.2).

---

## 6. Layout Engine — full interaction spec (drag, resize, pin, group collapse/reorder)

Maps to story 8, Project Plan §10.8, and the 60 FPS performance budget (§15). This section supersedes the former architecture-ready-only version of itself — the FPS constraint is unchanged in substance, now folded into the full visual/keyboard interaction spec devs build against.

### 6.1 Card drag (reorder within/across groups)

- **Trigger:** pointer-down + move past a small drag threshold (~4px, avoids accidental drags on ordinary clicks) on a dedicated drag-handle grip — a small 6-dot icon (`icon.sm`, `color.muted`), visible on card hover/focus, positioned at the card header's left edge next to the status dot. The handle is deliberately **not** the whole card body — the terminal region must stay a normal scrollable/clickable surface, not a drag surface, or every terminal interaction would risk starting a drag.
- **Visual feedback while dragging:** the dragged card gets `shadow.md` lift + `scale(1.02)` + reduced opacity (~0.9). Its original grid slot shows a dashed-outline placeholder (`2px dashed color.hairline`, `radius.lg`, `color.surface.soft` fill) so the user sees both what's moving and where it came from. A solid `2px color.accent.500` insertion line (rounded end-caps) shows live where the card will land as the pointer moves — never a silent snap with no preview (Nielsen #1).
- **Cross-group drag:** dragging a card over a different group's header/body highlights that group (`color.accent.50` background) while hovered, signaling a valid drop target before release.
- **Cancel:** `Esc` during a drag returns the card to its original position with no state change (Nielsen #3).
- Transform-only during the gesture, commit-and-persist only on drag-end — see §6.5.

### 6.2 Resize

- **Handle:** bottom-right corner grip (`icon.sm`, `color.muted`, hover/focus-visible), reusing `react-grid-layout`'s own native resize-handle convention rather than a parallel custom implementation.
- Cursor `nwse-resize`; live size tracks the pointer 1:1 (GPU-composited transform, §6.5). Minimum clamp = 240×180px (§2.5's existing floor), enforced during the drag itself (the handle stops rather than letting the user overshoot and snap back).
- Below-minimum degraded state ("N lines hidden — expand to view," §2.5) applies identically regardless of how the small size was reached — one degraded-state pattern.

### 6.3 Pin

- **Trigger:** the card overflow menu's "Pin" item (§2.1 footer — rendered since Phase 1 as a disabled placeholder per D16 point 5; this section is what wires it).
- **Visual:** pinned cards get a small filled-pin badge (`icon.sm`, `color.accent.500`) in the header next to the status dot — persistent, not hover-only, so "this is pinned" is recognizable at a glance (Nielsen #6).
- **Behavior:** pinned cards are exempt from automatic re-sort (§7.3's Sort control) and automatic reflow (e.g. grid compaction after another card is removed) — they hold the position the user placed them at. Pinned cards remain fully drag/resize-able **by the user directly** — pin exempts a card from the *system's* automatic rearrangement, never from the user's own manual control (Nielsen #3, the user's explicit action always wins over automation).
- **Unpin:** the same overflow-menu item toggles its own label to "Unpin" once pinned — one control with a state-reflecting label, not a second separate item.

### 6.4 Group collapse / reorder

- **Collapse:** each group header (anatomy in §8.3) has a chevron (▾ expanded / ▸ collapsed) — click or Enter/Space toggles. Collapsed groups keep their header visible (label + count) and hide only the card body; height animates via `motion.base`. Collapse state persists per View across restarts (§14).
- **Reorder:** groups use the same drag-handle convention as card drag (6.1), applied to the group header — dragging a header up/down reorders that group within the View, with the same placeholder/drop-indicator visual language, reused rather than reinvented (one drag pattern spans cards §6.1, resize §6.2, and groups here — not three separate implementations).

### 6.5 Performance constraint — 60 FPS

- Drag/resize must run off the React render cycle for the duration of the gesture — transform via CSS `transform: translate()/scale()` (GPU-composited) during the drag, committing the final grid position/size to state (and triggering a persist-to-SQLite write, §14) only on drag-end/resize-end, not on every pointer-move frame. Continuous state writes during a drag would both blow the 60 FPS budget and hammer SQLite unnecessarily.
- `react-grid-layout` (Project Plan §17) supports this pattern natively — do not hand-roll a second drag implementation. If it can't hit 60 FPS on WebKitGTK/Linux in product-engineer's rendering spike (project-context Constraints flags this exact risk), that's a product-engineer/architect spike finding to resolve, not a design change — this spec's requirement is the target FPS and the "one drag pattern" consistency rule (now spanning card drag §6.1, resize §6.2, and group reorder §6.4 — all one implementation), not the library choice itself.
- Group collapse/expand (6.4) and pin-toggle (6.3) are simple state flips, not continuous pointer gestures — they're exempt from the transform-only rule and use the normal `motion.base` token-based transition.
- This constraint also governs §5.2e's split-pane resize (same drag-off-render-cycle requirement, restated there for locality).

### 6.6 Keyboard-operable alternative to pointer drag/reorder — MANDATORY (WCAG 2.5.7 + 2.1.1)

Every drag interaction above (card reorder 6.1, card resize 6.2, group reorder 6.4) **must** have a full non-pointer equivalent. This is a binding accessibility requirement flagged explicitly because pointer-only drag-and-drop is one of the most common accidental accessibility gaps to ship. Spec, following the established WAI-ARIA APG "grab/move/drop" pattern (the same pattern reused for the split-pane keyboard resize in §5.2e):

- **Card reorder:** the drag-handle grip (6.1) is a real focusable `button` (`aria-label="Reorder <card title>"`, reachable via Tab). Enter/Space enters "move mode" for that card — visually, the same lift/shadow treatment as pointer-drag, and an `aria-live="polite"` announcement: "Moving `<card title>`. Use arrow keys to reposition, Enter to drop, Escape to cancel." While in move mode: Arrow keys move the card one grid position per press (same live drop-indicator as pointer drag); Enter commits (same persist-on-commit rule, §6.5); Escape cancels, reverting to the pre-move position. Only one card can be in move mode at a time — this is the *good* kind of temporary focus containment (a modal-like operation the user deliberately entered and can always Escape out of, not an accidental trap).
- **Card resize:** the resize handle (6.2) is likewise a real focusable `button` (`aria-label="Resize <card title>"`). Enter/Space enters resize mode (same announce pattern); Arrow keys grow/shrink by one grid-cell step (Shift+Arrow for a larger step — same step-scaling convention as §5.2e's split-pane keyboard resize); Enter commits, Escape cancels/reverts.
- **Group reorder:** identical pattern applied to the group header's drag handle — move mode, arrow keys reposition among siblings, Enter commits, Escape cancels.
- The keyboard path must produce the **exact same end state** (grid position, size, group order) as the pointer path — one interaction model with two input methods, not two different feature sets (Nielsen #4 applied to input modality, not just visuals).
- Testable as AC-B8 (§9).

---

## 7. Views UI — full build-ready

Maps to story 9 (unlimited custom Views, each owning groups/layout/filters/sorting independently) and the Group/Sort control row already sketched in §3.1's wireframe. Phase 1 shipped exactly one static "All Sessions" entry with no creation UI (D17 point 5); this section specifies the create/rename/delete/reorder flow and the per-View controls that wire in now.

### 7.1 Sidebar Views list

- **Location:** unchanged from §3.1 — a "VIEWS" section header (`text.xs`, uppercase, `color.muted`, the same section-header treatment already built in `Sidebar.tsx`), a list of View rows, then a "+ New View" affordance as the list's final row.
- **Each View row:** label (`text.sm`), plus a trailing overflow `⋯` (rename/delete) revealed on hover/focus — one overflow-menu convention reused from the card (Nielsen #4), not a permanent row of icon buttons (keeps the sidebar calm, Nielsen #8).
- **Active View indication:** reuses §3.1's existing accent marking exactly — `radius.sm` row background `color.accent.100`, left border `2px color.accent.500`, `aria-current="true"` (already built for the "All Sessions" row) — every additional View row gets the identical treatment when active, no second "active" visual language.
- **Reorder:** a drag handle using the same grip-icon + keyboard-move-mode pattern as §6.6's group reorder (one drag/reorder convention spanning cards, groups, and Views — not a fourth bespoke one). Order persists (§14).

### 7.2 "+ New View" flow

- **Trigger:** click/Enter the "+ New View" row (`text.sm`, `color.accent.600`, `+` icon prefix — visually distinct from real View rows so it reads as an action, not a data row, consistent with how `+ New Session` is styled).
- **Inline creation, not a modal:** activating it inserts an editable text row directly into the list (pre-focused input, placeholder "View name"). Enter confirms/creates; Esc cancels with nothing created. Lower ceremony than the Launch modal is appropriate here — this is a single-field, fully reversible, no-external-side-effect action (Nielsen #7), unlike Launch which involves multiple steps and a real backend PTY. Empty name on Enter is rejected inline ("Give this View a name," `color.danger.500`/`text.xs` below the field) rather than silently creating an untitled View (Nielsen #5).
- **Defaults:** empty (no sessions match until filters are added), grouping = Folder (matches the global default per the business rule "default grouping is by folder unless the user overrides it per-View"), sort = Recent, no filters. The new View becomes active immediately on creation.
- **Rename:** overflow menu → "Rename" reuses the identical inline-edit input, not a second rename-specific dialog.

### 7.3 Per-View grouping / sort / filter controls

Location: directly above the session grid, exactly the row already sketched in §3.1 (`All Sessions ▾   Group: Folder ▾   Sort: Recent ▾`).

- **View switcher** (`All Sessions ▾`): a dropdown mirroring the sidebar's View list for quick-switch without moving focus to the sidebar (Nielsen #7) — same data, a second access point, never a second source of truth.
- **Group control** (`Group: Folder ▾`): options Folder (default) / Repository / Profile / Branch / Status / Custom, 1:1 with Project Plan §10.10 (full semantics in §8.1). Changing it re-clusters the grid live with a `motion.base` cross-fade of group boundaries — existing `SessionCard` elements are reparented/re-sorted, never unmounted/remounted (this is the mechanism behind story 10's "without losing card/PTY state" AC; formalized in §8.1/§8.4).
- **Sort control** (`Sort: Recent ▾`): options Recent (launch time, newest first — default), Name (title, A→Z), Status (Needs Input/Crashed surface first — a "what needs me" ordering), Duration (longest-running first). Sort applies *within* each group, not across the whole grid — grouping is the primary axis, sort the secondary one, avoiding an ambiguous "grouped but also globally sorted" state. Pinned cards (§6.3) are exempt.
- Both dropdowns use `role="listbox"`/`option` semantics (custom-styled is fine visually, native-equivalent keyboard behavior is not optional) — Tab to focus, Enter/Space/Down-arrow to open, Arrow keys to move, Enter to select, Esc to close without changing the selection (AC-B11).

### 7.4 Filter scope

- **Dimensions** (story 9, "Views own their own filters"): status (multi-select: Running / Needs Input / Finished / Crashed / Just Launched), profile (multi-select, discovered profiles), folder/repository (substring text filter against folder path — same search-input treatment as the Explorer's inline filter, §5.2a, one filter-input convention reused), branch (substring text filter). No content/terminal-output filtering — out of scope per Assumption #7 (search/filter is metadata-only, not full-text).
- **UI:** a "Filters" icon button beside the Group/Sort row, badge showing the active-filter count when >0 (Nielsen #1/#6 — the user should never be surprised why a View looks sparse), opens a small popover with the controls above. Active filters render as removable chips (`× <label>`) below the Group/Sort row so they stay visible without reopening the popover (Nielsen #6, same rationale as the Profile-bar chips in §3.1).
- **Combine logic:** AND across dimensions, OR within a multi-select dimension (e.g. "Running OR Needs Input" AND "profile = Work") — stated explicitly since silent AND/OR ambiguity is a common source of "why isn't my session showing here" confusion; the filter popover's footer carries a one-line hint ("Matches ALL selected filters") so this is legible to the user, not just to this spec.

### 7.5 Delete-View confirm (AC-C4)

- **Trigger:** overflow menu → "Delete View." Uses the destructive-confirm pattern already established by the card's Kill-session flow (`window.confirm`-gated in Phase 1, D16 point 6) — **flagging a DRY point to architect/senior-dev:** Phase 2 should build one reusable confirm-modal component and have Delete-View/Delete-Group (§8.2) and Kill-session all route through it, rather than each surface growing its own bespoke `window.confirm` call.
- **Confirm copy** (plain-language, states the actual consequence explicitly — a common point of user anxiety): **"Delete '`<View name>`'? Sessions in this View keep running, and their History is kept — only this View's layout and groups are removed."** This directly restates the business rules "groups are visual-only" and "History is permanent, independent of Views, and survives View deletion" as user-facing copy (Nielsen #2).
- **Must NOT:** delete History entries for sessions that appeared in the View, kill/close any running session, or remove sessions from other Views they also belong to (a session can match multiple Views simultaneously — Views are filtered/grouped/sorted lenses over one shared session set, never an ownership relationship).
- **Cannot delete the last View** — with exactly one View remaining, "Delete View" is disabled (not hidden — Nielsen #6, visible-but-inert is more informative than vanishing) with a tooltip "Can't delete your only View."
- **Deleting the active View** switches the user to the next View in the sidebar list (or the sole remaining View) — never leaves the UI pointed at a now-deleted View.

### 7.6 What persists per View

Restating story 9's AC as an explicit field list, since this is exactly the kind of thing that gets silently under-scoped: View name, grouping mode + which custom-group set if `Custom` (§8), sort mode, active filters (§7.4), card layout (grid positions/sizes, §6), per-group collapse state (§6.4), View list order (§7.1). **Pin is treated as per-card/global, not per-View** — a card's "pinned" state travels with the session everywhere it appears, since a card's identity is the session itself, not a View-scoped preference; flagging this as a UX recommendation open to an architect override if the data model makes per-View pin materially cheaper or more correct.

---

## 8. Groups UI — full build-ready

Maps to story 10 (default folder grouping; Repository/Profile/Branch/Status/Custom alternatives; re-grouping without losing card/PTY state) and business rule "groups only organize sessions visually."

### 8.1 Grouping switcher

This is the `Group: Folder ▾` control from §7.3 — full option semantics:

- **Folder** (default): one group per distinct folder path — existing Phase 1 behavior (`groupSessionsByFolder`), group label = folder's last path segment (D17 point 4), unchanged.
- **Repository**: one group per git repo root (distinct from folder — a repo can contain multiple session folders/worktrees). Sessions whose folder isn't inside a git repo fall into the same `Ungrouped` fallback bucket/label already established for folder-grouping (`UNGROUPED_LABEL`) — reused verbatim, not a second "no group" label.
- **Profile**: one group per Claude profile; group label = profile name with the same avatar-chip icon used on the card (§2.1 item 3).
- **Branch**: one group per git branch name; non-repo folders fall into `Ungrouped`.
- **Status**: one group per §2.2 status value. Group order is fixed by urgency — Needs Input, Crashed, Just Launched, Running, Finished — rather than alphabetical, so the most actionable groups surface first (Nielsen #6/#7).
- **Custom**: see §8.2.

Switching grouping is instant and live, with no confirm dialog (non-destructive, reversible — Nielsen #8). Group boundaries redraw with a `motion.base` cross-fade. **`SessionCard` components are reparented/re-sorted, never unmounted+remounted, by a re-group** — this is the literal mechanism behind story 10's "without losing card/PTY state" AC, since the terminal's xterm instance and its PTY connection live in the card component's own lifecycle, independent of which group-section currently contains it in the DOM. Flagging this explicitly to architect/senior-dev since it's the one implementation detail this AC actually hinges on — a naive `key`-based remount on group change would silently violate it.

### 8.2 Custom group create + assign

- Only relevant when Group mode = Custom. The first time a View switches to Custom with no custom groups defined yet, the grid shows one implicit "Ungrouped" bucket containing every session, plus a persistent "+ New Group" affordance (same visual treatment as §7.2's "+ New View" row) at the top of the grid area.
- **Create:** click/Enter "+ New Group" → an inline-editable group header appears (same inline-text-input pattern as View creation, §7.2) — Enter confirms (empty name rejected inline, same validation copy pattern), Esc cancels.
- **Assign / move a card to a group — this wires the card overflow menu's "Move to Group" item, currently a disabled placeholder (D16 point 5, `OverflowMenu.tsx`):** selecting it opens a submenu/popover listing the current View's existing custom groups + a "+ New Group" option inline at the bottom (so create-while-assigning is one motion, not two round trips) + "Ungrouped" to explicitly move a card out of any group. Selecting a destination reparents the card immediately (`motion.base`, same non-destructive live update as a grouping-mode switch) — no confirm needed (reversible, Nielsen #8).
- **Drag-to-assign** is the second entry point: dragging a card (§6.1) onto a different group's header/body while Group mode = Custom reparents it identically — the menu path and the drag path are two inputs for one operation (Nielsen #4), not two different behaviors.
- A card belongs to exactly one custom group at a time (moving it removes it from its previous one) — consistent with "groups are visual-only organization," not a tagging system. A session discoverable multiple ways is what multiple Views (§7) are for, not multi-group membership within one View.
- **Deleting a custom group** (group header overflow, §8.3) moves its cards to "Ungrouped" — never deletes/kills the underlying sessions (same business-rule restatement as View deletion, §7.5). Confirm copy: **"Delete '`<group name>`'? Its sessions move to Ungrouped — nothing is closed."**

### 8.3 Group header anatomy

```
┌───────────────────────────────────────────────────────────────┐
│ ⠿  ▾  cmc-backend/                                    (2)  ⋯   │
└───────────────────────────────────────────────────────────────┘
  │   │  │                                               │   │
  │   │  label (text.md/font.medium, color.ink,          │   overflow ⋯ (Rename*, Delete*,
  │   │   truncate + tooltip, same convention             │    Collapse — *Custom-groups only)
  │   │   as card title)                                  count badge (text.xs, color.muted,
  │   │                                                    parenthetical; also carries the
  │   collapse chevron (▾/▸, motion.fast rotate,           §3.3 off-screen-notification badge)
  │    click/Enter toggles, §6.4)
  drag handle (⠿ grip, icon.sm, color.muted,
   hover/focus-visible; keyboard reorder via
   §6.6's move-mode pattern)
```

- **Rename** is available only for Custom groups — Folder/Repository/Profile/Branch/Status labels are derived, not user-editable, so this item is absent/disabled outside Custom mode.
- **Delete Group** is Custom-only (§8.2).
- **Collapse** in the overflow menu duplicates the chevron — included for discoverability parity with the card's own footer-button-plus-overflow-menu convention (a control being reachable two ways, chevron and menu, is intentional redundancy for discoverability, not a violation of "one pattern per thing," since both trigger the identical single collapse behavior).
- Header background `color.surface.soft` (matches the sidebar's own section-header treatment — one "section header" convention across the whole app). `radius.md` corners when the group stands alone or is collapsed between others (standard rounded-list-section treatment).
- The count badge doubles as the **off-screen notification indicator** already specified in §3.3 — formalized here as part of the anatomy rather than a one-off aside: if a card with an unresolved notification is inside a collapsed or scrolled-out-of-view group, the badge picks up the triggering state's color treatment so the user knows to look there.

### 8.4 Collapse / reorder / state-preservation

- Collapse and reorder *mechanics* are fully specified in §6.4 — this section is the "what it looks like on a Group specifically" companion, cross-referenced rather than restated.
- **Re-grouping must not lose card/PTY state (story 10 AC)** — restated here as this section's own binding requirement, since it's this section's story: switching Group mode, creating/deleting/renaming a custom group, or moving a card between groups must never cause a `SessionCard`'s `Terminal` subtree to unmount/remount. Applies identically to every group-mutating action listed here (create, delete, rename, move-card, reorder, collapse). A cheap, concrete manual test for implementation/QA: while a session's terminal has actively scrolling output, perform each of these actions in turn and confirm the scrollback position and PTY connection never visibly reset/flash.

---

## 9. Accessibility acceptance criteria (WCAG 2.2 AA — POUR)

Binding, testable by tester. Applies to all Phase 1 surfaces (dashboard, card, launch flow) and — as of this update — all Phase 2 surfaces specified in full above (Expanded Workspace §5, Layout Engine §6, Views §7, Groups §8), not as a vague "inherits the same criteria" note but with the surface-specific AC below.

**Perceivable**
- AC-A1: All body text meets ≥4.5:1 contrast against its background; all large text (≥18px/24px bold+) meets ≥3:1. Verify specifically: card secondary text (`color.muted`/`color.body` on `color.surface.card`), status labels, context-usage percentage text, and the primary-button text/background pairing (`on-primary` on `accent.600` — confirmed ~5.1:1 in §1.1; do NOT substitute `accent.500`, which measures only ~3.3:1).
- AC-A2: No information is conveyed by color alone. Verify: status (dot+text label+left-border+icon-shape for crash), context-usage band (bar+numeric%+weight-bump at red), notification presence (icon+ring+sidebar badge count), git decorations (letter+color, §5.2a/AC-A5).
- AC-A3: All icons that carry meaning (status dot, notification bell, git decoration, branch icon, group chevron, drag-handle grip, splitter) have an accessible text equivalent (`aria-label` or adjacent visible text) — icons are never the sole carrier of information for assistive tech.
- AC-A4: Live-updating regions (status, duration, context %, the Expanded Workspace's metadata/git/context bar §5.2d) use `aria-live="polite"` so screen-reader users get non-intrusive updates without a full page re-announcement; crash/needs-input transitions use `aria-live="assertive"` since they're time-sensitive (Nielsen #1 applies equally to AT users).
- AC-A5 *(new)*: Git decorations in the File Explorer (§5.2a) are never color-only — letter (M/U/D/R) + color + (Deleted only) strikethrough. Because the Explorer sits on `color.surface.dark`, not `canvas`, its `color.warning.500`/`color.success.500`/`color.danger.500`/`color.muted` pairings must be recomputed against that specific dark background at implementation time, not assumed to inherit the light-mode contrast numbers from §1.1.
- AC-A6 *(new)*: The editor's "recently changed" indicator (§5.2b) is never the sole confirmation that a write reached disk — must pair with a non-visual signal reachable via the AC-A4 live-region mechanism (or equivalent), so a screen-reader user gets the same "yes, that landed" confirmation a sighted user gets from the dot.

**Operable**
- AC-B1: Every interactive element (cards, buttons, nav items, form fields, tabs, tree rows, tab-strip items, splitters, drag handles) is reachable and operable via keyboard alone — no mouse-only interaction anywhere in scope, satisfying §18 "keyboard-first navigation."
- AC-B2: Visible focus indicator on every focusable element, using `color.focus.ring` (distinct hue from accent, §1.1) at minimum 2px outline with sufficient contrast against all surface colors it can appear on (verify against `color.canvas`, `color.surface.card`, `color.surface.dark`, `accent.100`).
- AC-B3: No keyboard traps — the embedded terminal (xterm.js, present on both the card and inside the Expanded Workspace §5.2c) must have a documented, discoverable key combo to move focus out to the rest of the app; the Expanded Workspace's Esc-to-Back behavior (§5.2e) must be explicitly guarded so it never fires while the terminal holds focus. Must be explicitly tested, not assumed.
- AC-B4: All interactive hit targets ≥24×24px (icon buttons, badges that act as filters, overflow menu triggers, tree-row chevrons, git-decoration badges, splitter grab zones) — verified in implementation, not just visually assumed from the wireframe spacing.
- AC-B5: Launch flow is fully operable via keyboard: Tab through folder field → recent list → profile radios → Launch button; Enter submits the focused step's primary action; Esc cancels from any step.
- AC-B6: No motion/animation exceeds WCAG's flash threshold (obviously true for this design — no strobing — but stated explicitly as a gate); all transition tokens (§1.6) respect `prefers-reduced-motion: reduce`.
- AC-B7: Global search (`⌘K`/`Ctrl+K`) is reachable both via the documented shortcut and via a visible, tabbable sidebar entry — shortcut is an accelerator, never the only path (Nielsen #7 without violating operability for users who can't use chorded shortcuts).
- AC-B8 *(new)*: Card reorder, card resize, and group reorder (§6.1/6.2/6.4) each have a full keyboard-operable equivalent per §6.6's grab/move/drop pattern — Tab reaches the handle, Enter/Space enters move/resize mode, Arrow keys reposition/resize, Enter commits, Escape cancels and reverts to the pre-gesture state. Binding per WCAG 2.5.7 (Dragging Movements) and 2.1.1 (Keyboard) — verify via an actual keyboard-only walkthrough, not inferred from the pointer implementation.
- AC-B9 *(new)*: Split-pane resize handles (Explorer|Editor, Editor|Terminal — §5.2e) are focusable `role="separator"` elements operable via Arrow keys (per orientation) with `aria-valuenow`/`aria-valuemin`/`aria-valuemax` reflecting the current split — the same keyboard-resize convention as AC-B8, not a separate pattern.
- AC-B10 *(new)*: The File Explorer tree (§5.2a) implements the WAI-ARIA Tree View keyboard pattern in full: Up/Down moves focus, Right expands/descends, Left collapses/moves-to-parent, Enter/Space activates (opens file / toggles folder), Home/End jump to first/last visible row. No mouse-only path to opening a file or expanding a folder.
- AC-B11 *(new)*: Every dropdown/listbox/menu introduced in §5–§8 (View switcher, Group control, Sort control, Filters popover, tab-overflow dropdown, and every overflow menu — card/group/View) is reachable via Tab, opens via Enter/Space/Down-Arrow, is navigable via Arrow keys, selects via Enter, and dismisses via Escape without changing the prior selection — one dropdown-interaction convention reused across all of them.

**Understandable**
- AC-C1: Every form input (folder path field, View name field, Group name field, Explorer search field, any Settings input) has a persistent visible label (not placeholder-only text, which disappears on input and fails WCAG 3.3.2 in spirit).
- AC-C2: Error messages are plain-language, state what went wrong, and state the way out (verified concretely in §4.2's launch-failure copy, and §5.2a's "folder no longer accessible" banner) — never a raw error code or stack trace surfaced as the primary message.
- AC-C3: Interactive components behave predictably and consistently: one modal pattern, one card pattern, one badge pattern, one overflow-menu pattern, one dropdown pattern, one drag/reorder pattern (§6.6) reused everywhere they recur — cross-check during implementation that no second visual convention for "status," "error," "active item," or "drag" sneaks in anywhere in §5–§8.
- AC-C4: Destructive/irreversible actions (kill a running session, delete a View §7.5, delete a custom group §8.2) require an explicit confirm step with the consequence stated in plain language; non-destructive actions (cancel a modal, remove-from-view, move-to-group, re-group, collapse/reorder) never show a needless confirm dialog.
- AC-C5 *(new)*: The editor's immediate-write model never uses "unsaved changes" language anywhere in the UI (tab dot, tooltip, or otherwise) — since nothing is ever unsaved in this model, any copy implying it would actively mislead the user about data-loss risk.
- AC-C6 *(new)*: Delete-View and Delete-Group confirmations (§7.5/§8.2) state the specific consequence in the confirm copy itself (what IS and IS NOT affected), never a generic "Are you sure?" — the exact bar §7.5's own copy is written to meet.

**Robust**
- AC-D1: Semantic HTML/ARIA roles used correctly: session grid is a `list`/`listitem` structure (or `role="grid"` if implemented as an actual grid widget with arrow-key navigation — architect/senior-dev to pick one and apply consistently), modals use `role="dialog"` + `aria-modal="true"` + labelled by their title, tabs in the workspace use `role="tablist"`/`tab`/`tabpanel`.
- AC-D2: Status/notification state changes are exposed to assistive tech via ARIA state attributes (e.g. `aria-current`, custom `data-status` mapped to an `aria-label`), not just a CSS class swap invisible to the accessibility tree.
- AC-D3: Focus order follows visual/logical reading order in every screen (profiles bar → sidebar → main content → status bar on the dashboard; folder → profile → actions in the launch modal; back → header → explorer → tabs → editor → terminal → metadata bar in the Expanded Workspace) — verified by tabbing through each screen top-to-bottom, left-to-right.
- AC-D4 *(new)*: File Explorer tree nodes use `role="tree"`/`role="treeitem"`/`aria-expanded` (folders)/`aria-level`/`aria-selected`; split-pane handles use `role="separator"` with `aria-orientation`; every collapsible header (groups §8.3, collapsed tree folders) exposes its state via `aria-expanded` on the control itself, not a CSS-only class swap — extends AC-D2's rule to every new collapsible/expandable control introduced in §5–§8.
- AC-D5 *(new)*: Card/group "move mode" and resize mode (§6.6) announce their own entry and exit via `aria-live="assertive"` — a mode change that redefines what the arrow keys do is exactly the kind of state a screen-reader user must not silently miss (same rationale as AC-A4's assertive treatment for crash/needs-input).

---

## Heuristic self-check (Nielsen's 10)

1. **Visibility of system status** — met: live status dot/label, live-updating context bar and duration, skeleton loading state, launch-flow spinner, toast confirmation on session creation, aria-live regions, plus (new) the "recently changed" write-confirmation dot (§5.2b), the live drag/drop-indicator and move-mode announcements (§6.1/6.6), and the group off-screen-notification badge (§8.3).
2. **Match between system and real world** — met: plain-language status labels ("Needs Input," not "SIGSTOP"), folder-picker uses OS-native convention, profile chips use user's own profile names, launch failure copy avoids jargon, plus (new) Delete-View/Delete-Group copy states the actual consequence in the user's terms (§7.5/§8.2), and the editor never uses "unsaved" language for a model where nothing is ever unsaved (§5.2b/AC-C5).
3. **User control and freedom** — met: Esc/Cancel at every launch step with no forced confirm, remove-from-view vs. destructive-delete kept distinct, notification-dismiss doesn't erase the underlying record, plus (new) Escape cancels any drag/move/resize gesture — pointer or keyboard — with no state change (§6.1/§6.6), and pinned cards stay manually movable even though exempt from automatic reflow (§6.3).
4. **Consistency and standards** — met: single icon set, single modal pattern, single badge/status pattern, VS Code-familiar tab convention reused deliberately in the workspace, plus (new) one overflow-menu component reused across card/group/View, one dropdown-interaction convention across View/Group/Sort/Filters/tab-overflow, one drag/keyboard-reorder pattern spanning cards/resize/groups/Views/splitters, and one active-item accent-marking convention spanning sidebar Views, dropdown active-View, and editor active-tab.
5. **Error prevention** — met: Next/Launch disabled until valid folder chosen, inline path-validation before submit, usage-limit warning shown before launch, double-launch prevented, plus (new) empty-name rejection on View/Group creation (§7.2/§8.2), and hard min-size clamps on both card resize (§6.2) and split-pane resize (§5.2e) that stop the gesture rather than allowing an unusable state.
6. **Recognition rather than recall** — met: recent-folders list, last-used-profile default, notification icons discoverable, visible sidebar nav, plus (new) active-filter chips stay visible without reopening the Filters popover (§7.4), pinned-card badge is always visible not hover-only (§6.3), and git decorations are visible inline on every changed file rather than requiring a separate "check git status" step.
7. **Flexibility and efficiency** — met: keyboard shortcuts (`⌘K` search, Tab-driven launch flow, Enter-to-submit), profile-bar chips double as quick filters, recent folders skip the picker round-trip, plus (new) the View-switcher dropdown offers a second, faster access point to the same View list already in the sidebar, and Shift+Arrow large-step resizing (§5.2e/§6.6) serves power users without changing the default single-step behavior novices get.
8. **Aesthetic and minimalist design** — met: dense-but-calm spacing scale, motion reserved for state communication, single accent color used sparingly, no auto-dismissing/interrupting elements, plus (new) the tab-overflow dropdown (§5.2b) keeps the tab strip bounded instead of degrading into unbounded horizontal scroll, and Explorer git-decoration aggregation (a dot on ancestor folders, not a repeated letter per descendant) avoids visual noise on deep trees (§5.2a).
9. **Help users recognize, diagnose, recover from errors** — met: launch failure keeps user's inputs and states cause+fix, crashed-session card preserves terminal scrollback, empty states always include the next action, plus (new) the Explorer's "folder no longer accessible" banner (§5.2a) never blocks the rest of the workspace, and Delete-View/Delete-Group confirmations name exactly what is and isn't affected before the user commits (§7.5/§8.2).
10. **Help and documentation** — partial/deferred: no in-app help/docs system is specified in the 15 user stories or SRS §10 (and Command Palette / help overlays are explicitly out of scope per project-context "Out of scope"). Recommendation logged, not built: a lightweight `?` affordance near Settings linking to external docs/README would satisfy this heuristic cheaply in a later phase — flagging to architect/product-engineer as a possible low-cost backlog item, not adding it to Phase 1/2 scope unilaterally since it isn't traceable to a current story.

---

## Decisions log (UX-owned, for project-context.md cross-reference)

- **Context-usage thresholds (resolves project-context Assumption #4):** Green 0–59%, Yellow 60–79%, Orange 80–92%, Red 93–100%. Notification fires once at the 80% (orange) crossing and once more at 93% (red) if still unresolved; not continuously. Rationale: asymmetric bands — wide safe zone, narrowing bands as truncation risk compounds — and a single re-fire avoids alert fatigue while still catching the case where a user dismissed the first warning. This is now the canonical value; implementation must hardcode it once, in a shared constants module (coding-standards Non-negotiables), not re-derive it per component.
- **Finished-session card lifecycle:** cards for `finished` sessions persist in the live View grid (dimmed) until the user explicitly removes them, rather than auto-vanishing into History — flagged to architect as a confirm-or-override point, not silently assumed.
- **Expanded Workspace opens in-place** (view swap within the single window), consistent with project-context Assumption #6 — this doc does not re-litigate that assumption, just designs to it. §5.0 additionally decides that the Status bar persists across the view swap while the Profiles bar/Sidebar do not — flagged to architect as a layout-composition call worth confirming, not strictly SRS-mandated.
- **Icon set: single library (recommend Lucide)** — flagged so no second icon convention is introduced ad hoc during implementation. Confirmed shipped as `lucide-react` in Phase 1 (D16); §5–§8 reuse the same package for file-type, git, tree, and splitter iconography.
- **Brand re-grounding in `DESIGN-claude.md` (2026-07-16):** replaced the invented terracotta/warm-neutral palette with Claude's real cream/coral/dark-navy tokens. Kept: coral accent, cream canvas/card/hairline ramp, dark-navy family (now used specifically for terminal/editor regions), JetBrains Mono (already matched), radius scale (4/6/8/12/16/pill, replacing the old 6/10/16). Rejected: the 96px marketing section spacing and 64px serif display type — both are marketing-page scale, incompatible with §11's "dense information presentation" mandate and with the "native, not web-app" framing of §5/§11. **No serif anywhere in CMC** — deliberate, not an oversight (see §1.4).
- **Primary button color correction:** default (resting) primary-button background is `accent.600` (#A9583E), not the lighter signature coral `accent.500` (#CC785C) — white text on `#CC785C` measures ~3.3:1, below AA's 4.5:1 for CMC's 14px button label; `#A9583E` measures ~5.1:1 and passes. `accent.500` is kept for non-text/large-surface brand touches only (links, icons, dots).
- **Contrast bug found and fixed in the old system, not just the new one:** the old `neutral.400` (#A89C82), used for `text.xs` timestamps/meta chips, was never checked against AA in the original pass and measures the same ~3.2:1 failure class as its replacement `muted.soft` (#8E8B82). Both now correctly excluded from text use — timestamps/meta use `color.muted` (#6C6A64, ~5.1:1) instead.
- **Phase 2 UI surfaces brought to full build-ready detail (2026-07-16, this update):** §5 Expanded Workspace, §6 Layout Engine, §7 Views UI, §8 Groups UI rewritten from architecture-ready/lighter detail to full build-ready detail (states, wireframes, interaction/keyboard spec, empty/loading/error states, testable a11y AC), at architect's request for Phase 2 planning. Renumbered: the former standalone §7 "60 FPS interaction constraint" is now §6.5, folded into the full Layout Engine section rather than standing alone; all in-doc cross-references to the old §6 (accessibility) and §7 (60 FPS) were updated to the new §9 and §6 respectively — verify no stale `§6`/`§7` references survived elsewhere in the codebase's own comments (e.g. `D16`/`D17`'s doc-comments in `frontend/src/features/*` cite `design.md §2`/`§3` section numbers that are unaffected by this renumbering, but any future code comment citing the old "§7 layout engine" or "§6 a11y" should be corrected to §6/§9 respectively).
- **`ui-ux-pro-max` DB coverage note:** targeted queries for IDE-specific patterns ("file explorer tree view," "split pane resize handle") returned 0 or only generically-relevant accessibility rows from the local DB — falling back explicitly (per the design-tooling instructions) to established, widely-implemented patterns instead of the DB for those specifics: the WAI-ARIA APG Tree View pattern (§5.2a keyboard nav), the WAI-ARIA APG `separator`/splitter pattern (§5.2e), and the WAI-ARIA APG "reorderable list" grab/move/drop pattern (§6.6) — all industry-standard, not invented for this doc. The DB's generic a11y rows (`keyboard-shortcuts`: "offer keyboard alternatives for drag-and-drop," `drag-threshold`) were used and are cited inline in §6.1/§6.6.
- **Open flags for architect (collected from inline call-outs above, repeated here for visibility):** (1) immediate-write trigger timing (every keystroke vs. debounced vs. on-blur) for the editor's "recently changed" indicator, §5.2b; (2) whether Explorer expand/collapse state should persist across app restarts or just for the open-workspace session, §5.2a; (3) whether card "pinned" state is per-card/global (UX recommendation) or per-View, §7.6; (4) Phase 2 should consolidate the Kill-session `window.confirm` stopgap (D16) and the new Delete-View/Delete-Group confirms into one reusable confirm-modal component, §7.5; (5) split-pane resize persistence granularity (per-session/per-View/global-default), §5.2e; (6) tree virtualization library choice and the file-extension→icon lookup table are implementation artifacts not enumerated in this doc, §5.2a; (7) §5.0's Status-bar-persists-but-Sidebar/Profiles-bar-don't layout-composition call is a UX recommendation, not an SRS mandate — worth an explicit architect sign-off.
