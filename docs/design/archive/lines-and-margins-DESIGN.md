# Design: AI LAB — "Lines & Margins"

The locked design system for the AI LAB website (and later the mobile app). Every screen is built from this file. Change it on purpose; the file is the rule.

- **Status:** proposal v1, 8 Dec 2026, for team review
- **Applies to:** every screen in [docs/roadmap.md](docs/roadmap.md), Phases 1 to 5
- **Replaces:** the placeholder screens and the earlier prototype's look (blue-violet gradients, dark sidebar, emoji). Nothing of that look carries over.
- **Visual specimen:** [docs/design/specimen.html](docs/design/specimen.html) shows the palette, type, components and the signature patterns, in light and dark. Open it with the `design-specimen` preview (port 4321), or any static server pointed at `docs/design`.

---

## 1. The idea

> **A college you can find your way through.** Every course is a *line*, every task a *station* on it, and every piece of work carries its review in the *margin*.

Every LMS is a list of boxes, and most "AI" products are near-black with a neon glow. AI LAB is neither. It borrows from two things students and teachers already trust:

1. **Wayfinding.** Transit maps and Swiss signage get thousands of people to the right place without a manual. Each course gets its own line colour. Its modules are stations, and deadlines are stops you can see coming. Course codes (CS201, DCHE-5) are set big and calm, like platform numbers.
2. **The reviewed manuscript.** A marked-up record with notes in the margin. Teacher feedback, AI feedback, plagiarism notes and version changes all sit *beside* the work they refer to, anchored to the exact line, never in a separate tab.

These two ideas run the whole product: navigation, the course page, the lab record, the review queue and the code workspace.

### Signature objects (what AI LAB is remembered by)

| Signature | Where it lives | What it replaces |
|---|---|---|
| **The Semester Line** | Course page, Today page, calendar | Moodle's long scroll of topic boxes |
| **The Margin** | Lab record, assignment review, workspace, plagiarism comparison | Feedback hidden in a separate tab or popup |
| **The Marker** | Current item, selection, things that need you | Blue "active" pills and coloured badges everywhere |

## 2. Principles

1. **The work is the interface.** Code, records and submissions get the space. Chrome is quiet, thin and the same everywhere.
2. **Show what's next, not everything.** Every screen answers "what should I do now?" in its first line.
3. **Density with calm.** Teachers grade 60 records in a sitting. Tables before cards, keyboard before mouse, no decoration between the eye and the data.
4. **One accent, used like a highlighter.** Colour marks only what needs attention. Course line colours are identity, never decoration.
5. **Honest states.** Every region has loading, empty, error and full states. Nothing fakes data, AI output or program output. "Not available yet" is a designed state, not an error.
6. **Familiar where it counts.** Tabs, breadcrumbs, tables and ⌘K work exactly as people expect. The originality is in the idea, the type and the signature patterns, never in reinventing a checkbox.

## 3. Colour

All colours are OKLCH tokens. No literal colour appears outside the token block. There are two themes: **Chalk** (light, default) and **Slate** (dark). The workspace and exam mode always use Slate.

### 3.1 Neutrals and roles

| Role | Token | Chalk (light) | Slate (dark) | Used for |
|---|---|---|---|---|
| Ground | `--color-paper` | `oklch(0.975 0.005 160)` #f4f8f6 | `oklch(0.20 0.012 170)` #111815 | Page background |
| Panel | `--color-paper-2` | `oklch(0.955 0.007 160)` #ecf2ee | `oklch(0.235 0.012 170)` #19201d | Side rail, toolbars, table heads |
| Well | `--color-paper-3` | `oklch(0.925 0.009 160)` #e1e8e4 | `oklch(0.27 0.012 170)` #212825 | Hover, inputs, code blocks |
| Ink | `--color-ink` | `oklch(0.23 0.025 165)` #11211a | `oklch(0.95 0.008 160)` #eaf0ed | Text, primary buttons |
| Ink 2 | `--color-ink-2` | `oklch(0.38 0.02 165)` #394640 | `oklch(0.82 0.01 160)` #bfc6c2 | Secondary text |
| Muted | `--color-muted` | `oklch(0.50 0.015 165)` #5c6661 | `oklch(0.70 0.012 165)` #98a19c | Meta text, placeholders |
| Rule | `--color-rule` | `oklch(0.88 0.01 165)` #d2dad6 | `oklch(0.33 0.012 170)` #303734 | Hairlines, borders |
| Marker | `--color-marker` | `oklch(0.90 0.16 98)` #fade4e | `oklch(0.86 0.15 98)` #ebd14d | Current item, selection, "needs you", text highlight |
| Marker ink | `--color-marker-ink` | = ink (light) | #11211a | Text on the marker |
| Focus | `--color-focus` | ink, 2px, plus a 2px marker halo | chalk, 2px, plus marker halo | Keyboard focus |

The ink is a deep **blackboard green-black**, not pure black. The ground is a cool **chalk** white with a faint green tint. Together they read as a classroom without drawing one: no texture, no grain, no chalk effects.

**Contrast (checked):** ink on paper 15.6:1, muted on paper 5.6:1, ink on marker 12.5:1. Slate: chalk on slate 15.6:1, muted 6.8:1. All text passes WCAG AA, and body text passes AAA.

### 3.2 Status colours

Status is never shown by colour alone: it always has an icon and a word.

| State | Token | Chalk | Slate | Meaning in AI LAB |
|---|---|---|---|---|
| Done | `--color-ok` | `oklch(0.52 0.12 152)` #227c45 | `oklch(0.74 0.13 152)` #65c281 | Verified, passed, graded, present |
| Attention | `--color-warn` | `oklch(0.55 0.12 65)` #a0600b | `oklch(0.78 0.12 70)` #e8a95c | Due soon, correction requested, late |
| Problem | `--color-danger` | `oklch(0.53 0.19 28)` #c22823 | `oklch(0.70 0.16 28)` #f17264 | Overdue, failed test, error, absent |
| Neutral | `--color-ink-2` | | | Draft, submitted, waiting |

### 3.3 Course lines (identity colours)

Each course is given one line colour when it's created, in this order. The colour is used only for the course's line, its station dots, its code tile and its calendar entries. It is never used for buttons, links or text.

| Line | Chalk `oklch(0.58 0.14 h)` | Slate `oklch(0.74 0.12 h)` |
|---|---|---|
| Vermilion (h 32) | #bf5542 | #ec8d7a |
| Cobalt (h 260) | #4678cc | #7eabf6 |
| Moss (h 140) | #488e38 | #81bd74 |
| Ochre (h 80) | #a56e00 | #d2a249 |
| Teal (h 190) | #00938d | #2ac3bb |
| Berry (h 355) | #b8527e | #e68aaf |
| Sea (h 225) | #0089b8 | #41bae4 |
| Rust (h 55) | #b75f0b | #e5955d |

All lines are at least 3.5:1 against the ground (enough for marks and lines). Text inside a course tile is always ink. **No violet or lavender** is used anywhere in the product's own design (hues 280 to 320 are excluded).

### 3.4 Colour rules

- **One primary action per view** is filled ink (Chalk) or chalk (Slate). There is no blue button.
- **The marker** marks the current item, the selection and anything waiting on the user. Never more than one marked region in view, apart from text highlights.
- **No gradients**, no glows, no glassmorphism, no coloured shadows.
- **Dark mode is designed, not inverted:** surfaces step up in lightness instead of using shadows.

## 4. Typography

Three families, each with one job.

| Role | Face | Source | Why |
|---|---|---|---|
| **Display**: page titles, course codes, big numbers, the wordmark | **Erode** (variable, 300–700) | Fontshare (free, commercial use) | A sharp, high-contrast serif with sturdy figures. It gives AI LAB an academic, published voice no SaaS template has. Used large and sparingly. |
| **UI and body**: everything else | **Switzer** (variable, 300–700) | Fontshare (free, commercial use) | A neutral Swiss grotesk with clear figures and good small sizes. The wayfinding voice. |
| **Code and measurements**: code, terminal, test output, marks, times | **JetBrains Mono** (variable) | Google Fonts / JetBrains (OFL) | Made for code, with clear 0/O and 1/l, and ligatures off by default. |

Inter, Roboto, Poppins and the system font stack are deliberately not used.

### 4.1 Scale

Ratio about 1.2 (an app scale, not a marketing one). The base is 16px. Dense tables may step down to 14px; nothing ever goes below 13px.

| Token | Size / line | Face · weight | Use |
|---|---|---|---|
| `--text-display` | 48 / 52 | Erode 500 | Course code on the course page, exam result |
| `--text-title` | 34 / 40 | Erode 500 | Page title (one per page) |
| `--text-h2` | 23 / 30 | Switzer 600 | Section heads |
| `--text-h3` | 19 / 26 | Switzer 600 | Card and panel heads |
| `--text-body` | 16 / 26 | Switzer 400 | Reading text, forms |
| `--text-ui` | 15 / 22 | Switzer 500 | Buttons, nav, tabs |
| `--text-small` | 14 / 20 | Switzer 400 | Table cells, meta, help text |
| `--text-micro` | 13 / 18 | Switzer 500 | Badges, timestamps |
| `--text-code` | 14 / 22 | JetBrains Mono 400 | Code, terminal, output |

### 4.2 Type rules

- Headings use one weight and one colour. There is never one coloured or italic word inside a heading.
- **No eyebrows, no tracked capitals, no small caps.** Labels, table heads, tags and nav are Switzer, one step smaller, sentence case.
- Numbers in tables, marks and timers use tabular figures (`font-variant-numeric: tabular-nums`).
- Reading width is at most 68 characters (experiment theory, records). Tables may run wider.
- Bold and italic are never synthesised (`font-synthesis: none`).

## 5. Space, shape and depth

| Token | Value | Notes |
|---|---|---|
| Spacing scale | 4, 8, 12, 16, 24, 32, 48, 64, 96 | 4px base. Inside components 8–16, between groups 24–32, between page regions 48+. |
| `--radius-control` | 6px | Buttons, inputs, tags |
| `--radius-panel` | 10px | Panels, popovers, dialogs |
| `--radius-pill` | 999px | Station dots, avatars, toggles only |
| `--rule-hair` | 1px | All borders are hairlines in `--color-rule` |
| `--shadow-pop` | `0 8px 24px oklch(0.23 0.025 165 / 0.12)` | Only for popovers, menus, the command palette and dialogs |
| Container | max 1280px content, 24px gutters (16px on phones) | Gutters grow on wide screens; the grid doesn't |
| Control heights | 36px default, 32px dense, 44px touch | Hit areas are always at least 44px |

**Cards are used sparingly.** A page is panels separated by hairlines, not a mosaic of floating boxes. There's never a card inside a card.

## 6. Iconography and imagery

- **Icons:** Lucide at 1.5px stroke, 16px in UI and 20px in navigation, always in `currentColor`. They're never decorative and never in coloured tiles. No emoji anywhere in the interface.
- **File and language icons** (Python, C, Java, PDF, ZIP): the real brand marks in their own colours, small.
- **People:** real profile photos when uploaded, otherwise initials on `--color-paper-3`. Never generated faces.
- **No illustrations, robots or mascots.** The AI is shown by what it does: a margin note labelled "AI feedback". There's no robot drawing.
- **Empty states** are a short sentence and the one action that fills them, never a cartoon.

## 7. Motion

The character is **brisk and quiet**. Motion shows a change of state and is never decoration.

| Token | Value | Use |
|---|---|---|
| `--dur-micro` | 120ms | Hover, press, toggles, focus |
| `--dur-short` | 200ms | Menus, popovers, tabs, margin notes sliding in |
| `--dur-medium` | 320ms | Dialogs, the station filling when work is completed |
| `--ease-out` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | Things arriving |
| `--ease-in-out` | `cubic-bezier(0.6, 0, 0.3, 1)` | Things moving within the view |

- Only `transform` and `opacity` are animated. Never `transition: all`, never width or height.
- **Signature moments** (the only "delight"):
  - When a record is verified, its station on the Semester Line fills with the course colour (320ms).
  - When a margin note arrives, it slides 8px in from the margin side.
- Buttons press 1px down; rows and linked panels get a background step on hover. Nothing tilts, bounces or parallaxes, and nothing fades in on scroll.
- Under `prefers-reduced-motion`, every transition becomes instant and nothing stays hidden.

## 8. Components

Every control has eight states: default, hover, focus-visible, active (pressed), disabled, loading, error and success. `:focus-visible` appears instantly, as a 2px ring plus a marker halo.

### 8.1 Buttons

| Kind | Look | Use |
|---|---|---|
| **Primary** | Ink fill, chalk text, 6px radius, 36px | The one main action of a view ("Submit record", "Verify") |
| **Secondary** | Hairline border, ink text | Other actions |
| **Quiet** | Text only, underline draws on hover | Tertiary actions in toolbars |
| **Danger** | Hairline in danger colour; it fills only inside a confirmation dialog | Delete, revoke, remove student |

Labels are a verb and an object: "Verify record", not "OK". An icon goes before the label. Shortcut hints sit on the right in mono at `--text-micro`.

### 8.2 Inputs and forms

- 36px tall, `--color-paper-3` fill, hairline border that darkens to ink on focus. The label is always visible above the field; a placeholder is never a label.
- Help text sits below; an error replaces it in danger colour with an icon and says how to fix it.
- Long forms are single-column with sections. Drafts save automatically, shown by a quiet "Saved 12:04" in the form's header.

### 8.3 Tables (the main teacher surface)

- Head row on `--color-paper-2`, sentence case, `--text-small` 500. Rows are 44px with hairline separators and no zebra stripes.
- Sticky head and sticky first column. Sortable columns show an arrow only when sorted.
- Selection: a checkbox column, and the selected row gets the marker as a 3px left bar plus `--color-paper-3`.
- Filters live in a row above the table and are reflected in the URL.
- Keyboard: j/k to move, x to select, Enter to open.

### 8.4 Status tags

Small: 22px tall, 6px radius, icon plus word, tinted background at 12% of the status colour with text in the full colour. For example "Verified" (ok), "Correction requested" (warn), "Overdue" (danger), "Submitted" (neutral). There's no dot-only status.

### 8.5 Navigation shell

- **Top bar (56px):** the wordmark "AI LAB" in Erode 600, then the context breadcrumb (course › module › item), then ⌘K search, inbox and the user menu on the right.
- **Side rail (240px, collapsible to 64px):** it's earned because there are more than seven destinations, and it collapses to a menu under 960px. Items are grouped by task, not by feature:
  - **Student:** Today · Courses · Lab · Calendar · Progress · Inbox
  - **Teacher:** Today · Courses · Review · Attendance · Insights · Inbox
  - **Admin:** Institution · People · Courses · System
- Each course listed in the rail shows its line colour as a 3px bar and its code.
- The current item gets the marker bar plus ink text. There's no filled pill.

### 8.6 Command palette (⌘K)

Opens centred, 640px wide, with `--shadow-pop`. Results are grouped as Go to, Courses, People, Work and Actions. Every result shows its keyboard path. It's the fastest way to get anywhere, and the default for teachers.

### 8.7 Dialogs, menus and toasts

- **Dialogs are the last answer.** Inline editing and disclosure come first. Dialogs are only for confirmations and focused tasks; they're 480–640px wide and close with Esc.
- **Destructive actions** are confirmed by naming the thing ("Remove S. Kumar from CS201?") or can be undone with a toast.
- **Toasts** appear bottom-left, one at a time, with an action ("Undo") where possible. They're never used for errors that need fixing; those go inline.

### 8.8 Loading, empty, error, unavailable

| State | Design |
|---|---|
| Loading | A skeleton in the exact shape of what's coming, in `--color-paper-3`, with a gentle shimmer that stops under reduced motion |
| Empty | One sentence on what belongs here and one action: "No experiments yet. Add the first experiment." |
| Error | What broke, in plain words, plus "Try again". Technical details go in a collapsible section for admins. |
| Unavailable (hardware) | Calm and specific: "Code execution isn't connected yet. Your code is saved; you can run it once the lab server is online." There's no error colour, because nothing is broken. |

## 9. Signature patterns

### 9.1 The Semester Line (course page and Today)

- A vertical line in the course colour runs down the left of the course page. Each **module is a station**: a 14px ring on the line with the module title in Switzer 600 beside it.
- Items hang off their station as rows: resources, experiments, assignments, quizzes. Each row shows a type icon, title, due date (mono, tabular) and status tag.
- Station states:
  - **Empty ring:** not started.
  - **Half fill:** in progress.
  - **Full fill:** all items done.
  - **Lock icon in the ring:** locked until a date or until the previous module is finished.
- **The marker** sits on the next thing to do, so the first glance answers "what now?".
- On **Today**, each enrolled course is a short horizontal line segment showing the next three stops. Like a departures board, the next deadline across all courses is first.
- On a phone the line stays vertical and items stack under their station.

### 9.2 The Margin (lab records, reviews, workspace)

- A document column of at most 68 characters, with a **margin column (320px)** on its right.
- Margin notes are anchored to a line or section of the work, connected by a hairline to the highlighted passage (marker at 35% opacity).
- Each note has an author label in Switzer 500 and a kind:
  - **Teacher:** ink, the authority.
  - **AI feedback:** muted, always titled "AI feedback" and ending with the line "Informational. Your teacher’s review is final."
  - **Plagiarism:** warn colour, teacher-only.
  - **Version change:** shows what changed since the last submission.
- The teacher writes a note by selecting text and pressing C. Verifying adds a final note at the top: marks plus a summary.
- **Versions:** a timeline above the document (v1, v2, v3 as stations, naturally) with the changes between versions highlighted inline.
- Under 1100px the margin folds into numbered markers in the text, which open notes inline.

### 9.3 The Review queue (teacher)

- An inbox-style split: a queue list on the left (380px), the record with its margin on the right.
- Keyboard first:
  - j/k: next or previous
  - v: verify
  - c: request correction
  - m: marks field
  - Shift+Enter: submit and move to the next record
- Each queue row shows the student, experiment, version number, time submitted, code status and an AI similarity flag if any.
- A progress line at the top fills as the queue empties: "18 of 42 reviewed".

### 9.4 The Workspace (code)

- Always Slate. Full screen, but with the same top bar so it still feels like AI LAB.
- Layout: files (220px) · editor (flexible) · the **margin** (360px), holding the experiment brief, the AI assistant and test results. A terminal sits below the editor and can be resized.
- Test results are a list of stations: passed (ok ring), failed (danger ring), and hidden tests shown as "Hidden test 2: passed" without their content.
- Code syntax colours come from the course-line hues, tuned for Slate, so code feels part of the same system.
- The primary action changes with progress: **Run** → **Submit code** → **Write record**. It's never all three at once.

### 9.5 Exam mode

- Slate, no side rail, the top bar reduced to the exam title, the timer (JetBrains Mono, tabular) and "Submit exam".
- A question navigator of numbered stations: current is marked, answered is filled, flagged has a warn ring.
- Violation notices are calm but unmissable: a full-width warn band with the count, "Tab switch recorded (1 of 3)". There's no shaking and no red flashing.
- In the last 5 minutes the timer turns warn colour. It doesn't blink.

## 10. Layout by screen

| Screen | Structure |
|---|---|
| **Sign in** | Split: on the left the institution's name in Erode at display size, with a single abstract **line drawing of the college's own courses** (the real course lines, animated once); on the right the sign-in form. No stock photo, no gradient. |
| **Today (student)** | Title "Today, Tue 9 Dec". Then the departures board (next deadlines across courses), course line segments, recent feedback (margin-note style) and attendance as one plain figure per course. |
| **Today (teacher)** | Review queue size and the next class first. Then today's schedule as a time line, at-risk students as a table (not cards), and recent activity. |
| **Course** | Header: course code in display size, name, teacher, line colour. Tabs: Line (default) · People · Attendance · Grades. |
| **Experiment** | The brief (objective, theory, algorithm, expected output) in the document column. The margin holds status (code → record → verification), due date and marks, plus "Open workspace". |
| **Admin** | Tables first: People, Courses, Institution structure as an indented tree, System health as plain status rows. |

**Responsive:** desktop-first for the workspace, review queue and exam mode (they show "Best on a larger screen" on phones but still work). Every other screen is fully designed at 390px with one column, the rail as a menu, and actions in a bottom bar.

## 11. Voice

- **Plain, specific and calm.** "Record verified. 9/10 from Prof. Anitha." Not "Awesome! 🎉".
- **Name the thing:** "Submit record", "Request correction", "Mark attendance for CS201, 9 Dec".
- **Time is concrete:** "Due Fri 12 Dec, 11:59 pm (in 3 days)". Never just "soon".
- **AI is labelled and modest:** a note titled "AI feedback" that ends "Informational. Your teacher’s review is final."
- **No middle-dot strings in the UI** ("PY-301 · Fri · 10 marks"): use separate, labelled fields.

## 12. Accessibility

- WCAG 2.2 AA minimum. Text contrast is checked (section 3). Focus is always visible. Every action is reachable by keyboard.
- Colour is never the only signal: every status has an icon and a word, and course lines also show their code.
- Hit targets are at least 44px. Every motion respects `prefers-reduced-motion`.
- Screen reader names: margin notes are linked to their anchor text (`aria-describedby`), and the Semester Line is a list of lists with each station's state in text.

## 13. Tokens (Tailwind v4)

These go into `apps/web/src/styles.css` in Phase 1. Shown for Chalk; Slate overrides the same names under `[data-theme="slate"]` with the values in section 3.

```css
@theme {
  --color-paper: oklch(0.975 0.005 160);
  --color-paper-2: oklch(0.955 0.007 160);
  --color-paper-3: oklch(0.925 0.009 160);
  --color-ink: oklch(0.23 0.025 165);
  --color-ink-2: oklch(0.38 0.02 165);
  --color-muted: oklch(0.50 0.015 165);
  --color-rule: oklch(0.88 0.01 165);
  --color-marker: oklch(0.90 0.16 98);
  --color-ok: oklch(0.52 0.12 152);
  --color-warn: oklch(0.55 0.12 65);
  --color-danger: oklch(0.53 0.19 28);
  --color-line-vermilion: oklch(0.58 0.14 32);
  --color-line-cobalt: oklch(0.58 0.14 260);
  --color-line-moss: oklch(0.58 0.14 140);
  --color-line-ochre: oklch(0.58 0.14 80);
  --color-line-teal: oklch(0.58 0.14 190);
  --color-line-berry: oklch(0.58 0.14 355);
  --color-line-sea: oklch(0.58 0.14 225);
  --color-line-rust: oklch(0.58 0.14 55);

  --font-display: "Erode", ui-serif, Georgia, serif;
  --font-sans: "Switzer", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;

  --radius-control: 6px;
  --radius-panel: 10px;
  --shadow-pop: 0 8px 24px oklch(0.23 0.025 165 / 0.12);

  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);
  --ease-in-out: cubic-bezier(0.6, 0, 0.3, 1);
}
```

Fonts are self-hosted from `apps/web/public/fonts` (woff2, variable, `font-display: swap`) so the app works offline on the college network and doesn't depend on a third-party CDN.

## 14. References and what we took from them

We took principles, not looks. Nothing below is copied.

| Reference | What we took |
|---|---|
| Transit maps (Vignelli's 1972 New York subway diagram, Swiss railway signage) | Lines as identity, stations as progress, platform-number confidence for course codes |
| Edward Tufte's sidenotes and reviewed manuscripts | The Margin: commentary beside the work, anchored to it |
| Linear, Raycast | Keyboard-first density, a command palette as the main way to navigate, quiet chrome |
| Things 3 | Calm "what's next" lists and generous rhythm inside dense screens |
| Teenage Engineering product pages | Labelled precision and confident use of one bright colour |
| Awwwards Culture and Education winners (2025–2026) | A search found school websites but no award-winning learning platform, so there's room to set the bar here |

Research notes: [Awwwards Culture & Education](https://www.awwwards.com/inspiration_search/culture-education/), [Muzli: 50 best dashboard designs for 2026](https://www.muz.li/blog/best-dashboard-design-examples-inspirations-for-2026), [Awwwards dashboard inspiration: Pomelo](https://www.awwwards.com/inspiration/dashboard-pomelo), and community write-ups of the [Linear](https://cdn.jsdelivr.net/npm/oh-my-opencode@4.18.2/dist/skills/frontend/references/design/linear.app.md) and [Raycast](https://design.hagicode.com/designs/raycast/DESIGN.md) design languages.

## 15. Open questions for the team

1. **Display face:** Erode (sharp, academic) is proposed. The alternative is Gloock (softer, bookish). Compare them in the specimen.
2. **Institution branding:** should the college's own logo and colour appear (sign-in and top bar), and where?
3. **Default theme:** Chalk (light) for everything except the workspace and exams, or let each user choose (both are designed)?
4. **Course colours:** assigned automatically in order (proposed), or chosen by the teacher from the eight?
