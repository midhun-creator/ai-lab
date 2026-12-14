# Liquid Glass: integration plan

Status: **implemented 12 Dec 2026** with these decisions: white page and frame, grey smoke menus, white text + red icon for destructive items, Subtle by default, lens automatic (no setting).

Deviations from the plan: toasts render our own dark-glass element inside Sonner (`components/ui/toast.tsx`), since Sonner's styles and ::before/::after clash with the glass rim; the tutor caption uses dark glass (`surface.float`) to keep its dark look; tables stay solid through `table.frame` rather than per-page solid cards; `vite.config.ts` moved to `tsconfig.node.json` so `liquid-glass.ts` type-checks unchanged.

Source files (yours, used byte-for-byte, never edited):

- `~/Downloads/glass.css`: materials, tokens, fallbacks.
- `~/Downloads/liquid-glass.ts`: edge lens and pointer light.

(You called them `Glass.ts` and `Liquid Glass.ts`. The real names are above.)

---

## 1. What the files need from us

Checked against the app as it is today.

| Need                                    | Today                                                       | Action                                                                  |
| --------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| Tokens `--surface`, `--surface-hover`, `--primary`, `--ink`, `--line-soft`, `--card-shadow`, motion | Exist at runtime                                           | None                                                                    |
| `--shadow-pop`                          | **Missing at runtime.** `@theme inline` compiles it away.   | Expose it in `:root`. Without it, Off mode loses every popover shadow. |
| `--radius-card`                         | Missing at runtime (the file has a fallback)                | Expose it too, one source of truth                                      |
| Cascade layer                           | Tailwind utilities live in `@layer utilities`               | Import glass.css into `@layer components`, so utilities still win       |
| `data-glass` on `<html>`                | Not set                                                     | Set from a new preference (section 6)                                   |
| TypeScript                              | `liquid-glass.ts` passes our strict settings unchanged      | None                                                                    |
| Prettier                                | Would reformat both files                                   | Add both to `.prettierignore`                                           |
| Design check                            | Raw colours allowed only in `src/design/`                   | Put both files in `src/design/`                                         |

## 2. File placement

```
apps/web/src/design/
  glass.css            ← your file, byte-identical
  liquid-glass.ts      ← your file, byte-identical
  use-liquid-glass.ts  ← new, tiny React hook (our code)
  theme.css            ← one @import line + two runtime tokens
  system.ts            ← glass recipes
```

- In `theme.css`: `@import './glass.css' layer(components);`
- New hook, `useLiquidGlass(ref, { lens, pointer })`, wraps `liquidGlass()` in a `useEffect` and cleans up on unmount.
- A guard in `check-design.mjs` fails if either file's hash changes, so it can't be edited by accident.

## 3. Where glass goes

Rule: **floating layers** get see-through glass. **Content blocks** get the opaque glass material. **Controls and code stay solid.**

### 3a. Floating layers (backdrop blur, lens where noted)

| Surface                          | Material             | Lens | Pointer light | Where                                     |
| -------------------------------- | -------------------- | ---- | ------------- | ----------------------------------------- |
| Dropdown and context menus       | `.glass-menu`        | Yes  | Yes           | `ui/dropdown-menu.tsx` (user menu, row menus, status menus) |
| Popovers                         | `.glass`             | Yes  | Yes           | `ui/popover.tsx`                          |
| Dialogs                          | `.glass` + `.glass-scrim` | Yes | No         | `ui/dialog.tsx`                           |
| Search results (⌘K)              | `.glass`             | Yes  | Yes           | `shell/command-palette.tsx`               |
| Tooltips                         | `.glass-dark` capsule | No (too small, too frequent) | No | `ui/tooltip.tsx`                 |
| Toasts                           | `.glass-dark` capsule | Yes | No            | Sonner `Toaster` in `main.tsx`            |
| Tutor caption bubble             | `.glass`             | Yes  | Yes           | `tutor/tutor-panel.tsx`                   |
| Phone bottom bar                 | `.glass` capsule     | Yes  | No (touch)    | `shell/icon-rail.tsx`. Biggest single win. |
| Phone nav drawer + overlay       | `.glass` + `.glass-scrim` | Yes | No         | `shell/icon-rail.tsx`                     |

### 3b. Content blocks (`.glass-block`: no backdrop, no lens)

| Surface                              | Material                      | Where                                   |
| ------------------------------------ | ----------------------------- | --------------------------------------- |
| Every card                           | `.glass-block`                | `surface.card` recipe → 47 files at once |
| Clickable cards (course, module, stat links) | `+ .glass-interactive` | `learning/course-card.tsx`, `ui/stat-card.tsx`, module cards |
| Course cover bands                   | `.glass-media` inside block   | course and module cards                 |
| Stand-alone panels (sign-in, errors) | `.glass-block` at panel radius | `surface.panel`                        |
| Desktop icon rail + expanded panel   | `.glass-block` capsule        | `shell/icon-rail.tsx`. Active black pill stays solid. |
| Tutor sidebar                        | `.glass-block`                | `tutor/tutor-panel.tsx`                 |
| Workspace brief, tutor, collapsed rails | `.glass-block`             | `_focus/workspace/$experimentId.tsx`    |
| Dark feature cards                   | `.glass-block-dark`           | Cards that are `bg-primary` today       |
| Icon tiles, progress tracks, wells   | `.glass-inlay`                | `ui/icon-tile.tsx`, `ui/progress-bar.tsx`, `surface.well` |

### 3c. Stays solid (no glass)

- **Inputs, buttons, badges, status pills.** Contrast first. The black primary button stays black.
- **Code editor and terminal.** Long text needs a steady ground. The editor card gets `.solid`.
- **Tables, gradebook cells, review diffs, charts.** Dense data.
- **Segmented controls.** They sit on still content, so glass shows nothing. We can try it later.
- **Intro stage, skeletons, avatars, the tutor orb.** They already have their own look.
- **`.glass-clear`.** Only for photos, video or maps. We have none yet, so it stays unused.

## 4. How much

- About 9 floating surface types and every content block.
- At most 2–3 backdrop-blurred layers on screen at once (e.g. a menu over a dialog).
- Recipes change about 6 lines in `system.ts`. That reaches most of the site.
- Direct component edits: about 12 files (section 3 lists them).
- Pages (`routes/*`) don't change, except the workspace `.solid` editor and removing `data-spotlight` (section 7).

## 5. Consistency

1. **Only recipes and `components/ui|shell|tutor` use glass classes.** Pages never write `glass` directly.
2. `check-design.mjs` gets two new rules:
   - `glass` classes outside those folders fail;
   - a changed hash on your two files fails.
3. **New recipes in `system.ts`:**
   - `surface.card` → glass block;
   - `surface.cardLink` → block that lifts on hover;
   - `surface.pop` → glass;
   - `surface.menu` → menu glass;
   - `surface.float` → dark capsule;
   - `surface.panel` and `surface.inlay`;
   - `menuItem` gets a menu-glass variant (white text, `--glass-menu-hover`).
4. **DESIGN.md:**
   - replace the "no glassmorphism" rule with a materials table (role → material);
   - add the solid list from 3c.
5. **One pointer-light system.** Blocks use our existing delegated handler in `pointer-effects.ts`, which also sets `--mx` / `--my`. Floating layers use `liquidGlass()` through the hook.

## 6. Settings (on/off switch)

- New preference: **Appearance → Glass: Off / Subtle / Pronounced**. Default: Subtle.
- It sets `data-glass` on `<html>`, using the same pattern as the accent, motion and tilt settings.
- **Off** is exactly today's look; your file already handles it.
- The system "Reduce transparency" setting forces solid automatically (your file).
- Optional: an **Edge refraction** switch that sets `data-refract="off"`.

## 7. Not breaking existing behaviour

| Risk                                                         | Fix                                                                              |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Unlayered glass rules would beat Tailwind (positions, focus rings) | Import into `@layer components`                                            |
| `--shadow-pop` missing → shadowless popovers in Off mode     | Expose runtime token (section 1)                                                 |
| `data-spotlight` uses `::before` too → clashes on 8 cards    | Remove `data-spotlight` from glass blocks; their own light replaces it           |
| Tilted cards: tilt and hover-lift both use `transform`       | Tilt wins (it's unlayered). Tilted cards keep their tilt and skip the lift.      |
| Focus ring on clickable cards replaces the glass shadow      | Use `outline` for those focus rings                                              |
| `isolation: isolate` on cards                                | Menus use Radix portals, so they're unaffected. Audit inline overlays in cards.  |
| Red "Delete" text on grey menu glass fails contrast          | White text with a red icon (decision 3)                                          |
| Radix open/close animations                                  | Keyframes override transitions. Nothing to change.                               |

## 8. Performance

- **Blocks:** no backdrop filter. They add 2 pseudo-elements and a few shadows each, which costs paint only, not compositing.
- **Backdrop blur:** only on short-lived floating layers, plus the phone bar.
- **Lens:**
  - Chromium only;
  - one canvas per unique size, cached and shared;
  - only the edge band is painted;
  - resizes are debounced (140 ms);
  - not on tooltips.
- **Pointer light:** one delegated listener for all blocks, throttled to the animation frame. No per-card listeners.
- **Bundle:** about 3 KB gzipped.
- **Measure before and after:**
  - Chrome performance trace on Today, a course, Gradebook, the workspace, and a phone viewport;
  - target: smooth scrolling and no new long tasks.

## 9. Order of work (after approval)

1. **Foundation:**
   - copy the files and check their hashes;
   - add the import, runtime tokens, `.prettierignore` entries, the hook and the preference (default Off for now);
   - no visual change yet.
2. **Floating layers:** menus, popovers, dialogs, palette, tooltips, toasts, tutor caption, phone bar and drawer.
3. **Blocks:** card recipes, rail, tutor sidebar, workspace, inlays, dark cards; remove spotlight.
4. **Settings UI, DESIGN.md and guards.** Default switches to Subtle.
5. **Verify:**
   - typecheck, design check, build, API tests;
   - browser pass on every surface in section 3, at all three levels, plus Reduce transparency and phone width;
   - performance traces.

## 10. Decisions for you

1. **Page colour.** Your file targets a pure white page. Ours is `--page #e6e8e3` with a `--shell #f6f6f2` frame. Block bottoms (`#f3f4f0`) sit close to the shell tone.
   - Recommended: keep our colours; the hairline and elevation still separate blocks.
   - Alternative: a white shell.
2. **Menus.** Grey smoke `.glass-menu` with white text for all dropdowns (recommended, as your file intends), or regular light `.glass`.
3. **Destructive menu items.** White text with a red icon (recommended), or a lighter red.
4. **Default level.** Subtle (recommended), Off until you opt in, or Pronounced.
5. **Edge refraction switch** in Settings. Yes or no.
