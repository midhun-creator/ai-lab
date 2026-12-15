/**
 * AI LAB design system: component recipes (file 2 of 2).
 *
 * Every shared visual decision that lives in TypeScript is here: button, badge,
 * field and surface variants, the type scale, category tints, status colours and
 * motion timings. Components in `components/ui` read these recipes; pages use the
 * components and never restyle them. Change a recipe here and every page follows.
 *
 * File 1 of 2 is ./theme.css (the tokens these classes refer to).
 */
import { cva, type VariantProps } from 'class-variance-authority';

/* ───────────────────────── Type scale (DESIGN.md §3) ───────────────────────── */

export const text = {
  display: 'text-5xl sm:text-7xl font-semibold tracking-[-0.02em]',
  subtitle: 'text-xl text-ink-muted',
  kpi: 'text-4xl sm:text-6xl font-semibold tracking-[-0.02em] tabular',
  /** Centered page title on sign-in and error pages. */
  hero: 'text-4xl font-semibold tracking-[-0.02em]',
  title: 'text-3xl font-semibold tracking-[-0.01em]',
  heading: 'text-2xl font-semibold',
  rowTitle: 'text-lg font-semibold',
  bodyStrong: 'text-base font-semibold',
  body: 'text-base',
  caption: 'text-md text-ink-muted',
  meta: 'text-sm text-ink-muted',
  overline: 'text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted',
  label: 'text-sm font-medium leading-none text-ink-muted',
} as const;

/* ───────────────────────── Category tints ───────────────────────── */

/** Pastel circle + deep icon colour. Used by icon tiles, avatars and course colours. */
export const tint = {
  accent: 'bg-accent-soft text-accent-deep',
  sage: 'bg-data-sage-soft text-data-sage-deep',
  lavender: 'bg-data-lavender-soft text-data-lavender-deep',
  blue: 'bg-data-blue-soft text-data-blue-deep',
  sand: 'bg-data-sand-soft text-data-sand-deep',
  clay: 'bg-data-clay-soft text-data-clay-deep',
} as const;
export type Tint = keyof typeof tint;
/** Text colour of a tint alone, for content over a separate colour layer (CourseBand). */
export const tintText: Record<Tint, string> = {
  accent: 'text-accent-deep',
  sage: 'text-data-sage-deep',
  lavender: 'text-data-lavender-deep',
  blue: 'text-data-blue-deep',
  sand: 'text-data-sand-deep',
  clay: 'text-data-clay-deep',
};
/** Solid colour of a tint: dots, bars and chart marks. */
export const tintSolid: Record<Tint, string> = {
  accent: 'bg-accent',
  sage: 'bg-data-sage',
  lavender: 'bg-data-lavender',
  blue: 'bg-data-blue',
  sand: 'bg-data-sand',
  clay: 'bg-data-clay',
};
/** Deep tone of a tint, for dots on a soft background. */
export const tintDeep: Record<Tint, string> = {
  accent: 'bg-accent-deep',
  sage: 'bg-data-sage-deep',
  lavender: 'bg-data-lavender-deep',
  blue: 'bg-data-blue-deep',
  sand: 'bg-data-sand-deep',
  clay: 'bg-data-clay-deep',
};
/** Soft wash of a tint alone, behind text that keeps its own ink (matched code lines). */
export const tintSoft: Record<Tint, string> = {
  accent: 'bg-accent-soft',
  sage: 'bg-data-sage-soft',
  lavender: 'bg-data-lavender-soft',
  blue: 'bg-data-blue-soft',
  sand: 'bg-data-sand-soft',
  clay: 'bg-data-clay-soft',
};
/** Edge of a tint: the spine beside a highlighted stretch. */
export const tintBorder: Record<Tint, string> = {
  accent: 'border-accent-deep',
  sage: 'border-data-sage-deep',
  lavender: 'border-data-lavender-deep',
  blue: 'border-data-blue-deep',
  sand: 'border-data-sand-deep',
  clay: 'border-data-clay-deep',
};
export const TINTS = Object.keys(tint) as Tint[];

/** A stable tint for any string (a person's name, a course code). */
export function tintFor(
  key: string,
  palette: Tint[] = ['sage', 'lavender', 'blue', 'sand', 'clay'],
) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length]!;
}

/* ───────────────────────── Buttons (DESIGN.md §6) ───────────────────────── */

export const button = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[color,background-color,box-shadow,transform,border-color] duration-[var(--dur-micro)] active:scale-[0.97] disabled:pointer-events-none disabled:border-transparent disabled:bg-disabled disabled:text-ink-muted [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        /** Black: the action you are about to take. */
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        outline: 'border border-line bg-surface text-ink hover:bg-surface-hover',
        soft: 'bg-shell text-ink hover:bg-shell-hover',
        ghost: 'text-ink hover:bg-surface-hover',
        danger: 'border border-line bg-surface text-danger hover:bg-danger-soft',
        /** White circle with a soft shadow (header icon buttons). */
        float: 'glass glass-interactive text-ink',
        link: 'h-auto px-0 text-ink underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-5 text-md',
        sm: 'h-9 px-4 text-sm [&_svg]:size-4',
        lg: 'h-12 px-6 text-base',
        icon: 'size-11',
        'icon-sm': 'size-9 [&_svg]:size-4',
        'icon-lg': 'size-16 [&_svg]:size-[22px]',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export type ButtonVariants = VariantProps<typeof button>;

/* ───────────────────────── Badges and status ───────────────────────── */

export const badge = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium leading-5 [&_svg]:size-3.5',
  {
    variants: {
      tone: {
        accent: 'bg-accent-soft text-accent-deep',
        neutral: 'bg-neutral-soft text-ink-muted',
        success: 'bg-success-soft text-success',
        warning: 'bg-warning-soft text-warning',
        info: 'bg-info-soft text-info',
        danger: 'bg-danger-soft text-danger',
        dark: 'bg-primary text-primary-foreground',
        outline: 'border border-line text-ink',
      },
    },
    defaultVariants: { tone: 'accent' },
  },
);
export type Tone = NonNullable<VariantProps<typeof badge>['tone']>;

/**
 * One colour per workflow status, used by every page that shows that status.
 * Statuses follow docs/state-machines.md and the feature map in
 * docs/design/reference/structure-map.md.
 */
export const statusTone: Record<string, Tone> = {
  // Lab: Code → Code review → Verified
  'Not started': 'neutral',
  'Ready to submit': 'accent',
  Submitted: 'info',
  'In code review': 'warning',
  'Under review': 'warning',
  'Correction required': 'danger',
  Verified: 'success',
  // Code stage
  'In progress': 'info',
  Passed: 'success',
  Failed: 'danger',
  // Assignment
  'Not submitted': 'neutral',
  'To do': 'neutral',
  'Not open': 'neutral',
  Draft: 'info',
  Returned: 'warning',
  Missed: 'danger',
  Graded: 'success',
  'Not released': 'warning',
  Late: 'warning',
  Overdue: 'danger',
  'Due soon': 'warning',
  // Code stage, as shown to students
  'Code passed': 'accent',
  Approved: 'success',
  // Attendance
  Present: 'success',
  Absent: 'danger',
  PRESENT: 'success',
  ABSENT: 'danger',
  LATE: 'warning',
  EXCUSED: 'info',
  // Module
  Locked: 'neutral',
  Scheduled: 'info',
  Completed: 'success',
  Done: 'success',
  // Risk
  Medium: 'warning',
  High: 'danger',
  Critical: 'dark',
  // Code similarity (integrity): bands follow the risk scale
  'Very high': 'dark',
  'Not reviewed': 'neutral',
  Dismissed: 'success',
  Confirmed: 'danger',
  'Needs a talk': 'warning',
  Running: 'info',
  Checked: 'success',
  'Not checked': 'neutral',
  // People and periods (admin console)
  Active: 'success',
  Suspended: 'danger',
  Archived: 'neutral',
  Invited: 'info',
  Planned: 'info',
  Closed: 'neutral',
  Published: 'success',
  Inactive: 'neutral',
  Withdrawn: 'neutral',
};

/* ───────────────────────── Admin console ───────────────────────── */

/**
 * The admin console (DESIGN.md §10). Same tokens as every page, a different working
 * shape: a compact header, an index of sections beside the work, a ledger of figures
 * instead of KPI cards, and dense solid tables. Nothing here is glass.
 */
export const adminConsole = {
  /** Two columns from xl: the index, then the work. */
  frame: 'grid min-w-0 gap-5 xl:grid-cols-[232px_minmax(0,1fr)] xl:items-start',
  /** The section index: one solid column that stays in view. */
  index: 'glass-block solid rounded-card p-3 xl:sticky xl:top-4',
  indexGroup:
    'px-3 pb-1.5 pt-4 first:pt-1 text-xs font-semibold uppercase tracking-[0.06em] text-ink-faint',
  indexItem:
    'relative flex h-10 items-center gap-3 rounded-tile px-3 text-md font-medium text-ink-muted transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover hover:text-ink [&_svg]:size-[18px] [&_svg]:shrink-0',
  indexActive: 'bg-shell text-ink',
  /** The thin bar marking the current section. */
  indexMark: 'absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent',
  indexCount: 'ml-auto text-sm tabular text-ink-faint',
  /** Below xl the index becomes one scrolling row of chips. */
  strip: 'flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]',
  chip: 'inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-md font-medium text-ink-muted [&_svg]:size-4',
  chipActive: 'border-primary bg-primary text-primary-foreground',
  /** Compact page title in the shell's header row. */
  title: 'text-3xl font-semibold tracking-[-0.01em]',
  crumbs: 'flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink-muted',
  /** Status capsules beside the title: scope, term, health. */
  meta: 'inline-flex h-8 items-center gap-2 rounded-full border border-line-soft bg-surface px-3 text-sm font-medium text-ink',
  /** A ledger: figures in one solid strip, divided by hairlines. */
  ledger: 'glass-block solid rounded-card grid divide-line-soft overflow-hidden',
  ledgerCell: 'flex min-w-0 flex-col gap-1 px-5 py-4',
  ledgerValue: 'text-3xl font-semibold tracking-[-0.01em] tabular',
  /** A working panel: solid, compact header, flush content. */
  panel: 'glass-block solid rounded-card',
  panelHead:
    'flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3.5',
  panelTitle: 'text-lg font-semibold',
  toolbar: 'flex flex-wrap items-center gap-2',
  /** Compact field for toolbars and inline forms. */
  control:
    'h-9 rounded-input border border-line bg-surface px-3 text-md text-ink transition-[border-color,box-shadow] duration-[var(--dur-micro)] hover:border-line-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft',
  /** Identifiers: codes, registration numbers, trace ids. */
  mono: 'font-mono text-sm text-ink-muted',
  dot: 'inline-block size-2 shrink-0 rounded-full',
  dotTone: {
    ok: 'bg-success',
    warn: 'bg-warning',
    bad: 'bg-danger',
    off: 'bg-ink-faint',
  },
} as const;

/* ───────────────────────── Code similarity ───────────────────────── */

/**
 * Integrity pages (DESIGN.md §9). Scores read on the risk scale: very high is the dark
 * fill, high danger, medium warning. Matched stretches cycle through the data tints so
 * the same copied block wears the same colour on both sides of a comparison.
 */
export const similarity = {
  bandFill: { VERY_HIGH: 'bg-primary', HIGH: 'bg-danger', MEDIUM: 'bg-warning' },
  bandInk: { VERY_HIGH: 'text-ink', HIGH: 'text-danger', MEDIUM: 'text-warning' },
  matchTints: ['clay', 'lavender', 'blue', 'sand', 'sage'] as Tint[],
  /** Code panes stay solid and monospaced. */
  code: 'font-mono text-sm leading-6',
  gutter: 'select-none pr-3 text-right tabular text-ink-faint',
} as const;

/* ───────────────────────── Surfaces and fields ───────────────────────── */

export const surface = {
  /** Content block: Liquid Glass material (design/glass.css), opaque, no backdrop blur.
   *  Today's white card when glass is off. */
  card: 'glass-block rounded-card text-ink',
  /** A block that is one big link: lifts a little and brightens on hover. */
  cardInteractive: 'glass-block glass-interactive rounded-card text-ink',
  /** Today's solid card, for code and dense data (the code editor). */
  cardSolid: 'glass-block solid rounded-card text-ink',
  /** A picture or colour band at the top of a block: a lit edge where it meets the glass. */
  media: 'glass-media',
  /** Floating layer: popovers, dialogs, search results. Liquid Glass (design/glass.css);
   *  solid white when glass is off. No bg/shadow utilities: they would cover the glass rim. */
  pop: 'glass rounded-popover text-ink outline-none',
  /** Dropdown and context menus: grey smoke glass, white text (white menu when glass is off). */
  menu: 'glass-menu rounded-popover outline-none',
  /** Small dark capsule floating over content: tooltips, toasts. */
  float: 'glass-dark rounded-full',
  /** Toasts (components/ui/toast.tsx): dark glass. */
  toast: 'glass-dark rounded-tile',
  /** Light glass capsule that floats over content all the time: the phone bar. */
  bar: 'glass glass-capsule',
  /** Behind dialogs and drawers: a light blur, not only darkening. */
  scrim: 'glass-scrim',
  /** Shell-toned area inside a card (empty states, stat wells). */
  well: 'rounded-tile bg-shell/60 glass-inlay',
  /** A slimmer well for one row of facts or actions inside a card. */
  wellRow: 'rounded-lg bg-shell/60 glass-inlay',
  /** A wide bar that floats over content while it scrolls (unsaved marks). */
  floatBar: 'glass rounded-card text-ink',
  /** A small capsule resting on the page (week switcher, greeting chip). */
  pill: 'glass-block rounded-full text-ink',
  /** A pressable tile resting on the page (development accounts). */
  tile: 'glass-block glass-interactive rounded-tile text-ink',
  /** Stand-alone panel on the page background (sign-in, errors). */
  panel: 'glass-block rounded-panel text-ink',
  /** A row that highlights on hover inside a card or menu. */
  /** Its hover highlight glides from row to row across the list (design/glide.ts). */
  row: 'glide-row relative rounded-tile',
  /** Hairline between rows. */
  divider: 'border-b border-line-soft last:border-0',
} as const;

export const field =
  'flex h-11 w-full rounded-input border border-line bg-surface px-3.5 text-base text-ink transition-[border-color,box-shadow] duration-[var(--dur-micro)] placeholder:text-ink-faint hover:border-line-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-danger-soft';

/** Liquid Glass motion (theme.css): every glass layer opens, closes and settles alike. */
export const liquid = {
  /** Menus, popovers, tooltips, search results: grow from the trigger on the snappy spring. */
  pop: 'liquid-pop',
  /** Dialogs: rise from just below the centre. */
  dialog: 'liquid-dialog',
  /** The frosted scrim under a dialog or sheet. */
  scrim: 'liquid-scrim',
} as const;

/** Data tables (course marks). Calculated columns sit on a shell well so typed and worked-out marks read apart. */
export const table = {
  /** Tables stay solid: their own white ground, even inside a glass block. */
  frame: 'overflow-x-auto rounded-tile border border-line-soft bg-surface',
  table: 'w-full border-separate border-spacing-0 text-left text-md',
  th: 'whitespace-nowrap border-b border-line-soft bg-surface px-3 py-2.5 font-semibold',
  group:
    'border-b border-line-soft bg-surface px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted',
  td: 'whitespace-nowrap border-b border-line-soft px-3 py-2 tabular',
  /** Worked out, not typed (averages, totals). */
  calc: 'bg-shell/60',
  row: 'transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
  /** Number input that looks like plain text until you point at or focus it. */
  input:
    'h-9 w-16 rounded-input border border-transparent bg-transparent px-2 text-right text-md tabular text-ink transition-[border-color,box-shadow] duration-[var(--dur-micro)] placeholder:text-ink-faint hover:border-line focus-visible:border-accent focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft aria-invalid:border-danger aria-invalid:ring-danger-soft',
} as const;

/** Inside `surface.menu`. Text and icons take the menu's ink (white on glass, ink when solid). */
export const menuItem =
  'relative flex h-11 cursor-pointer select-none items-center gap-3 rounded-tile px-3 text-base outline-none data-[disabled]:opacity-50 [&_svg]:size-[18px] [&_svg]:text-current';

export const menu = {
  /** The highlight that glides behind the current item (a SlidingIndicator). */
  highlight: 'rounded-tile bg-[var(--glass-menu-hover)]',
  item: menuItem,
  /** Destructive: the text stays the menu's ink; only the icon turns red. */
  danger: '[&_svg]:text-danger-bright',
  /** Secondary text inside a menu (an email, a hint). */
  muted: 'text-[var(--glass-menu-ink-2)]',
  separator: 'mx-1 my-1.5 h-px bg-[var(--glass-menu-sep)]',
} as const;

export const segmented = {
  track: 'relative inline-flex rounded-full bg-shell p-1',
  item: 'relative inline-flex h-9 items-center rounded-full px-4 text-md font-medium text-ink-muted transition-[color,background-color,box-shadow] duration-[var(--dur-element)] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50',
  /** The current segment's text; its white pill is a SlidingIndicator with `indicator`. */
  active: 'text-ink',
  indicator: 'rounded-full bg-surface shadow-raised',
} as const;

/** Set into the surface (`glass-inlay`: a soft inner shadow; nothing when glass is off). */
export const iconTile = cva('glass-inlay grid shrink-0 place-items-center rounded-full', {
  variants: {
    size: {
      sm: 'size-10 [&_svg]:size-[18px]',
      md: 'size-12 [&_svg]:size-[22px]',
      lg: 'size-14 [&_svg]:size-6',
    },
  },
  defaultVariants: { size: 'md' },
});

/* ───────────────────────── Layout ───────────────────────── */

export const layout = {
  /** Gap between cards everywhere. */
  gap: 'gap-5',
  stack: 'space-y-5',
  /** Card inner padding. */
  pad: 'p-6',
} as const;

/* ───────────────────────── Motion (DESIGN.md §7) ───────────────────────── */

/**
 * Fixed timings for the intro sequence. Every other duration, easing and spring is a token in
 * theme.css (the dur- and spring- families); scripted motion reads them through design/motion.ts.
 */
export const motion = {
  intro: {
    /** Logo pulses on the green stage. */
    stageMs: 700,
    /** The stage has faded in (theme.css, .intro-stage) and hides the app. */
    coverMs: 340,
    /** Logo flies to the rail. */
    flyMs: 500,
    /** The circle reveal, then the overlay is removed. */
    revealMs: 800,
    /** Logo size on the stage, in px. */
    stageLogoPx: 112,
    /** Logo size in the rail, in px. */
    railLogoPx: 48,
  },
  tooltipDelayMs: 250,
} as const;
