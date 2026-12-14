# Design system

Everything visual in the website comes from **two files**. Change a value there and every component and page follows.

| File                     | Holds                                                                                                                                                                                                                                                                  | Used as                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`theme.css`](theme.css) | Tokens: colours (surfaces, ink, accent and its options, data pastels, status), type scale, radius, shadows, motion timings and easing, keyframes and the shared animation classes (`stagger`, `animate-enter`, tilt, intro reveal, logo drawing), reduced-motion rules | Tailwind utilities generated from `@theme`: `bg-surface`, `text-ink-muted`, `text-base`, `rounded-card`, `shadow-pop`, `duration-[var(--dur-micro)]` … |
| [`system.ts`](system.ts) | Recipes: `text` (type roles), `tint` (pastel circles), `button`, `badge` and `statusTone`, `surface` (card, pop, well, panel, row, divider), `field`, `menuItem`, `segmented`, `iconTile`, `layout`, `motion` (timings JS needs)                                       | Imported by the components in `components/ui`                                                                                                          |

The rules and reasoning are in [DESIGN.md](../../../../DESIGN.md). The site structure is in [structure-map.md](../../../../docs/design/reference/structure-map.md).

## Layers

```
design/theme.css + design/system.ts     ← the only place values are defined
        ↓
components/ui/*                         ← Button, Card, Badge, StatusBadge, Input, StatCard,
                                          IconTile, EmptyState, DetailList, SettingRow,
                                          Segmented, Switch, Popover, Tooltip, Avatar …
components/shell/*                      ← rail, header, palette, intro, page header, SITE_MAP
        ↓
routes/*                                ← pages compose the above; no styling of their own
                                          beyond layout (grid, columns, order)
```

## Rules

1. **Pages never define colours, font sizes, radii, shadows or durations.** They use components, or recipes from `system.ts` for plain text (`text.caption`, `text.title` …).
2. **Need a new value?** Add a token in `theme.css` (and map it in `@theme`), then use it. Need a new look for a component? Add a variant to its recipe in `system.ts`.
3. **Statuses** are coloured only through `statusTone` (`<StatusBadge status="Verified" />`), so "Verified" looks the same everywhere.
4. **Category colours** (courses, avatars) come from `tint` / `tintFor()`.
5. **Motion:** entrances use `.stagger` on the grid or `.animate-enter`; durations, easings and springs use the motion tokens in theme.css, and scripted motion goes through `design/motion.ts` (see DESIGN.md §7); everything respects reduced motion automatically.
6. **New sections** are added to `SITE_MAP` in `components/shell/nav.ts`; the rail, bottom bar and ⌘K palette pick them up for the right roles.

## Guard

```bash
pnpm --filter @ailab/web lint:design
```

This fails on raw hex/rgb colours, `text-[Npx]` sizes, Tailwind palette colours, arbitrary radius or shadow, and raw durations anywhere outside `src/design/`. In the rare justified case, add `design-allow` in a comment on that line.
