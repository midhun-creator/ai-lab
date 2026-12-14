/**
 * Code similarity engine. Pure functions, no database.
 *
 * Follows the approach of the established tools:
 * - JPlag: a token stream where identifiers and literals are replaced by their kind, so a
 *   renamed copy reads the same, then Greedy String Tiling to find the copied stretches.
 * - MOSS and Dolos: k-gram fingerprints picked by winnowing, used here as a quick filter so
 *   only pairs that share fingerprints get the slower tiling.
 *
 * Starter code from the teacher is matched first and masked, so it never counts. A
 * submission with too few tokens of its own is skipped.
 */

export type Lang = 'python' | 'clike' | 'text';

export interface Token {
  /** The token as written (whitespace and comments already gone). */
  raw: string;
  /** The token with identifiers, numbers and strings replaced by V, N and S. */
  norm: string;
  /** 1-based source line. */
  line: number;
}

const KEYWORDS = new Set(
  // Python
  (
    'and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return try while with yield match case ' +
    // C, C++, Java, JavaScript
    'auto bool char const default do double enum extern float goto inline int long register restrict short signed sizeof static struct switch typedef union unsigned void volatile ' +
    'abstract boolean byte catch extends final implements instanceof interface native new package private protected public super synchronized this throw throws transient var let function typeof undefined null ' +
    'namespace using template typename std include define'
  ).split(' '),
);

/** Library names a student cannot rename; keeping them makes unrelated code read apart. */
const BUILTINS = new Set(
  (
    'print input len range int float str list dict set tuple sum min max abs map filter sorted enumerate zip open round type isinstance append split join strip format pow sqrt math ' +
    'printf scanf puts gets malloc free strlen strcpy strcmp main stdio stdlib cout cin endl vector string System out println Scanner nextInt console log'
  ).split(' '),
);

/** Boolean literals count as literals: renaming True to False is still a renamed copy. */
const BOOLEANS = new Set(['True', 'False', 'true', 'false']);

const PY =
  /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?''')|([rbfu]{0,2}"(?:\\.|[^"\\\n])*"|[rbfu]{0,2}'(?:\\.|[^'\\\n])*')|(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(\*\*=?|\/\/=?|[=!<>+\-*/%&|^]=|->|<<|>>|[^\s\w])|(\s+)/g;
const CLIKE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|()("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\d+(?:\.\d+)?[fFlLuU]*)|([A-Za-z_$][\w$]*)|(\+\+|--|&&|\|\||<<=?|>>=?|->|::|[=!<>+\-*/%&|^]=|[^\s\w])|(\s+)/g;

export function langOf(language: string | null | undefined, source: 'LAB' | 'ASSIGNMENT'): Lang {
  if (source === 'ASSIGNMENT') return 'text';
  return (language ?? 'python').toLowerCase().startsWith('py') ? 'python' : 'clike';
}

const lineAt = (starts: number[], offset: number) => {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
};

/** Splits code into tokens, dropping comments and whitespace. */
export function tokenize(code: string, lang: Lang): Token[] {
  const starts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
  const out: Token[] = [];

  if (lang === 'text') {
    for (const m of code.matchAll(/[\p{L}\p{N}_]+/gu)) {
      const w = m[0].toLowerCase();
      out.push({ raw: w, norm: w, line: lineAt(starts, m.index) });
    }
    return out;
  }

  const re = lang === 'python' ? PY : CLIKE;
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    if (m[1] || m[7]) continue; // comment or whitespace
    const line = lineAt(starts, m.index);
    if (m[2]) {
      // A triple-quoted string standing alone on its line is a docstring: a comment.
      const before = code.slice(starts[line - 1], m.index);
      if (before.trim() === '') continue;
      out.push({ raw: m[2], norm: 'S', line });
    } else if (m[3]) out.push({ raw: m[3], norm: 'S', line });
    else if (m[4]) out.push({ raw: m[4], norm: 'N', line });
    else if (m[5]) {
      const w = m[5];
      const norm = BOOLEANS.has(w) ? 'N' : KEYWORDS.has(w) || BUILTINS.has(w) ? w : 'V';
      out.push({ raw: w, norm, line });
    } else out.push({ raw: m[0], norm: m[0], line });
  }
  return out;
}

/* ───────────────────────── Greedy String Tiling ───────────────────────── */

export interface Tile {
  a: number;
  b: number;
  len: number;
}

/**
 * Greedy String Tiling (Wise 1993, as in JPlag): repeatedly take the longest common runs of
 * unmarked tokens, longest first, until none reaches `minLen`. Marks are updated in place, so
 * pre-marked tokens (starter code) can never be part of a tile.
 */
export function tile(
  A: Int32Array,
  B: Int32Array,
  markA: Uint8Array,
  markB: Uint8Array,
  minLen: number,
): Tile[] {
  const at = new Map<number, number[]>();
  for (let j = 0; j < B.length; j++) {
    if (markB[j]) continue;
    const list = at.get(B[j]!);
    if (list) list.push(j);
    else at.set(B[j]!, [j]);
  }
  const tiles: Tile[] = [];
  let maxMatch: number;
  do {
    maxMatch = minLen;
    let found: Tile[] = [];
    for (let i = 0; i < A.length; i++) {
      if (markA[i]) continue;
      const list = at.get(A[i]!);
      if (!list) continue;
      for (const j of list) {
        if (markB[j]) continue;
        let k = 0;
        while (
          i + k < A.length &&
          j + k < B.length &&
          A[i + k] === B[j + k] &&
          !markA[i + k] &&
          !markB[j + k]
        )
          k++;
        if (k === maxMatch) found.push({ a: i, b: j, len: k });
        else if (k > maxMatch) {
          found = [{ a: i, b: j, len: k }];
          maxMatch = k;
        }
      }
    }
    for (const t of found) {
      let free = true;
      for (let x = 0; x < t.len && free; x++) if (markA[t.a + x] || markB[t.b + x]) free = false;
      if (!free) continue;
      for (let x = 0; x < t.len; x++) {
        markA[t.a + x] = 1;
        markB[t.b + x] = 1;
      }
      tiles.push(t);
    }
  } while (maxMatch > minLen);
  return tiles;
}

/* ───────────────────────── Winnowing ───────────────────────── */

function fnv(values: Int32Array, from: number, k: number) {
  let h = 0x811c9dc5;
  for (let x = 0; x < k; x++) {
    h ^= values[from + x]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Winnowing (Schleimer, Wilkerson and Aiken 2003, as in MOSS): hash every k-gram of tokens
 * that are not starter code, then keep the smallest hash in each window of w hashes.
 */
export function fingerprints(values: Int32Array, mask: Uint8Array, k: number, w: number) {
  const hashes: number[] = [];
  for (let i = 0; i + k <= values.length; i++) {
    let own = true;
    for (let x = 0; x < k && own; x++) if (mask[i + x]) own = false;
    if (own) hashes.push(fnv(values, i, k));
  }
  const picked = new Set<number>();
  if (hashes.length <= w) {
    for (const h of hashes) picked.add(h);
    return picked;
  }
  for (let i = 0; i + w <= hashes.length; i++) {
    let min = hashes[i]!;
    for (let x = 1; x < w; x++) if (hashes[i + x]! <= min) min = hashes[i + x]!;
    picked.add(min);
  }
  return picked;
}

/* ───────────────────────── Documents and pairs ───────────────────────── */

export interface Settings {
  /** Shortest copied stretch that counts, in tokens. */
  minTile: number;
  k: number;
  w: number;
  /** Fewer own tokens than this and a submission is skipped. */
  minTokens: number;
  /** Share of the smaller fingerprint set two submissions must share to be tiled. */
  prefilter: number;
}

export const SETTINGS: Record<Lang, Settings> = {
  // 10 tokens: shorter stretches are idioms every solution to the task shares (a dispatch on
  // the command word, a loop that moves one stack into another) and flag independent work.
  python: { minTile: 10, k: 5, w: 4, minTokens: 20, prefilter: 0.1 },
  clike: { minTile: 10, k: 5, w: 4, minTokens: 20, prefilter: 0.1 },
  text: { minTile: 10, k: 6, w: 4, minTokens: 30, prefilter: 0.1 },
};

export interface Doc {
  tokens: Token[];
  /** Interned normalised tokens. */
  values: Int32Array;
  /** 1 where the token is starter code. */
  starter: Uint8Array;
  /** Tokens that are not starter code. */
  own: number;
  /** Comments and spacing removed, names kept. */
  exactKey: string;
  prints: Set<number>;
  lines: number;
  skipped: 'SHORT' | 'EMPTY' | null;
}

export class Interner {
  private readonly ids = new Map<string, number>();
  values(tokens: Token[]) {
    const out = new Int32Array(tokens.length);
    tokens.forEach((t, i) => {
      let id = this.ids.get(t.norm);
      if (id === undefined) this.ids.set(t.norm, (id = this.ids.size + 1));
      out[i] = id;
    });
    return out;
  }
}

/** Tokens of starter code, ready to mask submissions with. */
export function starterValues(code: string, lang: Lang, intern: Interner) {
  return intern.values(tokenize(code, lang));
}

export function prepare(
  code: string,
  lang: Lang,
  intern: Interner,
  starter: Int32Array | null,
): Doc {
  const s = SETTINGS[lang];
  const tokens = tokenize(code, lang);
  const values = intern.values(tokens);
  const mask = new Uint8Array(values.length);
  if (starter && starter.length) {
    // Starter stretches may be short (a function header), so the floor is lower here.
    const min = Math.min(s.minTile, Math.max(3, starter.length));
    tile(values, starter, mask, new Uint8Array(starter.length), min);
  }
  let own = 0;
  for (const m of mask) if (!m) own++;
  return {
    tokens,
    values,
    starter: mask,
    own,
    exactKey: tokens.map((t) => t.raw).join('\u0001'),
    prints: fingerprints(values, mask, s.k, s.w),
    lines: code.split('\n').length,
    skipped: code.trim() === '' ? 'EMPTY' : own < s.minTokens ? 'SHORT' : null,
  };
}

export interface Region {
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
  tokens: number;
}

export interface PairResult {
  score: number;
  coverageA: number;
  coverageB: number;
  kind: 'EXACT' | 'RENAMED' | 'PARTIAL';
  matchedTokens: number;
  longestRun: number;
  regions: Region[];
}

/** Coverage on both sides from which a non-exact pair counts as a renamed (or reordered) copy. */
const RENAMED_COVERAGE = 95;

/** Share of fingerprints two documents have in common, over the smaller set. */
export function overlap(a: Doc, b: Doc) {
  const [small, big] = a.prints.size <= b.prints.size ? [a.prints, b.prints] : [b.prints, a.prints];
  if (!small.size) return 0;
  let n = 0;
  for (const h of small) if (big.has(h)) n++;
  return n / small.size;
}

/** Compares two prepared submissions; null when they share too little to tile. */
export function compare(a: Doc, b: Doc, lang: Lang): PairResult | null {
  const s = SETTINGS[lang];
  const exact = a.exactKey === b.exactKey;
  if (!exact && overlap(a, b) < s.prefilter) return null;

  const tiles = tile(a.values, b.values, a.starter.slice(), b.starter.slice(), s.minTile);
  const matched = tiles.reduce((n, t) => n + t.len, 0);
  const total = a.own + b.own;
  const score = total ? Math.round((200 * matched) / total) : 0;
  const coverageA = a.own ? Math.round((100 * matched) / a.own) : 0;
  const coverageB = b.own ? Math.round((100 * matched) / b.own) : 0;
  // Nearly all of both sides matched: names, values or the order of blocks changed, nothing more.
  const kind = exact
    ? 'EXACT'
    : coverageA >= RENAMED_COVERAGE && coverageB >= RENAMED_COVERAGE
      ? 'RENAMED'
      : 'PARTIAL';

  // Tiles to line ranges, in order on side A; touching stretches are merged.
  const sorted = [...tiles].sort((x, y) => x.a - y.a);
  const regions: Region[] = [];
  for (const t of sorted) {
    const r: Region = {
      aStart: a.tokens[t.a]!.line,
      aEnd: a.tokens[t.a + t.len - 1]!.line,
      bStart: b.tokens[t.b]!.line,
      bEnd: b.tokens[t.b + t.len - 1]!.line,
      tokens: t.len,
    };
    const prev = regions.at(-1);
    if (prev && r.aStart <= prev.aEnd + 1 && r.bStart >= prev.bStart && r.bStart <= prev.bEnd + 1) {
      prev.aEnd = Math.max(prev.aEnd, r.aEnd);
      prev.bEnd = Math.max(prev.bEnd, r.bEnd);
      prev.tokens += r.tokens;
    } else regions.push(r);
  }

  return {
    score: exact ? 100 : Math.min(100, score),
    coverageA: exact ? 100 : coverageA,
    coverageB: exact ? 100 : coverageB,
    kind,
    matchedTokens: matched,
    longestRun: tiles.reduce((n, t) => Math.max(n, t.len), 0),
    regions,
  };
}

/** Groups of students joined by strong pairs (union-find); only groups of `min` or more. */
export function clusters<T extends { a: string; b: string }>(pairs: T[], min = 3) {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  for (const p of pairs) {
    const ra = find(p.a);
    const rb = find(p.b);
    if (ra !== rb) parent.set(ra, rb);
  }
  const groups = new Map<string, { members: Set<string>; pairs: T[] }>();
  for (const p of pairs) {
    const r = find(p.a);
    const g = groups.get(r) ?? { members: new Set<string>(), pairs: [] };
    g.members.add(p.a).add(p.b);
    g.pairs.push(p);
    groups.set(r, g);
  }
  return [...groups.values()].filter((g) => g.members.size >= min);
}
