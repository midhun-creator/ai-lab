import type { IntegrityPairDetail, IntegrityVerdict } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  CircleCheck,
  CircleSlash,
  MessagesSquare,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { CodeCompare } from '@/components/integrity/code-compare';
import {
  BAND_LABEL,
  kindHint,
  KindBadge,
  PairPeople,
  ScoreMeter,
  VERDICT_LABEL,
} from '@/components/integrity/parts';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { integrityQueries, sourcePath, useSetVerdict } from '@/lib/integrity';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/integrity/pairs/$pairId')({
  component: PairPage,
});

function PairPage() {
  const { pairId } = Route.useParams();
  const q = useQuery(integrityQueries.pair(pairId));
  const p = q.data;
  return (
    <>
      <PageHeader
        eyebrow={
          p ? (
            <Link
              to="/integrity/$source/$taskId"
              params={{ source: sourcePath(p.task.source), taskId: p.task.id }}
              search={{ run: p.runId }}
            >
              <BackLink>
                <ArrowLeft className="size-4" aria-hidden /> {p.task.title}
              </BackLink>
            </Link>
          ) : (
            <Link to="/integrity">
              <BackLink>
                <ArrowLeft className="size-4" aria-hidden /> Integrity
              </BackLink>
            </Link>
          )
        }
        title={p ? `${p.a.fullName} and ${p.b.fullName}` : 'Compare'}
        subtitle={p ? `${p.task.course.title} · ${p.task.title}` : undefined}
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-36 rounded-card" />
            <div className={cn('grid grid-cols-1 xl:grid-cols-2', layout.gap)}>
              <Skeleton className="h-[520px] rounded-card" />
              <Skeleton className="h-[520px] rounded-card" />
            </div>
          </div>
        }
      >
        {(pair) => <Body key={`${pair.id}:${pair.verdict}:${pair.note}`} pair={pair} />}
      </QueryView>
    </>
  );
}

function Body({ pair }: { pair: IntegrityPairDetail }) {
  return (
    <div className={cn('stagger', layout.stack)}>
      <div className={cn('grid grid-cols-1 items-start lg:grid-cols-12', layout.gap)}>
        <Card className="p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start gap-6">
            <ScoreMeter score={pair.score} band={pair.band} size="lg" />
            <div className="min-w-0 flex-1 basis-64">
              <PairPeople a={pair.a} b={pair.b} />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <StatusBadge status={BAND_LABEL[pair.band]} />
                <KindBadge source={pair.task.source} kind={pair.kind} />
                {pair.cluster && <Badge tone="info">Group {pair.cluster}</Badge>}
                <CourseTag course={pair.task.course} />
              </div>
              <p className={cn(text.caption, 'mt-3')}>{kindHint(pair.task.source, pair.kind)}</p>
            </div>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact label="Matched tokens" value={pair.matchedTokens} />
            <Fact label="Longest stretch" value={`${pair.longestRun} tokens`} />
            <Fact
              label={`Of ${first(pair.a.fullName)}'s ${noun(pair)}`}
              value={`${pair.coverageA}%`}
            />
            <Fact
              label={`Of ${first(pair.b.fullName)}'s ${noun(pair)}`}
              value={`${pair.coverageB}%`}
            />
          </dl>
          {pair.starter.trim() && (
            <p className={cn(text.meta, 'mt-4')}>
              Starter code you gave the class is left out of the score; its lines are dimmed below.
            </p>
          )}
        </Card>
        <VerdictCard pair={pair} />
      </div>
      <CodeCompare pair={pair} />
    </div>
  );
}

const first = (name: string) => name.split(' ')[0];
const noun = (p: IntegrityPairDetail) => (p.task.source === 'LAB' ? 'code' : 'answer');

function Fact({ label, value }: { label: string; value: string | number }) {
  return (
    <div className={cn(surface.wellRow, 'px-4 py-3')}>
      <dt className={cn(text.meta, 'truncate')}>{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular">{value}</dd>
    </div>
  );
}

const CHOICES: { value: Exclude<IntegrityVerdict, 'PENDING'>; icon: LucideIcon; hint: string }[] = [
  { value: 'DISMISSED', icon: CircleSlash, hint: 'Shared on purpose, or too common to matter.' },
  { value: 'NEEDS_TALK', icon: MessagesSquare, hint: 'Ask both students to explain their code.' },
  { value: 'CONFIRMED', icon: CircleCheck, hint: 'Copied. Say what was copied in the note.' },
];

/** The teacher's call on this pair, with a private note. Students never see it. */
function VerdictCard({ pair }: { pair: IntegrityPairDetail }) {
  const [choice, setChoice] = useState<IntegrityVerdict>(pair.verdict);
  const [note, setNote] = useState(pair.note);
  const save = useSetVerdict(pair.id);
  const needsNote = choice === 'CONFIRMED' && !note.trim();
  const changed = choice !== pair.verdict || note.trim() !== pair.note;
  const submit = (verdict: IntegrityVerdict) =>
    save.mutate(
      { verdict, note },
      {
        onSuccess: () =>
          toast.success(
            verdict === 'PENDING' ? 'Verdict cleared' : `Marked: ${VERDICT_LABEL[verdict]}`,
          ),
        onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not save.'),
      },
    );
  return (
    <Card className="p-6 lg:col-span-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className={text.heading}>Your verdict</p>
        <StatusBadge status={VERDICT_LABEL[pair.verdict]} />
      </div>
      <div role="radiogroup" aria-label="Verdict" className="grid gap-2">
        {CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={choice === c.value}
            onClick={() => setChoice(c.value)}
            className={cn(
              'flex items-start gap-3 rounded-tile border p-3 text-left transition-[border-color,background-color] duration-[var(--dur-micro)]',
              choice === c.value ? 'border-ink bg-surface' : 'border-line-soft hover:border-line',
            )}
          >
            <c.icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
            <span>
              <span className={cn(text.bodyStrong, 'block')}>{VERDICT_LABEL[c.value]}</span>
              <span className={text.meta}>{c.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="mt-5">
        <FormField
          id="verdict-note"
          label="Note"
          hint="Only teachers on this course see it."
          error={needsNote ? 'Say what was copied before confirming.' : undefined}
        >
          <Textarea
            id="verdict-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What you saw, or what the students said"
            aria-invalid={needsNote}
          />
        </FormField>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button
          disabled={!changed || needsNote || choice === 'PENDING' || save.isPending}
          onClick={() => submit(choice)}
        >
          {save.isPending ? 'Saving…' : 'Save verdict'}
        </Button>
        {pair.verdict !== 'PENDING' && (
          <Button variant="ghost" disabled={save.isPending} onClick={() => submit('PENDING')}>
            <RotateCcw aria-hidden /> Clear
          </Button>
        )}
      </div>
      {pair.verdictBy && pair.verdictAt && (
        <p className={cn(text.meta, 'mt-4')}>
          {pair.verdictBy} · {formatDateTime(pair.verdictAt)}
        </p>
      )}
    </Card>
  );
}
