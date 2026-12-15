# Design: AI LAB — main theme

The design system for the AI LAB website, and later the mobile app. Every screen is built from this file. Change it on purpose: this file is the rule.

- **Status:** v2, 8 Dec 2026. Adopted by the team.
- **Source:** the "Haven" dashboard by CodexUI (dashboard-v62), the team's primary reference. Its full frame-by-frame analysis (every component, measurement and animation) is in [docs/design/reference/video-analysis.md](docs/design/reference/video-analysis.md), with stills in [docs/design/reference/frames/](docs/design/reference/frames/).
- **Decisions:** the team has confirmed the CodexUI design can be used. This look is AI LAB's **main theme**, with AI LAB's own touches (§9). The **dark theme** will be our own design and comes later.
- **Replaces:** the placeholder screens, the "Lines & Margins" proposal ([archived](docs/design/archive/lines-and-margins-DESIGN.md)) and design directions A/B/C. The old proposal's `tokens.css`, `base.css` and `specimen.html` are archived in `docs/design/archive/lines-and-margins/`. The live system is in `apps/web/src/design/`.
- **More references** from the team will come later. When they arrive, they refine this file; they don't replace it.

---

## 1. The idea

> **Calm, soft and friendly: a study desk, not a control room.**

Warm paper and stone tones, soft rounded surfaces, one deep green accent and pastel data colours. Black is for the action you are about to take. The interface stays quiet so the student's work, and their marks, stand out. Motion is gentle and layered: things build in softly, and nothing flashes or bounces.

Rules that follow from it:

1. **Tone, not lines.** Depth comes from stepping between surface tones (page → shell → card → well). Borders only on outline controls and table dividers.
2. **Black acts, green informs.** Primary buttons, the active nav item and active filters are near-black. The green accent is for data and status: progress, bars, rings, toggles, unread dots, positive change.
3. **Round everything.** Pills for every control, circles for icon buttons, big radii for cards.
4. **Big friendly numbers.** Each key figure is large, with a small change pill and a plain comparison.
5. **Plain, warm words.** Sentence case. "Hello, Priya!" A short reason under every setting.

---

## 2. Colour tokens (light theme)

Tailwind v4 `@theme` names in brackets.

### Surfaces and ink

| Token                            | Value     | Use                                                            |
| -------------------------------- | --------- | -------------------------------------------------------------- |
| `--color-page` (`bg-page`)       | `#FFFFFF` | Outside the app shell (white, so glass reads as glass)         |
| `--color-frame` (`bg-frame`)     | `#FFFFFF` | The app shell's frame                                          |
| `--color-shell` (`bg-shell`)     | `#F6F6F2` | Inner wells, segmented-tab tracks, soft input fill, chips      |
| `--color-surface` (`bg-surface`) | `#FFFFFF` | Cards, rail, popovers, icon buttons, inputs                    |
| `--color-surface-hover`          | `#F3F4F0` | Hovered or selected row, menu item, palette item               |
| `--color-ink`                    | `#141412` | Headings, values, body                                         |
| `--color-ink-muted`              | `#5C5C59` | Subtitles, meta, axis labels (6.6:1 on cards)                  |
| `--color-ink-faint`              | `#878783` | Placeholders, disabled                                         |
| `--color-primary`                | `#161614` | Primary buttons, active nav, active chip; text on it `#FFFFFF` |
| `--color-line`                   | `#D4D5D0` | Outline controls, dividers                                     |
| `--color-grid`                   | `#DCDED7` | Dashed chart grid lines                                        |

Surfaces carry a faint cream paper grain (`--grain`, a 160 px tile of sparse warm specks over the white, the darkest about 8 % below white; about 2 % on average, so cards stay clearly lighter than the shell). It applies to every `bg-surface` box, never to form fields, and adds no gradients or shadows.

### Accent (user-selectable; default first)

| Token                 | Forest (default) | Teal      | Rust      | Plum      | Charcoal  |
| --------------------- | ---------------- | --------- | --------- | --------- | --------- |
| `--color-accent`      | `#2E6A47`        | `#2C5B70` | `#A0522D` | `#5B3F7A` | `#2A2A2A` |
| `--color-accent-soft` | `#D3E8D9`        | `#D8E3E8` | `#EFDDD3` | `#E3DCEB` | `#DEDEDC` |

The accent colours bars, rings, progress, toggles, the logo and focus rings. Positive change pill: text `#367549` on `#D6EADB`.

### Data and categories

| Token                   | Value     | Soft tile |
| ----------------------- | --------- | --------- |
| `--color-data-sage`     | `#74B683` | `#D6EADB` |
| `--color-data-lavender` | `#9898D6` | `#E1E0F3` |
| `--color-data-blue`     | `#95BCCD` | `#D6E7EE` |
| `--color-data-sand`     | `#E2C47F` | `#F3E8CC` |
| `--color-data-clay`     | `#D88A74` | `#F5DDD5` |

Series order in charts: accent → sage → lavender → blue → sand → clay. Heatmaps use 5 tints of the accent.

### Status

| Meaning          | Text      | Soft bg   | AI LAB use                                         |
| ---------------- | --------- | --------- | -------------------------------------------------- |
| Danger / urgent  | `#C0453A` | `#F8DCD5` | Overdue, failed run, plagiarism flag, count badges |
| Warning / high   | `#B07A22` | `#F7E8C6` | Due soon, needs revision                           |
| Info / medium    | `#5E5A9A` | `#E1E0F3` | Submitted, in review                               |
| Success          | `#367549` | `#D6EADB` | Graded, passed, present                            |
| Neutral          | `#5C5C59` | `#EDEDEA` | Draft, closed                                      |
| Star / favourite | `#D9A33A` | —         | Starred courses and resources                      |

---

### Dark theme

Same app at night, not a second design. `data-theme="dark"` on `<html>` (Settings → Theme: System / Light / Dark; System follows the device, applied before first paint by `index.html`). Every value lives under `:root[data-theme='dark']` in `design/theme.css`; components never branch on theme.

- **Ground and slabs:** page/frame `#0B0B0A`, surface `#1B1B19`, surface-hover `#252523`, shell `#262624`, new `--surface-raised` `#2C2C29` (dark glass fills).
- **Ink and primary invert:** ink `#F2F2EE`; the black primary becomes a light one with dark text (buttons, the rail's current item, today's date).
- **Tints:** each `-soft` pastel becomes a deep tint; each `-deep` text tone becomes a light tone, so `tint` recipes read the same. Accent and data base colours brighten slightly for contrast. Each accent option has its own dark set.
- **New role tokens:** `--terminal` / `--terminal-ink` (code and terminal panels, dark in both themes), `--stage-hi` / `--stage-lo` (Today's hero and the intro; at night the accent mixed toward black, for any accent), `--orb-soft` / `--orb-ink` (tutor chips).
- **Liquid Glass:** glass.css is unchanged; its tokens are re-set for the dark. Glass is a smoky `--surface-raised` → `--surface` pane; blocks are the reference's dark slab (light at about a quarter of daylight strength, outer border turned light); rims, lips and sheens drop to low white; elevation turns to deep black shadows; scrims darken. Pronounced has its own dark values. Three small rules re-light what glass.css hard-codes for daylight: dark-glass text, inlays, media edges.
- **Lighting at night:** elevation is lightness (page lowest, cards one step up, floating glass one more). One light source from above: a crisp 1px top lip, a rim that catches top-left and fades by the sides, a body that settles into shade at the bottom, and soft black shadows. Outer lines are black, so slabs part from the page by their own edge light. A faint accent-tinted ambient wash (`--ambient`) lights the top of the frame.
- **No pointer light in either theme:** surfaces are lit from above only (`--block-spot: 0`, the floating-glass pointer option off by default, the old spotlight removed).
- **Switching** spreads the new theme in from one side: dark from the left, light from the right, as a widening circle over the old theme (a view transition clipping one snapshot; `--dur-theme` 720ms, `--ease-theme`). Other transitions are held meanwhile. Instant under reduced motion.

## 3. Typography

- **Family:** Plus Jakarta Sans Variable (`@fontsource-variable/plus-jakarta-sans`) for all UI. Code uses JetBrains Mono. Use tabular numerals (`font-variant-numeric: tabular-nums`) in tables, charts and timers.

| Role                   | Size / line / weight              | Tracking |
| ---------------------- | --------------------------------- | -------- |
| `display` (page title) | 40 / 48 / 600 (32 / 40 on phones) | −0.02em  |
| `subtitle`             | 17 / 26 / 400, muted              | 0        |
| `kpi`                  | 34 / 40 / 600 (28 / 36 on phones) | −0.02em  |
| `title` (card)         | 20 / 28 / 600                     | −0.01em  |
| `body-strong`          | 15 / 22 / 600                     | 0        |
| `body`                 | 15 / 22 / 400                     | 0        |
| `meta`                 | 13 / 18 / 400, muted              | 0        |
| `overline`             | 12 / 16 / 600, uppercase, muted   | +0.06em  |
| `button`               | 14 / 20 / 500                     | 0        |

Copy style: sentence case; a middle dot (·) between pieces of metadata; short numbers (1.2k, 87%).

---

## 4. Shape, spacing, elevation

- **Spacing:** 4 px base. Card padding 24 (feature cards 28). Grid gap 20. Shell padding 32. Header to content 24.
- **Radius:** `shell` 40 · `card` 28 · `popover` 24 · `tile` 18 (stat tiles, calendar days, wells) · `thumb` 20 · `input` 12 · `pill` 999 · icon buttons full circle · heatmap cell 10 · bar 12.
- **Elevation:**
  - `shadow-card`: `0 1px 2px rgb(0 0 0 / .03)` (cards rely on tone)
  - `shadow-float`: `0 8px 24px -8px rgb(0 0 0 / .10)` (search pill, icon buttons)
  - `shadow-pop`: `0 24px 48px -12px rgb(20 20 15 / .18), 0 2px 6px rgb(0 0 0 / .05)` (popovers, palette, menus, dragged cards)
- **Liquid Glass** (`design/glass.css` and `design/liquid-glass.ts`, kept byte-for-byte; a hash check in `check-design.mjs` guards them). Applied only through recipes in `system.ts` and shared components, never in pages:

  | Role                                                 | Material                                                                        | Recipe                                          |
  | ---------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
  | Cards, rail, panels, tutor sidebar, workspace panels | Glass block (opaque, no blur)                                                   | `surface.card`, `surface.panel`                 |
  | Cards that are one big link                          | Glass block that lifts on hover                                                 | `surface.cardInteractive`, `<Card interactive>` |
  | Popovers, dialogs, search results, phone drawer      | Regular glass, edge lens                                                        | `surface.pop`                                   |
  | Dropdown and context menus                           | Grey smoke glass, white text; destructive items keep white text with a red icon | `surface.menu`, `menu.*`, `tone="danger"`       |
  | Tooltips, tutor caption, toasts                      | Dark glass                                                                      | `surface.float`, `surface.toast`                |
  | Phone bottom bar                                     | Glass capsule, edge lens                                                        | `surface.bar`                                   |
  | Behind dialogs and drawers                           | Light blur                                                                      | `surface.scrim`                                 |
  | Icon tiles, progress tracks, wells                   | Inlay (soft inner shadow)                                                       | `iconTile`, `surface.well`                      |

  Stays solid: inputs, buttons, badges, the code editor (`surface.cardSolid`), terminal, tables (`table.frame`), charts. The lens bends the backdrop at the edges where the browser supports it (Chromium); elsewhere it is blur only. Levels: Off (today's solid look, grain included) · Subtle (default) · Pronounced, set by `data-glass` on `<html>`. Reduce transparency forces solid. Toasts are dark glass through `components/ui/toast.tsx` (`toast.success` / `toast.error`); Sonner still stacks, times and swipes them.

**Liquid Glass motion.** Every glass layer moves alike, through `liquid` in `design/system.ts` (theme.css, "Liquid Glass motion"): `liquid.pop` for menus, popovers, tooltips and search results (grow from the trigger on `--spring-snappy`, contents a beat later, a quicker eased exit back towards the trigger), `liquid.dialog` for dialogs (rise from just below centre), `liquid.scrim` for the frosted scrim. Toasts restack on the same spring. Highlights that move between items (tabs, segmented controls, the rail, search results, menus) are one `SlidingIndicator` on a JS gel spring tuned to `--spring-snappy`: it keeps its momentum when the target moves again, follows menus' pointer and arrow keys, and with `scroll` glides a long list along to keep the current item in view. Hoverable list rows (`surface.row`) share the same spring: one highlight per list glides from row to row under the pointer or keyboard focus (`design/glide.ts`, one delegated listener for the whole app), so any new list gets it by using the recipe. Only real pointer movement drives it: scrolling fades it out in place, and the next move places it on the row under the pointer. Transform and opacity only. Further recipes: `surface.floatBar` (sticky save bars), `surface.pill`, `surface.tile`, `surface.wellRow`; the `float` button variant (header icon buttons) is glass.

- **Icons:** lucide, 1.75 px stroke, 20 px (24 px in the rail). Icon tiles are 48 px circles: soft data colour with an icon in the matching deep tone.
- **Focus:** a 2 px accent ring with a 2 px offset on every interactive element (required; the reference doesn't show it).

---

## 5. Layout

```
page ─┬─ shell (r40, scrolls with page)
      ├─ logo ............ page title + subtitle ........ [search pill] (msg) (bell)
      ├─ icon rail (58 px pill)      content: 12-column grid, gap 20
      │   main destinations           KPI row (3–4 tiles)
      │   ─ gap ─                     main card (8) | side card (4)
      │   settings · help             lists / tables / boards
      └─ sign-out · avatar (below rail)
```

- **Rail / sidebar:** 58 px floating pill; 44 px targets; active = one black pill that glides to the new icon on `--spring-snappy` (`SlidingIndicator`; the phone bar and drawer too) while the icon turns white over the same stretch; tooltips on hover; a red dot marks a live count; no dividers between icons. A grip on its outer edge (faint at rest; on hover its two halves bend into a chevron pointing the way it will move) or ⌘\\ expands it to a 248 px labelled panel: workspace name, sections under Learn / Plan / Insights headings (the tutor orb keeps its place after Lab, as "Ask the tutor… ⌘J"), counts as red pills, Settings after a divider, then sign-out and the account row. The page narrows as it opens (grid column, 380 ms, `--ease-rail`); icons never move; labels sharpen in from a 4 px blur, 8 ms apart, and leave in 110 ms on collapse. The choice is remembered. Sizes never change: 44 px rows, 8 px apart (2 px in the panel, where the headings take that room), and nothing scrolls inside it. It is a smart sticky: if it fits the window it stays exactly where it starts (3rem); if the window is shorter, it scrolls with the page only until its bottom is in view, then holds. Its measured height (a ResizeObserver, no scroll listeners) feeds the sticky offset, and its column runs through the shell's bottom padding so the end of the page never nudges it. Below 1600 px the open tutor folds it back to icons. Under 1024 px the bottom bar's menu button slides the same panel in from the left as a drawer.
- **Header:** part of each page. Title + subtitle on the left; search pill (≈420×64, black submit circle) and 64 px circular icon buttons on the right.
- **Page templates:** Overview (KPIs + charts + lists) · Grid (tabs, filters, card grid, "Show more") · Report (chart cards) · Table (status bar + table) · Master–detail (2:3) · Calendar (2:1 with side panel) · Board (kanban columns) · Settings (two columns of setting cards) · Help (FAQ + shortcuts + contact).
- **Admin console** ([docs/admin.md](docs/admin.md)): the same tokens and components, a different posture. The page title is compact (`text-3xl`, not display size) under a breadcrumb "Admin console › …", with meta capsules beside it: scope, current semester, a health dot and a maintenance badge. A solid **console index** (sections grouped Run / Academics / People / Oversight, with counts) sits beside the work from 1280 px and becomes a chip strip below it. Figures are **ledger strips** (one solid band of cells) rather than KPI tiles; panels and tables are solid and dense; status is a small dot or tag. One rail entry, "Admin console", leads in; its sections are in the ⌘K palette. Recipes: `adminConsole` in `apps/web/src/design/system.ts`; components in `apps/web/src/components/admin/`.
- **Breakpoints:** ≥1280 full layout · 1024–1279: side cards stack under main cards · 768–1023: rail stays, grids drop to 2 columns · <768: the rail becomes a bottom tab bar, the header becomes a compact top bar with search as an icon. (To be designed in detail with mobile.)

---

## 6. Components

Anatomy and states for each are in [video-analysis.md §5](docs/design/reference/video-analysis.md). Build them as one shared set in `apps/web/src/components/ui`.

| Group    | Components                                                                                                                                                                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell    | `AppShell`, `IconRail` (+ tooltip, badge), `PageHeader`, `SearchPill` → `CommandPalette` (⌘K, /; rests as its black button, grows open to the left in `--dur-panel` ease-out and folds back faster), `IconButton` (dot / count badge), `UserMenu`           |
| Popovers | `Popover` base, `MessagesPopover`, `NotificationsPopover`, `Tooltip`, `ChartTooltip`                                                                                                                                                                        |
| Cards    | `Card` (with `tilt` option), `KpiCard` (icon tile, value, delta pill, comparison, "…" menu), `StatTile`, `RingStat`, `ListRow`, `ItemCard` (illustrated thumb, status chip, star, facts row, avatar)                                                        |
| Charts   | `BarChart` (hatched highlight), `DonutChart` (gapped segments, centre value), `AreaChart` (gradient fill + dashed series), `StackedBars` (legend toggles), `RankedBars`, `Funnel`, `Heatmap`, `SegmentBar` (filtering legend), `ProgressBar`                |
| Data     | `DataTable` (sort, hover, status chips, avatar cell), `Kanban` (columns, count bubble, draggable cards, Start/Done), `MonthCalendar` (event chips by type, struck-through past events, "+N more"), `DayAgenda`                                              |
| Controls | `Button` (primary black / secondary outline / soft / danger / icon), `SegmentedTabs` (sliding pill, the same `SlidingIndicator`), `FilterChips`, `SelectPill`, `SearchField`, `Input`, `Textarea`, `Toggle`, `SwatchPicker`, `Accordion`, `Kbd`, `Composer` |
| Feedback | `Badge`, `StatusChip`, `DeltaPill`, `EmptyState` (one muted sentence), `Skeleton` (card shells), toasts (sonner, styled to `shadow-pop`)                                                                                                                    |
| People   | `Avatar` (illustrated or initials on a pastel circle), `AvatarStack`                                                                                                                                                                                        |

**Course sections.** Every course has the same shell: header, course banner, then section tabs (`CourseSectionNav`, the `segmented` look, scrolling sideways on phones), then the section. The sections are Overview, Experiments, Notes and Question papers. They are listed once in `components/learning/course-sections.tsx`, and each is a child route of `routes/_app/courses/$courseId/_course.tsx`, so the banner stays still and only the section builds in. Sections reuse the shared rows instead of copying them: `ActivityLink`/`LockedRow` (`activity-row.tsx`), `LabBoard` (`lab-board.tsx`, also the Lab page) and `PaperRow` (`paper-row.tsx`). Detail pages (an experiment, a reading, a paper) sit outside the shell, full width, and their back link returns to their section. Every course shows every tab; a section with nothing in it shows one muted sentence, never a missing tab.

---

## 7. Motion

Gentle, quick and layered: ease-out, small distances (4–12 px), blur as part of fades, staggered build-ins. Every movement says something about state (it arrived, it's working, it worked, it didn't), and nothing moves just to decorate.

**One system, two doors.** All timing lives in `src/design/theme.css`. CSS uses the tokens directly. Scripted choreography goes through `src/design/motion.ts`, which reads the same tokens, runs the Web Animations API and owns cleanup (`MotionScope`). There is no animation library.

**Rules**

- Animate `transform` and `opacity` only (a few tiny SVG strokes are the exception). Never animate layout.
- Pick tokens by purpose, never by feel. No raw `ms` in components.
- Exits are quicker than entrances and use `--ease-in`.
- Run scripted motion through a `MotionScope` (`useMotionScope()`), so unmounting or a new state cancels it, with no timers or nodes left behind.
- Motion follows real state. Requests decide success or failure; choreography only decides how it is shown.
- Every animation can be interrupted: retarget from the element's current computed transform and don't wait for it to finish.

| Token             | Value                                | Use                                              |
| ----------------- | ------------------------------------ | ------------------------------------------------ |
| `--dur-micro`     | 140 ms                               | hover, press, colour                             |
| `--dur-quick`     | 200 ms                               | toggles, tooltips, small pops, label swaps       |
| `--dur-exit`      | 160 ms                               | anything leaving                                 |
| `--dur-element`   | 280 ms                               | a component changing state                       |
| `--dur-enter`     | 320 ms                               | page and step build-ins                          |
| `--dur-panel`     | 460 ms                               | tutor panel                                      |
| `--dur-slow`      | 900 ms                               | bars, rings, counters filling                    |
| `--stagger`       | 50 ms                                | between items building in                        |
| `--ease-out`      | `cubic-bezier(.22, 1, .36, 1)`       | arrivals                                         |
| `--ease-in`       | `cubic-bezier(.55, 0, .75, .25)`     | departures                                       |
| `--ease-in-out`   | `cubic-bezier(.65, 0, .35, 1)`       | moving between two resting places                |
| `--spring-snappy` | spring 380/30 as `linear()`, 567 ms  | pills, knobs, boxes settling (barely overshoots) |
| `--spring-bouncy` | spring 300/15 as `linear()`, 1025 ms | checks, seals, digits popping in                 |
| `--spring-gentle` | spring 190/27 as `linear()`, 817 ms  | large surfaces (no overshoot)                    |

Springs are generated by `apps/web/scripts/springs.mjs` (a damped-spring simulation sampled into CSS `linear()`). Change the stiffness and damping there and paste the output; don't hand-edit the curves. Each `--dur-spring-*` is that spring's settle time.

| Moment                                                             | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Intro** (first sign-in of a session; "Replay intro" in Settings) | Green stage fades in (`--dur-enter`) with the logo in the centre → logo moves to the rail → circular reveal grows from the logo → staggered build-in (held, not re-rendered, while the stage covers the app, and released as the circle opens; a replay rebuilds the page only once the stage fully covers it) → bars grow, donuts draw, numbers count up. About 2.3 s. Click or any key skips it.                                                                                                                                                                                                                                                                                                                                         |
| **Route change**                                                   | Nothing loads ahead of a click; the page fetches its data when it opens; its skeleton stays invisible for 180 ms, so a quick page builds in once, with its content. No view transition (its snapshot of the old page overlapped the new one and was drawn from the top when scrolled): the new page replaces the old in the same frame as the scroll reset and fades in (`--dur-quick`) while its title and blocks rise into place (opacity 0→1, y 6→0; no blur, so it stays on the compositor), top-left to bottom-right, 40 ms apart, capped at the 7th block; scroll to top. Rail, search, icon buttons and tutor stay live and still. Tabs inside a page (a course's sections) keep the page around them and only rebuild the section. |
| **Popover / menu / dialog / tooltip**                              | Fade + 4 px slide + scale .98→1 in `--dur-quick`; closes with `animate-pop-out` (fade + scale .97, `--dur-exit`, ease-in). Esc or a click outside closes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Hover**                                                          | Rows get a rounded `surface-hover` highlight. Tilted cards straighten. Kanban and item cards lift. Chart highlight and tooltip move to the hovered bar. Heatmap cell gets an accent ring.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Controls**                                                       | Toggle knob slides on `--spring-snappy`; accordion opens by height with the chevron turning 180°; buttons scale to .97 on press. A busy button keeps its colour (it's working, not unavailable), and its label rises in as it changes (`animate-swap`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Sign in: wrong password**                                        | The field empties at once and the error appears; copies of the password's dots fall out one by one from the end, bounce on the Sign in button, roll off its end, land beside the form, roll back and fade (about 2.4 s; a precomputed physics path played as transforms). Typing again works straight away.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Sign in: right password**                                        | The button says "Welcome back" with a check; the dots slide together into the middle of the field and become a green check, and the field turns green; the page steps away (fade, scale .98) and the app opens. About 1.3 s. The session is committed after this moment, so route guards don't cut it short.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Reset code (OTP)**                                               | Digits pop in on a spring. When the sixth is typed, the request starts and the row folds into a 3 × 2 grid; wires draw between boxes and a light runs round each border while the server checks. Verified: the grid collapses into one green check with a burst, the title becomes "Code verified", then the next step. Wrong: the grid springs back into a row from wherever it is, shakes and clears.                                                                                                                                                                                                                                                                                                                                    |
| **Submit / upload** (`UploadButton`)                               | A fill creeps in from the left while the request runs (no fake percentage). Done: it completes, turns green, icon becomes a check, "Submitted", then resets after 2.4 s. Failed: the fill drains and the button shakes; the caller says why.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Open a course**                                                  | Clicking a course card morphs its colour band into the course page banner (`::view-transition` on that one band, named only while the course opens, `--dur-panel`); the banner text fades in over it. The banner frame shows at once from the cached course list. Nothing else on the page is captured.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Course section tabs**                                            | The next section builds in sideways from the side of the tab you picked (±14 px, `rise-in` with `--enter-x`), while the highlight glides.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Filter re-flow**                                                 | Lab filters: rows that stay glide to their new places on `--spring-snappy` (React `<ViewTransition>` per row, inside `startTransition`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Numbers and rings**                                              | Figures count up digit by digit as they appear and roll to new values (`Count`, NumberFlow, `--dur-slow`); rings draw from empty, then from value to value. Screen readers get the value. The unread badge only rolls on change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Verified seal**                                                  | The first time you see an experiment verified, its badge lands like a stamp with a soft ring (under 900 ms, once per experiment).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Bell**                                                           | Swings when a new notification arrives (not on first load).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Pointer effects** (mouse only)                                   | Course and stat cards: a soft light follows the pointer (`[data-spotlight]`). The Today "Continue" button leans up to 6 px towards the pointer and springs back (`[data-magnetic]`). Off on touch and under reduced motion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Search results**                                                 | The highlight glides between results as you arrow or hover through them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Reduced motion**                                                 | `prefers-reduced-motion` **or** Settings → Reduce motion: no intro, no stagger, blur, tilt, falling dots or particles; scripted choreography jumps straight to its end state (confirmations still show long enough to read); infinite loops stop, except loading spinners, which turn slowly. Only 120 ms opacity fades remain.                                                                                                                                                                                                                                                                                                                                                                                                            |

---

### Dock magnification (compact navigation)

A restrained take on the macOS Dock, in `design/dock.ts` (`useDock`). On the collapsed desktop rail and the bottom bar (mouse or trackpad only):

- The icon under the pointer grows **18%**, its neighbours **8%**, the next **3%**, on a smooth curve measured in icon steps, so a sweep rolls the swell along the bar. The avatar swells at half strength; the tutor orb takes part and keeps its own animation.
- **Transform only**, on the icon drawing (`[data-dock-icon]`). The 44px buttons (`[data-dock-item]`), their hit areas, the glass bar and the black active circle never change size or move.
- The focal icon lifts 2px toward the light (up on the bar, toward the page on the rail). While the pointer is on the dock, icons away from it ease slightly toward muted ink; at rest every colour is unchanged.
- Gel spring: quick in, calmer out. The dock's grey hover circles step aside; no glow or shadow.
- Off in the expanded sidebar (row hover stays), on touch, and under reduced motion. Keyboard focus swells the focused icon only.

## 8. Settings that change the look (kept per user, in the browser first)

| Setting             | Options                                             |
| ------------------- | --------------------------------------------------- |
| Theme               | System (default, follows the device) · Light · Dark |
| Accent              | Forest · Teal · Rust · Plum · Charcoal              |
| Glass               | Off · Subtle (default) · Pronounced                 |
| Tilted cards        | On (default) / off                                  |
| Reduce motion       | Off (default) / on; follows the OS setting at first |
| Intro               | "Replay intro"                                      |
| Language and region | Date format and timezone (currency not needed)      |

---

## 9. AI LAB's own touches

These keep the reference's language and make it ours. All are proposals for team review before Phase 1 screens are built.

1. **Our own mark.** An AI LAB logo in the same spirit as the starburst (a single-colour mark that can draw itself and turn), for example a burst of rays forming a flask or a neural node. It takes the accent colour.
2. **Course colours.** Each course takes one data colour (sage, lavender, blue, sand, clay, plus their deep tones) and uses it for its icon tile, calendar chips and chart series. Students learn to find their courses by colour.
3. **Learning illustrations.** Flat pastel illustrations in the same style for courses, experiments and empty states (lab benches, notebooks, circuits) instead of buildings.
4. **The AI surface.** The AI assistant and tutor use a soft lavender surface tint and a small spark icon, so AI-written content is always visibly AI. They never use the black primary style for AI suggestions; the student's own action stays black.
5. **Code inside the calm.** The code workspace uses a light editor theme built from these tokens (shell background, accent for keywords), with a dark editor option. Run output appears in a card well, not a black terminal block.
6. **Marks and feedback.** Grades use the big-number style with a delta pill (change from the last attempt); teacher feedback appears as list rows with avatars, like messages.
7. **Exam mode.** The exam page lives outside the app shell (`_focus` layout) and is deliberately plain: solid cards (`surface.cardSolid`), no glass, no tilt, no ambient motion, text selection off except inside answer fields. The timer is a pill that turns danger-soft under 5 minutes. Answered questions in the navigator use the primary fill; flagged ones carry a small warning dot. Violations open a dialog titled "Violation N of M"; leaving full screen covers the paper with a solid page until the student returns. The teacher's attempt timeline marks counted events in danger ink with a shield icon; logged-only events stay muted.
8. **Messages.** One workspace for students and teachers (`components/messages/`), on a solid card (`surface.cardSolid`) with no glass: the inbox (shell tint) on the left, the open conversation in the middle, its details on the right (a slide-over below 1280 px; one column at a time on phones). Each kind has its own face: a person's avatar with a pulsing online dot; a group's faces fanned like tilted cards; a class channel as a tile in its course colour carrying the course number, with a `#` badge (or a megaphone when only teachers post). Messages group into runs by sender. Your own messages use the primary fill on the right; others sit on solid cards with a thin spine in the sender's colour, or the accent spine plus a **Teacher** badge for teachers, so a teacher's voice stands out in a busy channel. Day pills stick while scrolling; a "New" rule marks where unread starts; "Seen" / "Seen by N" sits under your latest message. Hovering a message reveals a small pill of actions (three quick reactions, more, reply, edit or remove). New messages lift in from their own side (`animate-message-in`), typing dots breathe (`animate-typing-dot`), a jumped-to message flashes an accent ring (`animate-flash`), and the details panel slides in (`animate-panel-in`); all transform and opacity only.

9. **Integrity (code similarity).** Scores read on the risk scale: very high is the primary fill, high danger, medium warning (`similarity.bandFill` / `bandInk` in `design/system.ts`), shown as a number over a short bar (`ScoreMeter`). Each copied stretch takes one data tint (clay, lavender, blue, sand, sage in turn) as a soft wash on both sides of the comparison, with a deep spine on the stretch in focus; starter lines are dimmed to faint ink. Code panes are solid cards (`Card solid`) in the mono face with a line-number gutter; assignment text wraps in the reading face. Groups show their members as overlapping avatars and a score grid whose cells use the band colours. Verdicts are three large choice rows (Dismissed, Needs a talk, Confirmed) with a private note; their badges follow `statusTone` (success, warning, danger).

---

## 10. Accessibility rules

- Text contrast is at least 4.5:1 (3:1 for 18 px+ or 600-weight 14 px+). Check muted greys on `surface` and on `shell`.
- Colour is never the only signal: status chips carry words, charts carry labels and legends, the hatched bar is also announced.
- Every icon-only button has an accessible name and a tooltip.
- Full keyboard path: rail, search (⌘K and /), popovers (focus trapped, Esc closes), kanban (move with buttons as well as drag), calendar.
- Hit targets are at least 40 px. The focus ring is always visible.
- Reduced motion is respected (§7).

---

## 11. Implementation notes

The design system is centralized in **two files**; see [`apps/web/src/design/README.md`](apps/web/src/design/README.md).

- **`apps/web/src/design/theme.css`:** every token (colour, type scale `text-xs … text-7xl`, radius, shadow, motion) as CSS variables mapped through a Tailwind v4 `@theme` block, plus the keyframes and shared animation classes. Accent, tilt and motion switch through `data-accent`, `data-tilt` and `data-motion` on `<html>`; dark theme will use `data-theme`.
- **`apps/web/src/design/system.ts`:** component recipes (button, badge and status colours, surfaces, fields, menu items, segmented control, icon tiles, type roles, tints) and the motion timings JavaScript needs.
- **Components** in `components/ui` read only these recipes; **pages** compose components and add layout only.
- **Navigation** for every role comes from one site map, `SITE_MAP` in `components/shell/nav.ts`, built from [the structure map](docs/design/reference/structure-map.md).
- **Guard:** `pnpm --filter @ailab/web lint:design` fails on raw colours, sizes, radii, shadows or durations outside `src/design/`.
- Components are built on Radix primitives (popover, dialog, tabs, switch, tooltip, accordion, select) and styled to these tokens.
- Charts: custom SVG or visx, styled here. Do not use a library's default look.
- Motion: CSS for micro-interactions and entrances; the `motion` library only where shared-layout movement needs it (sliding tab pill, active rail circle).
- Font: Plus Jakarta Sans replaces Inter as soon as the package can be installed (blocked by pnpm's release-age policy until 9 Dec 2026, about 12:25 UTC).
