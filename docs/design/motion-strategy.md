# Motion strategy: research and recommendations

Research and planning only. No package has been installed and no application code has changed for this report.
Researched 2026-12-10. Versions, licences and activity come from npm and the GitHub API on that date; browser support comes from the sources in §12.

---

## 0. Summary

- **Keep our own motion stack as the foundation.** It is already the right shape: tokens in `theme.css`, CSS keyframes, a WAAPI helper with cleanup (`design/motion.ts`), springs as `linear()` curves, and reduced-motion support. It costs nothing in the bundle.
- **React 19.3, which we already run, ships `<ViewTransition>` and `addTransitionType` as stable.** TanStack Router commits navigations inside `React.startTransition`, so they fire on navigation with no router change. This is the single biggest opportunity: shared-element transitions (course card → course page, orb → tutor panel) with **zero new dependencies**.
- **Add at most one JavaScript animation engine, and only for what CSS, WAAPI and view transitions cannot do.** That means drag gestures with physics, and layout animations that must be interruptible mid-flight. If we add one, it should be **Motion** (`motion/react`, MIT), lazy-loaded through `LazyMotion` and `m`, behind our tokens.
- **Do not add GSAP, React Spring or Anime.js.** Each duplicates something we already have, and GSAP's licence has conditions that need checking for a product where institutions or students pay for access (§2).
- **One small single-purpose dependency is worth it: NumberFlow (MIT)** for numbers that morph digit by digit (marks, attendance, counts). `DESIGN.md` §7 already promises "numbers count up", and nothing implements it today.
- **Copy, don't install, component collections.** Magic UI (MIT), and React Bits and Animate UI (MIT + Commons Clause: fine to use inside our app, not to resell), are references to adapt into our design system. Most of their catalogue is decorative and out of scope.

---

## 1. What we have today (codebase audit)

| Area                       | Finding                                                                                                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React                      | `react@19.3.1`, which exports `ViewTransition`, `addTransitionType` and `Activity` (checked in `node_modules`).                                                                                                                                                                                                 |
| Router                     | TanStack Router 1.171, file routes, `autoCodeSplitting`. `Transitioner.js` wraps every navigation commit in `React.startTransition`, which React view transitions need. Router-level `defaultViewTransition` is off (we removed it: whole-page snapshots ghosted text and drew from the wrong scroll position). |
| Animation dependencies     | None beyond `tw-animate-css` (Tailwind enter and exit utilities, used by Radix dialog and dropdown states). No Motion, GSAP or Spring.                                                                                                                                                                          |
| Tokens                     | `theme.css`: 17 `--dur-*` tokens, `--ease-out`, `--ease-in` and `--ease-in-out`, three springs (`--spring-snappy`, `--spring-bouncy`, `--spring-gentle`) as CSS `linear()` curves with matching durations, `--stagger` and `--enter-distance`. 38 keyframes.                                                    |
| Imperative motion          | `design/motion.ts`: `animate()`, `settled()`, `MotionScope` and `useMotionScope()`, which own animations, timers and frames and cancel them all on unmount. Used by login, OTP, upload button and `SlidingIndicator`.                                                                                           |
| Reusable motion components | `SlidingIndicator` (spring-following highlight for the nav, segmented controls and course tabs), `.stagger`/`.animate-enter` build-ins, `.popover-panel`, `.search-pill`, the intro (`shell/intro.tsx`), the CSS tutor orb (`tutor/orb.tsx`), password-dot and OTP choreography (`auth/password-motion.ts`).    |
| Reduced motion             | `prefers-reduced-motion` **or** Settings → Reduce motion (`:root[data-motion]`). Durations clamp to 120 ms, loops stop, and scripted motion jumps to its end.                                                                                                                                                   |
| Constraints found          | Sticky rail (`.rail-sticky`), fixed phone bar, Radix portals (popover, dialog, tooltip), a 133 KB (gzip) entry chunk, and nothing preloaded ahead of a click (user's decision).                                                                                                                                 |

**Gaps** where motion would help comprehension rather than decorate:

- Nothing connects a card to the page it opens.
- Numbers swap instantly.
- Lists re-filter with a jump (Lab and Courses filters).
- Submit buttons have no loading-to-success morph.
- The tutor panel appears without a link to the orb that opened it.
- Accordions and expanding rows snap open.

---

## 2. Animation engines

| Engine                                                                                        | Version · licence · activity                                 | Fit for us                                                                                                                                                                                                                                                                                                                                                                                                    | Verdict                                                      |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Native CSS** (transitions, keyframes, `@starting-style`, scroll-driven, `interpolate-size`) | Platform                                                     | Our foundation. Compositor-only when it touches transform and opacity. Scroll-driven animations are now in Chrome, Safari 26 and Firefox 159. `interpolate-size` (animating to `height: auto`) is Chrome-only, so use it as progressive enhancement.                                                                                                                                                          | **Keep, extend**                                             |
| **Web Animations API**                                                                        | Platform                                                     | Already wrapped by `design/motion.ts`. Interruptible (cancel, reverse), promise-based, no dependency.                                                                                                                                                                                                                                                                                                         | **Keep, extend**                                             |
| **React `<ViewTransition>`**                                                                  | React 19.3, stable since 2026-09-09                          | Enter, exit, update and shared-element transitions declared in JSX. Same-document view transitions are Baseline (Firefox 144+). Not interruptible: a new navigation skips the running one. Snapshots render in a top-layer overlay, so name only small elements, never the whole page (our earlier lesson).                                                                                                   | **Adopt (phase 1)**                                          |
| **Motion** (`motion`, formerly Framer Motion)                                                 | 15.0.2 · MIT · pushed 2026-12-08 · peer `react ^18 \|\| ^19` | Best React engine for gestures (drag with momentum), interruptible layout and `layout` animations, `AnimatePresence`, and spring physics on any value. Uses WAAPI under the hood where it can. Full `motion` component ≈ 34 KB; `m` + `LazyMotion` ≈ 5 KB initial, with `domAnimation` (~30 KB) or `domMax` (~50 KB, layout) loaded on demand (figures from Motion's docs and mirrors; measure in our build). | **Optional, phase 3, one engine only**                       |
| **GSAP**                                                                                      | 3.15.1 · "Standard No Charge" licence (Webflow)              | Best-in-class timelines, SplitText, MorphSVG, ScrollTrigger, now free. But the licence requires a paid Business licence if **end users are charged a usage or access fee**. An LMS sold to colleges, or with paid student access, needs a legal check first. It also duplicates WAAPI and Motion.                                                                                                             | **Not recommended**                                          |
| **React Spring**                                                                              | 10.1.2 · MIT · active (79 open issues)                       | Physics springs; overlaps fully with Motion and with our `linear()` springs.                                                                                                                                                                                                                                                                                                                                  | **Unsuitable (duplicate)**                                   |
| **Anime.js**                                                                                  | 5.0.1 · MIT · active                                         | A good imperative engine with a timeline and SVG tools, but it duplicates our WAAPI helper and isn't React-first.                                                                                                                                                                                                                                                                                             | **Unsuitable (duplicate)**                                   |
| **AutoAnimate**                                                                               | 0.11.0 · MIT · active                                        | One-line list add, remove and move animations. Useful, but React `<ViewTransition>` list support (or Motion `layout`, if adopted) covers the same need.                                                                                                                                                                                                                                                       | **Fallback only**                                            |
| **Lenis** (smooth scroll)                                                                     | 1.3.30 · MIT                                                 | Replaces native scrolling. It fights our sticky rail, harms accessibility and trackpad feel, and native scrolling already measures a steady 60 fps.                                                                                                                                                                                                                                                           | **Unsuitable**                                               |
| **@use-gesture**                                                                              | 10.3.1 · MIT · last push 2024-07                             | Gesture handling; stale, and Motion covers drag.                                                                                                                                                                                                                                                                                                                                                              | **Unsuitable**                                               |
| **Rive** (`@rive-app/react-canvas`)                                                           | 4.43 · MIT · active                                          | State-machine vector animation (an interactive avatar would fit). Needs designer-made `.riv` assets and a canvas or WASM runtime. Our CSS orb already does moods cheaply.                                                                                                                                                                                                                                     | **Later, only if we commission an animated tutor character** |
| **three.js / R3F / OGL**                                                                      | MIT / Unlicense                                              | WebGL. Heavy, hurts battery, and adds nothing a learning tool needs.                                                                                                                                                                                                                                                                                                                                          | **Unsuitable**                                               |

---

## 3. Animated component libraries (copy, don't install)

All of these are shadcn-style "copy the source" collections. None should be added as a runtime dependency. We would adapt a component's idea and code into our tokens, `cn()` and reduced-motion handling.

| Library                                                                                                   | Licence · activity                                                                                                                                     | Engine they assume                                                        | What's worth taking                                                                                                                                                                 | What to avoid                                                                       |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [Magic UI](https://magicui.design) · [repo](https://github.com/magicuidesign/magicui)                     | MIT · pushed 2026-12-07 · 16 open issues                                                                                                               | `motion/react` (checked: number-ticker, border-beam, animated-beam, dock) | `magic-card` (cursor spotlight), `number-ticker` (idea; NumberFlow is better), `animated-list`, `animated-circular-progress-bar`, `text-reveal`, `ripple-button`, `scroll-progress` | Meteors, marquee, globe, particles, aurora, rainbow and shimmer buttons: decorative |
| [React Bits](https://reactbits.dev) · [repo](https://github.com/DavidHDev/react-bits)                     | **MIT + Commons Clause** (use in the app is OK; reselling components is not) · pushed 2026-12-06 · 3 open issues                                       | Mixed: motion, gsap, ogl, three                                           | Text animations (split, blur and shuffle reveals) as references; Magnet, Click Spark, Counter                                                                                       | Backgrounds (WebGL), cursor trails, 3D: heavy and off-brand                         |
| [Animate UI](https://animate-ui.com) · [repo](https://github.com/imskyleen/animate-ui)                    | **MIT + Commons Clause** · pushed 2026-12-06 · 2 open issues                                                                                           | `motion/react`, built on Radix (as we are)                                | Animated Radix primitives (tabs, accordion, popover, tooltip, switch): the closest match to our stack, as reference implementations                                                 | Effects outside our palette                                                         |
| [Motion Primitives](https://motion-primitives.com) · [repo](https://github.com/ibelick/motion-primitives) | MIT · pushed 2026-09-28 · 35 open issues · its package still pins `react ^18`, `motion ^11`                                                            | motion                                                                    | `morphing-dialog` (card → dialog), `magnetic`, `text-effect`, `animated-number`, `in-view`                                                                                          | Treat it as a reference; it is slower moving                                        |
| [Animata](https://animata.design) · [repo](https://github.com/codse/animata)                              | MIT · pushed 2026-12-09                                                                                                                                | Tailwind, some motion                                                     | Small hover and card ideas                                                                                                                                                          | Most items are decorative                                                           |
| [Aceternity UI](https://ui.aceternity.com)                                                                | No public repository; free and Pro items under the [Aceternity licence](https://ui.aceternity.com/licence) (build end products: yes; redistribute: no) | motion, often with `backdrop-blur`                                        | Few: most effects rely on glow, glass or gradients                                                                                                                                  | Glassmorphism and gradients conflict with our rules                                 |
| [lucide-animated](https://lucide-animated.com) · [repo](https://github.com/pqoqubbw/icons)                | MIT · pushed 2026-11-15                                                                                                                                | `motion/react`                                                            | Animated versions of **our exact icon set** (Lucide): the bell rings, the check draws, the arrow nudges                                                                             | Needs Motion. Use only for a handful of icons                                       |

---

## 4. Other repositories and references worth using

| Resource                                                                                                                                                                        | Licence · activity                                                         | Use for us                                                                                       | Import or copy                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [NumberFlow](https://number-flow.barvian.me) · [repo](https://github.com/barvian/number-flow)                                                                                   | MIT · pushed 2026-09-20 · peer `react ^18 \|\| ^19` · no Motion dependency | Digit-by-digit morphing numbers: marks (9/10), attendance %, due counts, report figures          | **Install** `@number-flow/react` (single purpose; respects reduced motion) |
| [Sonner](https://sonner.emilkowal.ski)                                                                                                                                          | MIT (already a dependency)                                                 | Toast stacking and swipe; tune its timing to our tokens                                          | Already installed                                                          |
| [Vaul](https://vaul.emilkowal.ski)                                                                                                                                              | MIT · last push 2025-10 · 163 open issues                                  | Drag-to-dismiss drawers                                                                          | Not recommended: activity has slowed; Motion drag covers it                |
| [cmdk](https://github.com/dip/cmdk)                                                                                                                                             | MIT                                                                        | Reference for command-palette interaction details                                                | Reference only (our palette exists)                                        |
| [Devouring Details](https://devouringdetails.com) · [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design)                                        | Course and essay                                                           | The craft bar: interruptibility, motion that follows the finger, stress-testing under fast input | Reference                                                                  |
| [Chrome view transitions guide](https://developer.chrome.com/docs/web-platform/view-transitions) · [React `<ViewTransition>`](https://react.dev/reference/react/ViewTransition) | Docs                                                                       | Shared elements, `view-transition-class`, `match-element`, transition types                      | Reference                                                                  |
| [Motion examples](https://examples.motion.dev)                                                                                                                                  | Demos                                                                      | Layout, drag and gesture patterns                                                                | Reference                                                                  |
| [GSAP demos](https://gsap.com)                                                                                                                                                  | Demos                                                                      | Inspiration for choreography; reproduce with WAAPI                                               | Reference only (licence, §2)                                               |

---

## 5. Twenty animation concepts, evaluated for this app

Legend for **Source**:

- **Native**: CSS, WAAPI or React view transitions, no dependency.
- **Copy**: adapt code from a listed repository.
- **Lib**: needs a dependency.
- **Custom**: written by us.

| #   | Concept: what it does                                                                                                                    | Where                                                                             | Technology                                                                                     | Source                                             | Performance · compatibility                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Card becomes the page.** The course card's colour header morphs into the course page banner; title and code travel to their new places | Courses → course; Today "Pick up where you left off" → experiment                 | React `<ViewTransition name>` on card header, title and code                                   | Native                                             | Compositor snapshots; only 2–3 small named elements. Not interruptible, so keep it ≤ 400 ms. Falls back to our normal page build-in where unsupported |
| 2   | **Orb opens the tutor.** The rail's orb flies into the tutor panel header as the panel slides in, and returns on close                   | Tutor open and close (⌘J, rail, phone bar)                                        | `<ViewTransition>` shared element plus our panel slide                                         | Native                                             | Two elements; works with the orb's CSS moods                                                                                                          |
| 3   | **Direction-aware section changes.** Course sections shift left or right by tab order; the highlight already glides                      | Course tabs, Settings tabs                                                        | `addTransitionType('forward' \| 'back')` + CSS on `::view-transition-*`                        | Native                                             | Cheap. Type support is missing in Firefox's first implementation, which falls back to a fade                                                          |
| 4   | **Numbers that morph.** Digits roll to their new value, so the change itself is visible                                                  | Stat cards, marks, attendance ring, unread badge, Reports                         | NumberFlow                                                                                     | Lib (small)                                        | Uses WAAPI; announces values correctly to screen readers                                                                                              |
| 5   | **Rings and bars draw to their value** with a spring, and re-draw between values (not from zero)                                         | `ProgressRing`, `ProgressBar`, Reports charts                                     | CSS `stroke-dashoffset` / `scaleX` + `--spring-gentle`                                         | Custom                                             | Transform or SVG stroke only; mostly done, needs value-to-value tweening                                                                              |
| 6   | **Submit morph.** The button shrinks to a spinner, then becomes a check (or shakes back with the error)                                  | Submit for code review, save note, login (already partly)                         | WAAPI via `MotionScope`                                                                        | Custom                                             | Width via `transform: scaleX` on a pseudo-element to avoid layout                                                                                     |
| 7   | **"Verified" seal moment.** A stamp settles with a small particle ring, once per verification                                            | Lab stages: code review → Verified                                                | WAAPI + existing particle helpers (`password-motion.ts`)                                       | Custom                                             | Short (< 900 ms), skipped under reduced motion                                                                                                        |
| 8   | **Filter re-flow.** Items glide to their new positions when a filter changes; leavers fade and new items fade in                         | Lab filters (Open / Need fixing / Verified / All), Courses filters, Notifications | `<ViewTransition>` per item (`match-element`) — or Motion `layout` if it must be interruptible | Native (Motion as fallback)                        | ≤ ~20 items fine; longer lists: animate only items in view                                                                                            |
| 9   | **Cursor spotlight on cards.** A soft light follows the pointer across the card surface (no glass, no glow border)                       | Course cards, stat cards (desktop only)                                           | CSS radial gradient positioned by `--x/--y`, set on `pointermove` in rAF                       | Copy (Magic UI `magic-card`, adapted)              | One custom property per frame; off on touch and with reduced motion                                                                                   |
| 10  | **Magnetic primary action.** The button leans slightly toward the pointer and springs back                                               | Hero "Continue", "Submit for review" (one per screen at most)                     | Pointer + transform + `--spring-snappy`                                                        | Copy (Motion Primitives `magnetic` idea) or Custom | Transform only; fine pointer only                                                                                                                     |
| 11  | **Hero tilt with a spring.** Our existing tilt (Settings → Tilt) eases to the pointer with physics instead of following linearly         | Today hero card                                                                   | Custom rAF spring, or Motion `useSpring`                                                       | Custom                                             | Already exists; improvement only                                                                                                                      |
| 12  | **Title reveal.** Page titles rise word by word from a mask on first arrival (not on tab changes)                                        | Page titles, greeting                                                             | Split into spans + CSS `clip-path` mask + stagger                                              | Custom (React Bits text reveal as reference)       | Text stays one accessible string (`aria-label`); off under reduced motion                                                                             |
| 13  | **Expanding rows and accordions to real height**                                                                                         | Exam papers, notes, lab stage details, FAQ                                        | `interpolate-size: allow-keywords` + `transition: height`                                      | Native (Chrome); instant elsewhere                 | Progressive enhancement, no JS                                                                                                                        |
| 14  | **Scroll-linked header and progress.** The header gains a hairline shadow after you scroll; a progress line tracks long readings         | App header, long notes and question papers                                        | CSS scroll-driven animations (`animation-timeline: scroll()`)                                  | Native                                             | Off the main thread; all three engines now support it                                                                                                 |
| 15  | **Reveal on scroll, once.** Report charts draw when they enter the viewport, not on page load                                            | Reports, Attendance                                                               | `animation-timeline: view()` with a fixed range, or IntersectionObserver + WAAPI               | Native                                             | No scroll listeners                                                                                                                                   |
| 16  | **Animated icons with meaning.** The bell swings on a new notification, the check draws on success, the arrow nudges on hover            | Header bell, success toasts, card arrows                                          | lucide-animated (needs Motion) **or** hand-written CSS keyframes on our Lucide SVGs            | Copy / Custom                                      | Prefer CSS keyframes per icon (no dependency)                                                                                                         |
| 17  | **Palette highlight glides** between results as you arrow up and down; results morph height as they filter                               | ⌘K palette                                                                        | Reuse `SlidingIndicator` + `interpolate-size`                                                  | Custom                                             | Already have both pieces                                                                                                                              |
| 18  | **Drag-to-dismiss sheets** with velocity: flick the tutor or the menu drawer away on phones                                              | Phone tutor panel, nav drawer                                                     | Motion `drag` with `dragConstraints`, velocity close                                           | Lib (Motion, phase 3)                              | The only concept that truly needs a JavaScript physics engine                                                                                         |
| 19  | **Skeleton → content morph.** Each placeholder block becomes its content in place (shape-continuous), instead of a swap                  | `QueryView` pages on slow loads                                                   | `<ViewTransition>` around `QueryView` with an `update` animation                               | Native                                             | Only fires when the skeleton was visible (over 180 ms)                                                                                                |
| 20  | **Orb presence.** The orb's eyes follow the field you're typing in, and its glow pulses with tutor streaming                             | Tutor panel, palette "Ask the tutor"                                              | Existing CSS variables (`--gx/--gy`) driven by focus position                                  | Custom                                             | Already half built (pointer tracking)                                                                                                                 |

**Considered and rejected** (they fail "no decoration", performance or usability):

- custom cursor replacement
- smooth-scroll hijacking (Lenis)
- parallax on content
- WebGL or interactive backgrounds
- marquee, meteor and sparkle effects
- glow borders and border beams
- page-wide view-transition crossfades
- 3D page flips
- confetti for routine actions

---

## 6. Recommended motion by area

| Area                | Interaction               | Recommendation                                                                                                                                     |
| ------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation          | Click a rail icon         | Already: gliding highlight (SlidingIndicator). Add: icon micro-motion on activation (CSS keyframe per icon, #16)                                   |
| Page change         | Any route                 | Already: same-frame swap + build-in. Add: shared elements where a card leads to its page (#1, #19); keep pages themselves unnamed                  |
| Tabs                | Course sections, settings | Direction-aware shift (#3); highlight already glides                                                                                               |
| Sidebar             | Expand / collapse         | Keep. Optional: hold the page column width until the rail finishes, to avoid text re-wrapping mid-animation (noted earlier)                        |
| Tutor               | Open / close              | Orb travels into the panel (#2); presence (#20); phone: drag-to-dismiss (#18, phase 3)                                                             |
| Modals and popovers | Open / close              | Already: grow from trigger. Add: card → dialog morph where a card opens a dialog (Motion Primitives `morphing-dialog` idea via `<ViewTransition>`) |
| Cards               | Hover / press             | Spotlight (#9) on desktop; press depth (`scale(0.98)` on `--spring-snappy`) everywhere                                                             |
| Lists               | Filter / sort / add       | Re-flow (#8)                                                                                                                                       |
| Forms               | Submit / validate         | Submit morph (#6); error shake exists; field-level success ticks                                                                                   |
| Feedback            | Verified, saved, uploaded | Seal (#7); numbers morph (#4); animated check (#16)                                                                                                |
| Data                | Stats, rings, charts      | NumberFlow (#4); value-to-value draws (#5); draw-on-view (#15)                                                                                     |
| Loading             | Slow queries              | Skeleton morph (#19); intro already held and released                                                                                              |

---

## 7. Recommended architecture

```
Layer 0  Tokens          theme.css — durations, easings, springs (linear()), stagger; the only source of timing
Layer 1  CSS             keyframes, transitions, @starting-style, scroll-driven, interpolate-size
Layer 2  WAAPI           design/motion.ts — animate(), MotionScope (cleanup, cancel, reduced motion)
Layer 3  View transitions React <ViewTransition> + addTransitionType — shared elements, lists, tab direction
Layer 4  (optional)       Motion via LazyMotion + m — drag/physics and interruptible layout only, lazy-loaded
Single-purpose           @number-flow/react
```

Rules:

- **One engine.** If Motion arrives, it is the only JavaScript engine. No GSAP, React Spring or Anime.js.
- **Tokens first.** Motion transitions get their durations and easings from a small `design/motion.ts` adapter (for example, `spring('snappy')` → Motion `{ type: 'spring', … }` tuned to match `--spring-snappy`), so CSS and JavaScript motion share one feel.
- **Shared components, not ad-hoc effects.** New primitives live in `components/ui/` next to `SlidingIndicator`. Examples: `<SharedElement name>`, `<MorphNumber>`, `<SubmitMorph>`, `<Spotlight>`.
- **Reduced motion is centralised.** For view transitions, `:root[data-motion='reduced']` turns `::view-transition-group(*)` into a 120 ms fade. For Motion, a root `<MotionConfig reducedMotion>` mirrors our Settings preference, not only the OS one.

---

## 8. Performance and accessibility rules (to apply to every item)

1. Animate only `transform`, `opacity`, `clip-path` (where composited) and SVG stroke. Never width, height or top in a loop. Use `interpolate-size` only for one-off expands.
2. No per-frame React state. Pointer effects write CSS custom properties in `requestAnimationFrame`, like the orb does today.
3. Everything cancellable: `MotionScope` or Motion's own cleanup. No orphan timers or animations after unmount.
4. View transitions: name small elements only, never `main`. Avoid them while a long scroll position would make the old snapshot misplaced (our earlier bug).
5. Interruptibility: anything the user can re-trigger quickly (filters, tabs, drawers) must reverse from its current position. Use CSS transitions or Motion, not one-shot keyframes or view transitions.
6. Pointer-only effects (spotlight, magnetic, tilt) are off for `pointer: coarse` and under reduced motion.
7. Text stays real text: split-text reveals keep an `aria-label`, and NumberFlow keeps the value accessible.
8. Budgets:
   - ≤ 400 ms for anything blocking the next action.
   - ≤ 900 ms for celebrations.
   - No animation delays the first interaction.
9. Measure every phase with the frame probe used this week. It runs in the browser pane: it records rAF deltas and long tasks, and it pauses animations for paused-frame screenshots. Do it on the production build (`vite build` + `vite preview`), not only the dev server.
10. 120 Hz: CSS, WAAPI and view transitions run at display rate automatically. JavaScript springs must be time-based, never per-frame steps.

---

## 9. Integration risks and conflicts

| Risk                                                                                                | Mitigation                                                                                                                                      |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `<ViewTransition>` reuses `document.startViewTransition`; a router-level transition would double up | Keep `defaultViewTransition` off (as now); let React own view transitions                                                                       |
| Snapshots paint above sticky and fixed UI (rail, phone bar, popovers) for the duration              | Short durations; name only content elements; skip while a popover is open                                                                       |
| Radix `Presence` (popover, dialog) vs Motion `AnimatePresence`                                      | Don't mix on one element: keep Radix plus our CSS for Radix parts; use Motion only on our own components (or `forceMount` + Motion when needed) |
| `tw-animate-css` classes and our keyframes on the same element                                      | One owner per element (as `.popover-panel` now does)                                                                                            |
| Firefox: no view-transition types yet; Safari and Firefox: no `interpolate-size`                    | Progressive enhancement; the fallback is the current behaviour                                                                                  |
| Bundle growth                                                                                       | Motion lazily, behind `LazyMotion`, only in phase 3 and only for routes that need it; budget +30 KB gzip maximum, measured                      |
| GSAP licence if a paid tier exists                                                                  | Not adopting GSAP                                                                                                                               |
| Commons Clause code (React Bits, Animate UI)                                                        | Fine inside our app; record the source and licence in a comment where code is adapted; never publish them as a component kit                    |

---

## 10. Priorities

Ranked by comprehension gained ÷ cost:

1. Shared element card → page (#1) and orb → tutor (#2): the biggest "premium" signal, with no dependency.
2. Morphing numbers (#4) and value-to-value rings and bars (#5): makes data changes legible.
3. Submit morph (#6) and Verified seal (#7): rewards the core lab loop.
4. Filter re-flow (#8) and direction-aware tabs (#3).
5. Spotlight (#9), magnetic CTA (#10) and tilt spring (#11): desktop polish, used sparingly.
6. Scroll-linked header and draw-on-view charts (#14, #15), and expanding rows (#13).
7. Drag-to-dismiss on phones (#18): only if phone usage justifies adding Motion.

---

## 11. Phased roadmap

| Phase                                 | Scope                                                                                                                                                                                                          | Dependencies                                       | Exit criteria                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **0 · Foundations** (~1 day)          | `<SharedElement>` wrapper over `<ViewTransition>`; reduced-motion rules for `::view-transition-*`; a token-to-JavaScript adapter in `design/motion.ts`; the frame-probe procedure documented in `DESIGN.md` §7 | None                                               | Typecheck, design check and build pass; no regressions in the current transitions                                                     |
| **1 · Continuity** (~2–3 days)        | #1 card → page, #2 orb → tutor, #3 tab direction, #19 skeleton morph                                                                                                                                           | None                                               | No dropped frames on the production build at 60 Hz; reduced motion verified; works in Chrome, Safari and Firefox (falls back cleanly) |
| **2 · Feedback and data** (~2–3 days) | #4 NumberFlow, #5 value-to-value draws, #6 submit morph, #7 Verified seal, #16 icon motion (CSS)                                                                                                               | `@number-flow/react`                               | Screen-reader check on numbers; every animation cancels cleanly on unmount                                                            |
| **3 · Depth** (~2–4 days, optional)   | #8 re-flow, #9 spotlight, #10 magnetic, #11 tilt spring, #13–#15, #17, #20                                                                                                                                     | None, or Motion (lazy) if #8 must be interruptible | Pointer-only effects off on touch; bundle growth ≤ 30 KB gzip if Motion is added                                                      |
| **4 · Gestures** (optional)           | #18 drag-to-dismiss tutor and drawer on phones                                                                                                                                                                 | Motion (`drag`)                                    | Real-device test; velocity close feels native                                                                                         |

Each phase ships on its own, is measured, and you review it before the next starts.

---

## 12. Sources

**Package and repository data:** npm registry (`npm view`) and the GitHub REST API, queried 2026-12-10, for every package and repository named above.

**Platform and engines:**

- [React 19.3 release (ViewTransition stable)](https://react.dev/blog/2026/09/09/react-19-3)
- [React `<ViewTransition>` reference](https://react.dev/reference/react/ViewTransition)
- [What's new in view transitions (Chrome, 2025)](https://developer.chrome.com/blog/view-transitions-in-2025)
- [Same-document view transitions are Baseline (web.dev)](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available)
- [Firefox 159 enables scroll-driven animations (InfoQ)](https://infoq.com/news/2026/12/firefox-159-scroll-animations)
- [New to the web platform in October 2026 (web.dev)](https://web.dev/blog/web-platform-10-2026?hl=en)
- [WebKit guide to scroll-driven animations](https://webkit.org/?p=17101)
- [Animate to `height: auto` (Chrome)](https://developer.chrome.com/docs/css-ui/animate-to-height-auto)
- [Motion: reduce bundle size](https://motion.dev/docs/react-reduce-bundle-size)
- [Motion: LazyMotion](https://motion.dev/docs/react-lazy-motion)
- [Motion LazyMotion API (mirror, feature-bundle sizes)](https://www.mintlify.com/motiondivision/motion/api/lazy-motion)
- [Framer guide (full component size)](https://www.framer.com/motion/guide-reduce-bundle-size/)

**Licences:**

- [GSAP Standard "No Charge" licence](https://gsap.com/community/standard-license/)
- [Webflow: GSAP becomes free](https://webflow.com/blog/gsap-becomes-free)
- [Aceternity licence](https://ui.aceternity.com/licence)
- React Bits and Animate UI licence texts read from their repositories' `LICENSE` files

**Craft references:**

- [Devouring Details](https://devouringdetails.com)
- [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design)
