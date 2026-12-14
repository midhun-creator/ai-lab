import type {
  IntegrityBand,
  IntegrityMatchKind,
  IntegrityRunSummary,
  IntegritySource,
  IntegrityVerdict,
  ReviewStudent,
} from '@ailab/contracts';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { similarity, text } from '@/design/system';
import { cn } from '@/lib/utils';

export const BAND_LABEL: Record<IntegrityBand, string> = {
  VERY_HIGH: 'Very high',
  HIGH: 'High',
  MEDIUM: 'Medium',
};

export const VERDICT_LABEL: Record<IntegrityVerdict, string> = {
  PENDING: 'Not reviewed',
  DISMISSED: 'Dismissed',
  CONFIRMED: 'Confirmed',
  NEEDS_TALK: 'Needs a talk',
};

const KIND: Record<IntegritySource, Record<IntegrityMatchKind, [label: string, hint: string]>> = {
  LAB: {
    EXACT: ['Exact copy', 'Identical once comments and spacing are removed.'],
    RENAMED: ['Renamed copy', 'Same code with names, values or the order of blocks changed.'],
    PARTIAL: ['Partial copy', 'Shares copied stretches; the rest differs.'],
  },
  ASSIGNMENT: {
    EXACT: ['Same text', 'Word for word the same, ignoring case and punctuation.'],
    RENAMED: ['Near-identical', 'Almost every passage is shared; a few words differ.'],
    PARTIAL: ['Shared passages', 'Some passages are the same; the rest differs.'],
  },
};
export const kindLabel = (s: IntegritySource, k: IntegrityMatchKind) => KIND[s][k][0];
export const kindHint = (s: IntegritySource, k: IntegrityMatchKind) => KIND[s][k][1];

/** How a pair matched, as a quiet outline chip. */
export function KindBadge({
  source,
  kind,
  className,
}: {
  source: IntegritySource;
  kind: IntegrityMatchKind;
  className?: string;
}) {
  return (
    <Badge tone="outline" className={className} title={kindHint(source, kind)}>
      {kindLabel(source, kind)}
    </Badge>
  );
}

/** The score as a number over a short band-coloured bar. */
export function ScoreMeter({
  score,
  band,
  size = 'md',
  className,
}: {
  score: number;
  band: IntegrityBand;
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <span className={cn('flex flex-col gap-1.5', size === 'lg' ? 'w-28' : 'w-16', className)}>
      <span
        className={cn(
          'font-semibold tabular leading-none',
          size === 'lg' ? 'text-4xl' : 'text-xl',
          similarity.bandInk[band],
        )}
      >
        {score}
        <span className={cn(text.meta, 'ml-0.5 font-medium')}>%</span>
      </span>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-label={`Similarity ${score}%, ${BAND_LABEL[band].toLowerCase()}`}
        className="block h-1.5 overflow-hidden rounded-full bg-shell"
      >
        <span
          className={cn('block h-full rounded-full', similarity.bandFill[band])}
          style={{ width: `${score}%` }}
        />
      </span>
    </span>
  );
}

/** Two students facing each other: the pair in a row. */
export function PairPeople({ a, b }: { a: ReviewStudent; b: ReviewStudent }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="flex shrink-0 -space-x-2">
        <UserAvatar name={a.fullName} className="size-9 ring-2 ring-surface" />
        <UserAvatar name={b.fullName} className="size-9 ring-2 ring-surface" />
      </span>
      <span className="min-w-0">
        <span className={cn(text.bodyStrong, 'block truncate')}>
          {a.fullName} <span className="text-ink-faint">and</span> {b.fullName}
        </span>
        <span className={cn(text.meta, 'block truncate')}>
          {a.registrationNo ?? '—'} · {b.registrationNo ?? '—'}
        </span>
      </span>
    </span>
  );
}

/** Pairs by band as one stacked bar, with a legend. */
export function BandBar({ flagged }: { flagged: IntegrityRunSummary['flagged'] }) {
  const total = flagged.veryHigh + flagged.high + flagged.medium;
  const parts: [IntegrityBand, number][] = [
    ['VERY_HIGH', flagged.veryHigh],
    ['HIGH', flagged.high],
    ['MEDIUM', flagged.medium],
  ];
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-shell">
        {total > 0 &&
          parts.map(([b, n]) =>
            n ? (
              <span
                key={b}
                className={cn('h-full', similarity.bandFill[b])}
                style={{ width: `${(n / total) * 100}%` }}
              />
            ) : null,
          )}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map(([b, n]) => (
          <li key={b} className={cn(text.meta, 'flex items-center gap-1.5')}>
            <span className={cn('size-2 rounded-full', similarity.bandFill[b])} />
            {BAND_LABEL[b]} <span className="font-semibold tabular text-ink">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One line on what the latest check found, for lists. */
export function runHeadline(r: IntegrityRunSummary) {
  if (r.status === 'RUNNING') return `Checking… ${r.progress}%`;
  if (r.status === 'FAILED') return 'The last check stopped';
  const flagged = r.flagged.veryHigh + r.flagged.high + r.flagged.medium;
  if (!flagged) return 'No shared code found';
  return `${flagged} ${flagged === 1 ? 'pair' : 'pairs'} flagged${
    r.clusterCount ? ` · ${r.clusterCount} ${r.clusterCount === 1 ? 'group' : 'groups'}` : ''
  }`;
}
