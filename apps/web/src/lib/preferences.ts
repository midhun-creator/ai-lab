import { useSyncExternalStore } from 'react';

/** Look-and-feel settings, kept in this browser (DESIGN.md §8). */
export type Accent = 'forest' | 'teal' | 'rust' | 'plum' | 'charcoal';
export type MotionPref = 'system' | 'reduced' | 'full';
export type RailPref = 'collapsed' | 'expanded';
/** Liquid Glass level (design/glass.css). Off is the solid look. */
export type GlassPref = 'off' | 'subtle' | 'pronounced';
/** Colour theme. System follows the device's light or dark appearance. */
export type ThemePref = 'system' | 'light' | 'dark';

export interface Preferences {
  accent: Accent;
  tilt: boolean;
  motion: MotionPref;
  /** Desktop sidebar: icon rail or labelled panel. */
  rail: RailPref;
  glass: GlassPref;
  theme: ThemePref;
}

export const ACCENTS: { id: Accent; label: string; color: string }[] = [
  { id: 'forest', label: 'Forest', color: 'var(--accent-forest)' },
  { id: 'teal', label: 'Teal', color: 'var(--accent-teal)' },
  { id: 'rust', label: 'Rust', color: 'var(--accent-rust)' },
  { id: 'plum', label: 'Plum', color: 'var(--accent-plum)' },
  { id: 'charcoal', label: 'Charcoal', color: 'var(--accent-charcoal)' },
];

const KEY = 'ailab-prefs';
const DEFAULTS: Preferences = {
  accent: 'forest',
  tilt: true,
  motion: 'system',
  rail: 'collapsed',
  glass: 'subtle',
  theme: 'system',
};

function read(): Preferences {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>;
    return {
      accent: ACCENTS.some((a) => a.id === raw.accent) ? raw.accent! : DEFAULTS.accent,
      tilt: typeof raw.tilt === 'boolean' ? raw.tilt : DEFAULTS.tilt,
      motion: raw.motion === 'reduced' || raw.motion === 'full' ? raw.motion : 'system',
      rail: raw.rail === 'expanded' ? 'expanded' : 'collapsed',
      glass: raw.glass === 'off' || raw.glass === 'pronounced' ? raw.glass : DEFAULTS.glass,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : DEFAULTS.theme,
    };
  } catch {
    return DEFAULTS;
  }
}

/** Mirrors the inline script in index.html, which applies these before first paint. */
function apply(p: Preferences) {
  const el = document.documentElement;
  el.dataset.accent = p.accent;
  el.dataset.tilt = p.tilt ? 'on' : 'off';
  if (p.motion === 'system') delete el.dataset.motion;
  else el.dataset.motion = p.motion;
  el.dataset.glass = p.glass;
  applyTheme(resolveTheme(p.theme));
}

const darkQuery = matchMedia('(prefers-color-scheme: dark)');

/** The theme actually shown: System resolves to the device's appearance. */
export function resolveTheme(t: ThemePref): 'light' | 'dark' {
  return t === 'system' ? (darkQuery.matches ? 'dark' : 'light') : t;
}

/** Sets data-theme and the browser chrome colour (theme-color) from the page token. */
function applyTheme(theme: 'light' | 'dark') {
  const el = document.documentElement;
  if (el.dataset.theme === theme) return;
  el.dataset.theme = theme;
  const page = getComputedStyle(el).getPropertyValue('--page').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
}

/**
 * Switch theme with the new one spreading in from one side (a view transition, theme.css
 * "Theme change"): dark from the left, light from the right. Instant under reduced motion or
 * where view transitions are unsupported.
 */
function changeTheme(next: () => void, to: 'light' | 'dark') {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!doc.startViewTransition || prefersReducedMotion()) return next();
  const root = document.documentElement;
  root.dataset.vt = 'theme';
  root.style.setProperty('--spread-x', to === 'dark' ? '0%' : '100%');
  const vt = doc.startViewTransition(next) as { finished: Promise<void> };
  vt.finished.finally(() => {
    if (root.dataset.vt === 'theme') delete root.dataset.vt;
    root.style.removeProperty('--spread-x');
  });
}

let current = read();
const listeners = new Set<() => void>();

export function setPreferences(patch: Partial<Preferences>) {
  const before = resolveTheme(current.theme);
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  const commit = () => {
    apply(current);
    listeners.forEach((l) => l());
  };
  const after = resolveTheme(current.theme);
  if (after !== before) changeTheme(commit, after);
  else commit();
}

export function usePreferences() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

/** True when entrance animations should be skipped. */
export function prefersReducedMotion() {
  if (current.motion === 'reduced') return true;
  if (current.motion === 'full') return false;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// On System, follow the device switching between light and dark.
darkQuery.addEventListener('change', () => {
  if (current.theme === 'system') changeTheme(() => apply(current), resolveTheme('system'));
});

// Other tabs change preferences too.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  current = read();
  apply(current);
  listeners.forEach((l) => l());
});
