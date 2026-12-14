# Design reference: screen-recording analysis ("Haven" dashboard)

- **Source:** screen recording `Screen Recording 2026-12-08 at 9.44.37 PM.mov` (94 s, 3164×1914 at 2× density, ~53 fps). It records the demo at `codexrui.com/components/dashboard-v62`, a real-estate dashboard whose product is called **Haven**.
- **Status:** the team's **primary design reference** (8 Dec 2026). It replaces design directions A, B and C and the "Lines & Margins" proposal in [DESIGN.md](../../../DESIGN.md). DESIGN.md will be rewritten from this document.
- **Method:** frames taken every 0.25 s to find scene changes, then about 15 fps through each transition, plus full-resolution stills for detail and colour sampling. Key stills are in [frames/](frames/).
- **Measurements:** CSS pixels, read from 2× captures with a viewport of about 1580 px. Treat sizes as ±2 px and colours as ±3 per channel (video compression).

> **Team decisions (8 Dec 2026):** (1) using CodexUI's design is cleared; no licence issue. (2) AI LAB will design its own dark theme later. (3) This look is AI LAB's **main theme**, with AI LAB's own touches on top. Our logo, wording and screens stay AI LAB's.

---

## 1. Recording timeline (flow and navigation)

| Time | What happens |
|---|---|
| 0.0–1.0 | Blank page loads. |
| 1.0–1.3 | **Intro:** a dark-green full-screen stage, with the starburst logo pulsing in the centre. |
| 1.1–1.8 | The logo flies to its sidebar position (top left). A cream circle **grows out from the logo** (circular clip-path reveal) and uncovers the app. |
| 1.5–3.3 | Content builds in: cards fade up out of a blur, one after another; bars grow from the baseline; the donut draws clockwise segment by segment; the active nav item pops in. |
| 3.5–11 | Dashboard scroll. Hovering a bar moves the hatched highlight and its tooltip; hovering a row highlights it. |
| 12–14 | Messages popover opens from the chat button. |
| 15–22 | Search ("Search Anything…") opens a command palette under the field: "Jump to" pages, keyboard hints. Moving through results with the arrow keys and the mouse. |
| 22.7–26 | Notifications popover from the bell (badge "3"). Hovering rows. |
| 26.2 | Sidebar → **Listings**. Page transition (§6.2). |
| 27–36 | Listings: tabs, search field, filters, grid of illustrated property cards, "Show 12 more · 436 left". |
| 37.2 | → **Analytics**: KPI strip, area chart, donut, stacked bars, ranked bars, funnel, heatmap, leaderboard. |
| 45.5 | → **Properties**: status bar of segments, neighbourhood cards, sortable "All properties" table. |
| 53.2 | → **Clients**: master list (left) and detail (right), message box. |
| 58.7 | → **Schedule**: month calendar, "Today" panel, "Next 7 days" bars. |
| 64.2 | → **Maintenance**: 4 KPIs, trade filter chips, 3-column kanban (Open / In progress / Done). |
| 70.5 | → **Settings**: profile form, appearance (theme, accent, tilted cards, reduce motion, replay intro), region (currency), data (export, restore). |
| 79.0 | → **Help center**: searchable FAQ accordion, keyboard shortcuts, "Write to us" form. |
| 84–89 | Tooltip on the Sign-out icon; the avatar opens a user menu (Settings / Help center / Sign out). |
| 89.4–93 | **Sign out**: the app fades out; a centred card appears ("You're signed out", "Sign in as John"). Its logo **draws itself ray by ray** and then turns slowly. |

**Navigation model:** a fixed vertical icon rail (no labels) with tooltips; a persistent page header (title, subtitle, search, messages, notifications); the content area changes per route. A route change resets scroll to the top. The search palette lets you jump to any page from anywhere.

---

## 2. Overall theme and visual language

**In short:** *warm, calm and soft.* It reads as paper and stone rather than a tech dashboard: muted off-white "pebble" cards on a warm grey shell, near-black for primary actions, one deep forest green as the accent, and pastel data colours (sage, lavender, powder blue, sand). Large radii everywhere, pill shapes for every control, almost no borders (depth comes from tone steps and very soft shadows), and friendly flat illustrations and avatars.

Characteristic choices:

1. **Nested surfaces, no hard lines.** Page bg (mid grey) → app shell (light warm grey, radius ~40) → cards (off-white, radius ~28) → inner wells (shell grey, radius ~16) → chips. Each level is one tone step apart.
2. **Black is the primary-action colour.** Search submit, "New listing", "Add client", "Book viewing", "+ Event", "Done", the active nav circle and the active filter chip are all near-black `#161614`. Green is kept for *data and status*: bars, rings, positive deltas, toggles, unread dots.
3. **Circles and pills.** Icon buttons are perfect circles. Inputs, tabs, chips and buttons are full pills (`border-radius: 999px`).
4. **"Tilted cards"**, a playful signature. A few cards sit rotated about 0.5–1° (for example "Cost Breakdown"). They **straighten on hover** ("cards straighten when you reach for them"). It is a user setting.
5. **Hatched highlight.** The selected or hovered bar is dark green with thin diagonal stripes, not just a darker fill.
6. **Big, friendly numbers.** KPI values are large and heavy, with a small tinted delta pill and a muted comparison text after them.
7. **Illustrations instead of photos.** Property thumbnails are flat vector buildings on pastel skies. Avatars are flat illustrated people on pastel circles.

---

## 3. Design tokens (extracted)

### 3.1 Colour (light theme, sampled)

| Token | Hex | Where it is used |
|---|---|---|
| `--bg-page` | `#D7D8D3` | Area outside the app shell |
| `--bg-shell` | `#E8E7E2` | The large rounded app container; inner wells; tooltip bg `#E5E6E1` |
| `--surface` | `#FAFAF8` | Cards, popovers, sidebar rail, inputs, icon buttons |
| `--surface-hover` | `#F0F0EC` (approx.) | Hovered row or list item, selected palette item |
| `--ink` | `#191917` | Headings, values |
| `--ink-strong` / primary | `#161614` | Primary buttons, active nav, active chip, search submit |
| `--ink-muted` | `#7B7B79` | Subtitles, secondary text, axis labels |
| `--line` | `#D5D5D3` | Outline buttons (Weekday select, "…" circles), dividers |
| `--grid` | `#E9EAE4` dashed | Chart grid lines (dashed, 1 px) |
| `--accent` | `#375F47` (logo `#396149`) | Forest green: active bar, ring, toggles, progress bars, unread dots, badges with counts |
| `--accent-soft` | `#DBE2DB` | Idle bars, icon tile bg (green) `#DFE9E1`, positive delta pill `#E0ECE2` |
| `--data-sage` | `#90BE97` | Chart series 1 (Maintenance, House) |
| `--data-lavender` | `#AFAFD5` | Series (Saving, Studio); icon tile `#E3E2E8` |
| `--data-blue` | `#C0D3DA` | Series (Taxes, Townhouse) |
| `--data-sand` | `#E4D6B1` | Series (Repair, Villa); icon tile `#EFE7D4` |
| `--data-clay` | `#D9A99A` (approx.) | Series (Office) |
| `--danger` | `#C0453A` (approx.) | Notification count badge, "Urgent" text; soft bg `#F6E1DC` |
| `--warning` | `#C08A2E` (approx.) | "High" priority text; soft bg `#F6EBD3`; star rating `#D9A33A` |
| `--info-soft` | `#E3E2EE` | "Medium" priority and "Lease signing" chip (lavender) |

Delta pill: green text `#3E7A52` on `#E0ECE2`, with a ↗ trend icon.
Status chips: "For rent" (neutral grey text), "For sale" (green text), "Active" (green on green-soft), "Lead" (amber on amber-soft), "Closed" (grey).

**Accent options (Settings → Accent):** forest green `#375F47`, deep teal blue `#2C5B70`, rust `#A0522D`, plum `#5B3F7A` and charcoal `#2A2A2A`. The accent re-colours "bars, rings, the logo and buttons".
**Dark theme:** a switch exists (Light / Dark) but was not shown in the recording. We will need to design it.

### 3.2 Typography

- **Family:** a geometric-humanist grotesk, most likely **Plus Jakarta Sans** (single-storey forms, round dots, tight numerals). One family for everything; tabular numerals in tables and charts.
- **Scale (approx. CSS px):**

| Role | Size / weight | Example |
|---|---|---|
| Page title | 40–44 / 600, letter-spacing −0.02em | "Hello, John!", "Analytics" |
| Page subtitle | 18 / 400, muted | "Explore information and activity…" |
| KPI value | 34–40 / 600 | "1,520", "$3.7M" |
| Card title | 20 / 600 | "Report Sales", "Revenue vs running costs" |
| Card subtitle | 14 / 400, muted | "$82.2k on an average week" |
| Body / row title | 15–16 / 500 | "Olivia Reyes", "No heat in bathroom" |
| Meta / caption | 13–14 / 400, muted | "12h ago", "Maple Heights · House" |
| Overline | 12 / 600 uppercase, +0.06em, muted | "JUMP TO", "DEALS", "VISITS" |
| Chip / button | 14–15 / 500 | "New listing", "Weekday" |

Sentence case everywhere. Middle dots (·) separate metadata. Currency is abbreviated ($376k, $3.2M).

### 3.3 Spacing, radius, elevation

- **Base unit 4 px.** Card padding is 24 (big cards 28–32). Gap between cards is 20. Shell padding is 32 left/right and 32 top. The header sits 24 above the first row of cards.
- **Radius:** shell 40 · card 28 · popover 24 · inner well / stat tile 16–18 · thumbnail 20 · input and button pill 999 · icon button full circle · heatmap cell 10 · bar 12 (top corners, a slight radius at the base too).
- **Elevation:** cards have almost none (tone contrast does the work), `0 1px 2px rgb(0 0 0 / .03)`. Popovers and the command palette: `0 24px 48px -12px rgb(20 20 15 / .18), 0 2px 6px rgb(0 0 0 / .05)`. The search pill and icon buttons have a soft drop shadow (`0 8px 24px -8px rgb(0 0 0 / .10)`).
- **Borders:** only on outline controls (1 px `--line`) and on table and list dividers (1 px, very light).

### 3.4 Iconography

Lucide-style outline icons, 1.5–1.75 px stroke, 20–24 px; rounded caps. Icon tiles are 52 px circles in a soft data colour holding a 22 px icon in the matching darker shade.

---

## 4. Layout

```
┌ page bg (#D7D8D3) ─────────────────────────────────────────────────────┐
│ ┌ app shell (#E8E7E2, r=40) ─────────────────────────────────────────┐ │
│ │ [logo]   Page title                        [ Search Anything… (●)] (💬)(🔔) │
│ │          subtitle                                                       │
│ │ ┌rail┐  ┌ content grid (12 col, gap 20) ─────────────────────────────┐ │
│ │ │ ●  │  │ KPI  KPI  KPI (KPI)                                         │ │
│ │ │ ○  │  │ big chart (8 col)            │ side card (4 col)          │ │
│ │ │ ○  │  │ list card (6)                │ list card (6)              │ │
│ │ │ …  │  └─────────────────────────────────────────────────────────────┘ │
│ │ │ ⚙ ?│                                                                   │
│ │ └────┘                                                                   │
│ │  ⇥ (sign out)  (avatar)                                                  │
│ └──────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

- **Logo** sits above the rail, in line with the page title.
- **Icon rail:** a 58 px wide floating pill (`--surface`, r=29), vertically centred from the top. Main destinations first, a gap, then Settings and Help. Sign-out and the avatar sit *outside and below* the pill. The active item is a 40 px black circle with a white icon. Badges (red count, e.g. maintenance "5") sit at the top right of an icon.
- **Header** is part of each page (it scrolls with the content). Title and subtitle on the left; search pill (about 420 × 68) and two 68 px circular icon buttons on the right.
- **Grids per page:** 3 or 4 KPI tiles across; 2:1 or 1:1 chart rows; a 4-column card grid (Listings); a master–detail split of 2:3 (Clients); calendar 2 : side panel 1 (Schedule); 3 equal kanban columns (Maintenance); settings in a 1:1 two-column card layout.
- **Scrolling:** the whole shell scrolls with the page (not an inner pane). The scrollbar is thin and only shows while scrolling.

---

## 5. Component catalogue

### 5.1 Shell and navigation
| Component | Anatomy and behaviour |
|---|---|
| **Icon rail** | Circular hit targets (44 px). Hover: icon darkens with a light circle behind it. Active: black filled circle; switching moves it at once with a small scale-in (0.85 → 1, ~200 ms). Tooltip on hover (black pill, white 12 px text, appears to the right). |
| **Page header** | Title and subtitle; they blur and fade in on route change. |
| **Search pill** | Placeholder "Search Anything…", with a black circular submit button inside on the right. Focus opens the **command palette**. |
| **Icon button** | 68 px white circle with a soft shadow. Unread: a small red dot (messages) or a red count badge (notifications). |
| **User menu** | Popover from the avatar: avatar + name + email header, divider, rows with icons (Settings, Help center, Sign out). Hovered row: a grey pill. |
| **Back pill** | (Demo chrome only: the floating "‹ Back" pill bottom left belongs to the CodexUI viewer, not the product.) |

### 5.2 Popovers
| Component | Details |
|---|---|
| **Messages** | Title "Messages" + "3 unread". Rows: 52 px avatar, name (600), one-line preview (truncated), time at top right, green count badge below it. Read rows show "You: …" in muted text. |
| **Notifications** | Title + "Mark all as read" (muted link). Rows: green unread dot at the far left, icon tile (tag, bolt, calendar, people, receipt), title (600), muted detail, time. Hovered row: a light pill highlight. |
| **Command palette** | Anchored under the search pill, same width. Overline "JUMP TO"; rows have a circular icon tile, title, and "Page" type label; the selected row has a grey pill bg and a → arrow at the right. Footer of key hints: `↑ ↓ to move · ↵ to open · ⌘K from anywhere`. Scrollable list. |
| **Tooltip (chart)** | Shell-grey rounded box (r=16): coloured dot + value (600) and a muted second line ("Avg. Sunday · last 12 weeks"). It sits above the active bar. |

All popovers: `--surface`, r=24, large soft shadow, 20 px padding, enter with fade + 4 px slide-down + scale 0.98 → 1 (~160 ms), exit faster.

### 5.3 Cards and data display
| Component | Details |
|---|---|
| **KPI card (dashboard)** | Icon tile + label (20/600) + circular "…" outline button; value (40/600) + delta pill + muted "Last month total 1,425". |
| **KPI tile (analytics/maintenance)** | Label (muted) on top, value + delta pill, caption. Variant with a **ring gauge** (75% occupancy) and a "See homes →" link. Variant with an icon circle on the left (Open / In progress / Done / Repairs billed). |
| **Bar chart** | Wide rounded bars on dashed grid lines; idle `--accent-soft`; selected = accent + diagonal hatch; tooltip above; "Weekday ▾" outline select in the corner. |
| **Donut** | Thick ring (~22% of radius) with **gaps between segments** and rounded ends; centre value (28/700) + muted caption; legend with dots on the right or below, with percentages. |
| **Area / line chart** | Accent line 2.5 px, smoothed curve, vertical gradient fill (accent 20% → 0%); a second series as a lavender dashed line; legend at the top right (short line swatches). |
| **Stacked bars** | Monthly columns stacked sage / sand / blue / lavender with small gaps and rounded segments; legend chips toggle series on and off ("tap the key to hide a kind"); a proportional summary bar beneath with percentages. |
| **Ranked bar list** | Name + meta on the left, horizontal accent bar on a light track, value on the right (Top neighbourhoods, Agent leaderboard with rank number and avatar). |
| **Funnel** | Rows: label · centred dark-green pill whose width is proportional to the count · % at the right. |
| **Heatmap** | Day × hour grid of rounded squares in 5 green-tint steps; hovered cell gets an accent ring and shows its count ("Hover a square for the count"). |
| **Segment status bar** | One full-width bar split into coloured segments (For sale / For rent / Sold / Rented / Off market) + legend chips below, used as filters ("Tap a status to filter the table"). |
| **Stat card with progress** | Neighbourhood: name with pin icon, big count + "homes", thin progress bar + "% let", muted average price. |
| **List rows** | Thumbnail/icon tile 44–52 px + title + meta + right-aligned value (600). Hover: rounded grey highlight inside the card. |
| **Table** | Header row muted 13 px with a sortable column ("Added ▾"); rows 56 px with thumbnail, two-line cell, status chip, numbers, agent avatar + name, date. No vertical lines; hairline row dividers; hover highlight. Header has filter selects ("Every type ▾") and a "CSV" export button. |
| **Property card** | Pastel illustrated thumbnail (r=20) with a status chip (top left) and a circular star toggle (top right; filled amber when starred); price (20/700, "/mo" muted); address (600); location row with pin; divider; facts row (bed, bath, area icons) + agent avatar. |
| **"Show more" pill** | A centred outline pill below the grid: "Show 12 more · 436 left". |

### 5.4 Inputs and controls
| Component | Details |
|---|---|
| **Segmented tabs** | Shell-grey track (pill); the active segment is a white pill with a slight shadow ("On market / For sale / For rent / Starred / Sold", "6 months / 12 months / 24 months", "Light / Dark", "$ USD / € EUR / £ GBP"). The active pill **slides** to the new segment. |
| **Filter chips** | Grey soft pills; the active one is black with white text ("Every trade / Plumbing…", "All / Buyers / Tenants / Owners"). |
| **Select (outline pill)** | 1 px border, leading icon, label, chevron ("Weekday ▾", "Every type ▾", "Newest first ▾"). |
| **Search field (inline)** | Shell-grey filled pill, leading magnifier, muted placeholder ("Address, area or ID"). |
| **Primary button** | Black pill, white text, leading "+" icon. Hover: slightly lighter; press: scale 0.97. |
| **Secondary button** | White or outline pill with an icon ("Export", "Replay intro", "Start", "CSV"). Destructive variant: red text ("↺ Restore"). |
| **Disabled button** | Grey filled pill ("Save changes" before any edit, "Send" with an empty message). |
| **Text input** | White field, 1 px light border, r=12, 44 px tall, label above (13 px muted). |
| **Textarea** | Same style, with a resize handle. |
| **Toggle** | 44×26 pill; on = accent track with a white knob; off = light grey track. |
| **Colour swatch picker** | 28 px circles; the selected one gets an outer ring in the same colour. |
| **Accordion (FAQ)** | Rows with question (600) + chevron; the open row shows the answer paragraph + a "Take me there →" link; hairline dividers. |
| **Kbd hint** | Small rounded grey key caps (⌘ K, /, ↑ ↓, ↵, Esc) beside descriptions. |
| **Message composer** | Pill input "Message Ethan…" + a send button that is grey until you type. |

### 5.5 Domain blocks (patterns to reuse for AI LAB)
| Block in Haven | Pattern | AI LAB equivalent |
|---|---|---|
| Dashboard KPIs + charts + lists | Overview page | Student or teacher home: attendance %, pending submissions, average marks, lab hours |
| Listings grid | Illustrated card grid + tabs + filters | Course catalogue / experiments / resources |
| Analytics | Chart-heavy report page | Department and course analytics, at-risk students |
| Properties table | Status bar + table | Students or submissions table with status segments |
| Clients master–detail | List + profile + activity + composer | Student profile, teacher ↔ student messages |
| Schedule calendar | Month grid with coloured event chips + today panel + 7-day load bars | Timetable, lab slots, exams, deadlines |
| Maintenance kanban | Columns with counts, priority chips, Start/Done buttons, drag | Assignment review queue (To review / In review / Graded), lab-record approval |
| Settings | Cards of label/description rows + control at the right | Same |
| Help center | FAQ + shortcuts + contact form | Same |
| Signed-out card | Centred card with animated logo | Sign-in / signed-out screens |

**Schedule details:** day cells are rounded tiles (r=14) in shell grey; today = white tile with an accent outline and a black circle around the date number; event chips are tinted per type (viewing = green-soft, inspection = sand, lease signing = lavender, closing = black chip with white text); past events are **struck through** and faded; "+1 more" overflow; the "Today" panel lists events with time, duration, type chip, place thumbnail, people and ✓ / 🗑 actions.

**Kanban card:** a circular category icon + ID (muted, 600) + priority chip (Urgent red-soft, High amber-soft, Medium lavender-soft, Low grey); title (600); "Category | Address" muted; divider; assignee avatar + name + time; action button (outline "Start" in Open, black "Done" in In progress; Done shows cost · date instead). The column header has a status icon, name and a count bubble. The hovered card lifts (shadow). Hint text: "Drag a card to another column, or use its buttons."

---

## 6. Motion

The motion style is **soft, quick and layered**: everything eases out (no bounce except tiny pops), with small distances (4–12 px), blur used as part of fades, and staggered build-ins. Settings offers "Reduce motion" (turns entrance animations off) and the OS `prefers-reduced-motion` setting should do the same.

Suggested curves: `--ease-out: cubic-bezier(.22,1,.36,1)`; `--ease-in-out: cubic-bezier(.65,0,.35,1)`. Durations: micro 120–160 ms, element 240–320 ms, page build 600–800 ms in total.

### 6.1 Intro (first load and "Replay intro"), about 2.3 s
1. Full-screen forest-green stage (`#24392C` → slightly lighter radial centre); the logo appears in the centre at about 48 px and gives a slow pulse (0–250 ms).
2. The logo moves (scale down + translate) to its sidebar position (~250 ms, ease-in-out).
3. From the logo's position, a **circular clip-path reveal** of the cream app grows to cover the screen (~500 ms, ease-out). As it passes, the UI is already there but blurred and faint.
4. **Staggered build-in** (from about 0.5 s): header → KPI cards → chart cards → lists. Each element goes from opacity 0, blur 8 px, translateY 8 px to its final state in about 300 ms, with 40–60 ms between items.
5. **Data animation:** bars grow from the baseline (scaleY, staggered left → right, ~60 ms each); the donut draws each segment in turn clockwise (stroke-dashoffset); numbers can count up; the active nav circle scales in last.

### 6.2 Page (route) transition, about 700 ms
Seen on every sidebar change (e.g. 26.2 s, 78.9 s):
1. The old page content **disappears at once** (no exit animation); scroll resets to the top. The rail, logo, search and icon buttons stay where they are.
2. The new page's **card shells appear first** as empty, slightly see-through surfaces (skeleton-like), roughly 0–150 ms.
3. The page title and subtitle **fade in from a blur** (blur 6 → 0).
4. Card contents build in **top-left to bottom-right**, item by item (list rows and grid cards one after another ~50 ms apart, each fading up from a blur). In grids, the illustrations appear slightly before the text.
5. The active rail circle moves to the new item instantly with a small pop.

### 6.3 Micro-interactions
| Trigger | Response |
|---|---|
| Hover a chart bar | The highlight (accent + hatch) moves to that bar with a colour cross-fade (~200 ms); the tooltip slides across and its text updates. On leaving, it returns to the default bar (today / Sunday). |
| Hover a heatmap cell | Accent ring + count tooltip. |
| Hover a list row / table row / palette row / menu row | Rounded grey highlight fades in (120 ms). |
| Hover a tilted card | Card rotates back to 0° (and may lift slightly), ~300 ms ease-out. |
| Hover a kanban card | Shadow grows (lift). Drag: card follows the pointer and the target column highlights. |
| Hover a property card | Pointer cursor; slight lift. The star toggles to filled amber with a pop. |
| Click search / icon button | Popover fades in, slides 4 px and scales 0.98 → 1; the button gets a pressed state. Esc or a click outside closes it. |
| Segmented tab change | The white active pill slides between segments (~250 ms). |
| Toggle | Knob slides and the track colour cross-fades (~200 ms). |
| Accordion | Height animates open (~250 ms); the chevron rotates 180°. |
| Rail icon hover | Tooltip (black pill) appears to the side after a short delay. |
| Buttons | Hover darkens or lightens slightly; press scales to 0.97. |
| Badge / unread dot | Static (no pulse seen). |
| Sign out | App fades out (~150 ms) → the signed-out card fades and scales in → the logo **draws ray by ray clockwise** (~600 ms, each ray growing out from the centre) → then turns slowly and keeps turning while idle. |
| "Show 12 more" | The next cards build in with the same staggered fade-up. |

---

## 7. Interaction and behaviour notes

- **Keyboard first:** ⌘K / Ctrl+K and "/" open search from anywhere; ↑ ↓ move; ↵ opens; Esc closes any menu, panel or dialog. Shortcuts are listed in the Help center.
- **Filters are immediate:** tabs, chips, segment-bar legends and chart legends filter in place with no "Apply" button. Counts update live ("448 homes · average price $681k").
- **Progressive disclosure:** "See All" / "See Detail" links on cards; "Show 12 more · N left" in grids; "+1 more" in calendar cells.
- **Inline actions on items:** Start / Done on kanban cards, ✓ / delete on events, star on cards and clients, a status select on a client profile.
- **Preferences are local and explained:** each setting row has a plain-language description ("Saved in this browser", "Turns the entrance animations off").
- **Empty states** are short sentences in muted text ("No visits booked.").
- **Friendly copy:** sentence case, plain words, "Hello, John!", "You're signed out. Your changes are saved in this browser."

---

## 8. Recommendations for AI LAB

1. **Adopt:** the token set (§3), the nested-surface layout, the icon rail + header, black primary buttons + one accent, pastel data colours, pill controls, the motion system (§6), the command palette, popovers, the kanban, calendar, table and chart patterns.
2. **Adapt:** replace the real-estate content with LMS content (§5.5). Draw our own illustrations for courses and experiments in the same flat pastel style, or use icon tiles until we have them. Design a new AI LAB logo mark; do not reuse the Haven starburst, although an animated mark in the same spirit is fine.
3. **Still to design:** the **dark theme** (not shown), mobile and tablet layouts (the rail becomes a bottom bar), the code workspace (Monaco inside this language), AI chat panels, and accessibility checks. Some muted greys on `#FAFAF8` need checking against 4.5:1, and the tilted cards must stay off for reduce-motion users.
4. **Stack fit:** everything maps onto the current web stack (React, Tailwind v4, Radix). Charts need a library or custom SVG (e.g. visx or Recharts styled to these tokens). Motion can use CSS plus the `motion` library for the stagger and the clip-path reveal. The font changes from Inter to Plus Jakarta Sans (`@fontsource-variable/plus-jakarta-sans`).

## 9. Frame index

| File | Shows |
|---|---|
| [01-dashboard](frames/01-dashboard.jpg) | Dashboard, KPIs, bar chart, tilted donut card |
| [02-messages](frames/02-messages.jpg) | Messages popover |
| [03-command-search](frames/03-command-search.jpg) | Command palette |
| [04-notifications](frames/04-notifications.jpg) | Notifications popover |
| [05-listings](frames/05-listings.jpg) | Listing tabs, filters, property cards |
| [06-analytics](frames/06-analytics.jpg) | KPI strip, area chart, portfolio donut |
| [07-analytics-heatmap](frames/07-analytics-heatmap.jpg) | Stacked bars, heatmap, leaderboard |
| [08-properties-table](frames/08-properties-table.jpg) | Data table |
| [09-clients](frames/09-clients.jpg) | Master–detail |
| [10-schedule](frames/10-schedule.jpg) | Calendar, today panel, 7-day bars |
| [11-maintenance-kanban](frames/11-maintenance-kanban.jpg) | Kanban |
| [12-settings](frames/12-settings.jpg) | Appearance and region settings |
| [13-help-center](frames/13-help-center.jpg) | FAQ, shortcuts, contact form |
| [14-user-menu](frames/14-user-menu.jpg) | Avatar menu |
| [15-intro-sequence](frames/15-intro-sequence.jpg) | Intro, 1.0–3.3 s, every 80 ms |
| [16-page-transition](frames/16-page-transition.jpg) | Dashboard → Listings, every 67 ms |
| [17-signout-logo](frames/17-signout-logo.jpg) | Sign-out card and logo draw |
| [18-bar-hover](frames/18-bar-hover.jpg) | Bar highlight and tooltip moving |
