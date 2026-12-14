import type { IntegrityPairDetail, IntegrityRegionView, IntegritySide } from '@ailab/contracts';
import { ArrowLeftRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { StudentLine } from '@/components/review/review-parts';
import { Card } from '@/components/ui/card';
import { similarity, text, tintBorder, tintDeep, tintSoft, type Tint } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

const tintOf = (i: number): Tint => similarity.matchTints[i % similarity.matchTints.length]!;
const range = (a: number, b: number) => (a === b ? `line ${a}` : `lines ${a}–${b}`);

/**
 * Two submissions side by side. Each copied stretch wears one colour on both sides; pick a
 * match to bring it into view in both panes at once. Starter lines are dimmed: they never count.
 */
export function CodeCompare({ pair }: { pair: IntegrityPairDetail }) {
  const [active, setActive] = useState<number | null>(null);
  const paneA = useRef<HTMLDivElement>(null);
  const paneB = useRef<HTMLDivElement>(null);
  const starter = useMemo(
    () =>
      new Set(
        pair.starter
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length > 3),
      ),
    [pair.starter],
  );

  const focus = (i: number) => {
    setActive(i);
    const m = pair.matches[i]!;
    for (const [pane, line] of [
      [paneA.current, m.aStart],
      [paneB.current, m.bStart],
    ] as const) {
      const row = pane?.querySelector<HTMLElement>(`[data-line="${line}"]`);
      if (pane && row) pane.scrollTo({ top: row.offsetTop - 16, behavior: 'smooth' });
    }
  };

  return (
    <div className={cn('grid gap-5')}>
      {pair.matches.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="list"
          aria-label="Matched stretches"
        >
          <span className={cn(text.overline, 'mr-1')}>Matches</span>
          {pair.matches.map((m, i) => (
            <button
              key={i}
              type="button"
              role="listitem"
              onClick={() => focus(i)}
              aria-pressed={active === i}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-[border-color,background-color] duration-[var(--dur-micro)]',
                tintSoft[tintOf(i)],
                active === i ? tintBorder[tintOf(i)] : 'border-transparent hover:border-line',
              )}
            >
              <span className={cn('size-2 rounded-full', tintDeep[tintOf(i)])} />
              {i + 1}
              <span className="font-normal text-ink-muted">
                {range(m.aStart, m.aEnd)}
                <ArrowLeftRight className="mx-1 inline size-3.5" aria-label="matches" />
                {range(m.bStart, m.bEnd)}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Pane
          side={pair.sideA}
          coverage={pair.coverageA}
          matches={pair.matches}
          pick={(m) => [m.aStart, m.aEnd]}
          active={active}
          onPick={focus}
          starter={starter}
          scroller={paneA}
          prose={pair.task.source === 'ASSIGNMENT'}
        />
        <Pane
          side={pair.sideB}
          coverage={pair.coverageB}
          matches={pair.matches}
          pick={(m) => [m.bStart, m.bEnd]}
          active={active}
          onPick={focus}
          starter={starter}
          scroller={paneB}
          prose={pair.task.source === 'ASSIGNMENT'}
        />
      </div>
    </div>
  );
}

function Pane({
  side,
  coverage,
  matches,
  pick,
  active,
  onPick,
  starter,
  scroller,
  prose,
}: {
  side: IntegritySide;
  coverage: number;
  matches: IntegrityRegionView[];
  pick: (m: IntegrityRegionView) => [number, number];
  active: number | null;
  onPick: (i: number) => void;
  starter: Set<string>;
  scroller: React.RefObject<HTMLDivElement | null>;
  /** Assignment text: wrapped, in the reading face. */
  prose: boolean;
}) {
  const lines = side.code.replace(/\n$/, '').split('\n');
  const regionAt = (n: number) => matches.findIndex((m) => n >= pick(m)[0] && n <= pick(m)[1]);
  return (
    <Card solid className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft p-5">
        <StudentLine student={side.student} size="sm">
          {' '}
          · v{side.versionNo} · {formatDateTime(side.submittedAt)}
        </StudentLine>
        <span className={cn(text.meta, 'tabular')}>
          <span className="font-semibold text-ink">{coverage}%</span> of theirs matched
        </span>
      </div>
      <div
        ref={scroller}
        className={cn(
          'relative max-h-[38rem] overflow-auto py-3',
          prose ? 'text-md leading-7' : similarity.code,
        )}
        aria-label={`${side.student.fullName}'s code`}
        tabIndex={0}
      >
        <table className="w-full border-separate border-spacing-0">
          <tbody>
            {lines.map((line, i) => {
              const n = i + 1;
              const r = regionAt(n);
              const t = r >= 0 ? tintOf(r) : null;
              const isStarter = r < 0 && starter.has(line.trim());
              return (
                <tr
                  key={n}
                  data-line={n}
                  onClick={r >= 0 ? () => onPick(r) : undefined}
                  className={cn(t && tintSoft[t], r >= 0 && 'cursor-pointer')}
                >
                  <td
                    className={cn(
                      similarity.gutter,
                      prose && 'font-mono text-sm',
                      'w-12 border-l-4 pl-3 align-top',
                      t
                        ? active === r
                          ? tintBorder[t]
                          : 'border-transparent'
                        : 'border-transparent',
                    )}
                  >
                    {n}
                  </td>
                  <td
                    className={cn(
                      prose
                        ? 'whitespace-pre-wrap pr-5 align-top'
                        : 'whitespace-pre pr-5 align-top',
                      isStarter && 'text-ink-faint',
                    )}
                  >
                    {line || ' '}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
