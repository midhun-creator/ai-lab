#!/usr/bin/env node
/**
 * Design-system guard. Fails when a component or page uses a raw visual value instead
 * of a token from src/design/theme.css or a recipe from src/design/system.ts.
 * Run: node scripts/check-design.mjs (also part of `pnpm lint:design`).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../src/', import.meta.url).pathname;
const SKIP = ['design/', 'routeTree.gen.ts'];
const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const RULES = [
  [/#[0-9a-fA-F]{3,8}\b/, 'raw hex colour: add a token to design/theme.css'],
  [/rgba?\(/, 'raw rgb colour: add a token to design/theme.css'],
  [
    /\btext-\[\d+(px|rem)\]/,
    'raw font size: use the type scale (text-sm … text-7xl) or text.* in design/system.ts',
  ],
  [
    /\b(bg|text|border|ring|fill|stroke)-(white|black)\b/,
    'raw white/black: use a surface or ink token',
  ],
  [
    new RegExp(`\\b(bg|text|border|ring|fill|stroke|from|to)-(${PALETTE})-\\d{2,3}\\b`),
    'Tailwind palette colour: use a theme token',
  ],
  [/\b(rounded|shadow)-\[/, 'arbitrary radius/shadow: add a token to design/theme.css'],
  [/\bduration-\d{2,4}\b/, 'raw duration: use a motion token, e.g. duration-[var(--dur-element)]'],
];

/* Liquid Glass: the two source files are kept byte-for-byte (sha256), and glass classes are
 * applied only through recipes and shared components, never written in pages. */
const LOCKED = {
  'design/glass.css': 'b5f9a27fd790161f66baf2ed7b69243601e976c4002824a42a9034cb071d1fa9',
  'design/liquid-glass.ts': 'b08d1ea7763f69cfcac5e47417a540f5f9d20dbd3b56e7d51354c7da05e6a75f',
};
const GLASS_HOME = ['design/', 'components/ui/', 'components/shell/', 'components/tutor/'];
const GLASS_CLASS =
  /(^|['"`\s])(glass|glass-(block|block-dark|dark|clear|menu|scrim|inlay|media|interactive|capsule))(?=['"`\s])/;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|css)$/.test(name)) yield p;
  }
}

let problems = 0;
for (const [rel, hash] of Object.entries(LOCKED)) {
  const actual = createHash('sha256')
    .update(readFileSync(join(root, rel)))
    .digest('hex');
  if (actual !== hash) {
    problems++;
    console.log(`src/${rel}  changed: this file is kept byte-for-byte; restore the original`);
  }
}
for (const file of files(root)) {
  const rel = relative(root, file);
  if (SKIP.some((s) => rel.startsWith(s) || rel === s)) continue;
  const glassHome = GLASS_HOME.some((h) => rel.startsWith(h));
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.includes('design-allow')) return;
      if (!glassHome && GLASS_CLASS.test(line)) {
        problems++;
        console.log(
          `src/${rel}:${i + 1}  glass class in a page: use a surface.* recipe or a shared component\n    ${line.trim().slice(0, 140)}`,
        );
      }
      for (const [re, msg] of RULES) {
        if (re.test(line)) {
          problems++;
          console.log(`src/${rel}:${i + 1}  ${msg}\n    ${line.trim().slice(0, 140)}`);
        }
      }
    });
}
if (problems) {
  console.log(`\n${problems} design-system problem(s). See src/design/README.md.`);
  process.exit(1);
}
console.log('Design system check passed: no raw colours, sizes or shadows outside src/design/.');
