import {
  INTEGRITY_BANDS,
  integrityBand,
  type IntegrityBand,
  type IntegrityCluster,
  type IntegrityPairItem,
  type IntegrityRunDetail,
  type IntegritySource,
  type IntegrityTask,
} from '@ailab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Code2,
  Fingerprint,
  History,
  Layers,
  Play,
  ScanSearch,
  ShieldQuestion,
  Shuffle,
  SquareDashedBottomCode,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BAND_LABEL,
  BandBar,
  KindBadge,
  PairPeople,
  ScoreMeter,
  VERDICT_LABEL,
} from '@/components/integrity/parts';
import { CourseTag } from '@/components/learning/course-tag';
import { StudentLine } from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Well,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { Label } from '@/components/ui/label';
import { ProgressBar } from '@/components/ui/progress-bar';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { layout, similarity, surface, table, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { integrityQueries, useRunCheck } from '@/lib/integrity';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/integrity/$source/$taskId')({
  validateSearch: (s: Record<string, unknown>): { run?: string } => ({
    run: typeof s.run === 'string' ? s.run : undefined,
  }),
  component: TaskPage,
});

function TaskPage() {
  const { source, taskId } = Route.useParams();
  const src = source === 'assignment' ? 'assignment' : 'lab';
  const q = useQuery(integrityQueries.task(src, taskId));
  const { run } = Route.useSearch();
  const t = q.data;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/integrity">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Integrity
            </BackLink>
          </Link>
        }
        title={
          t ? `${t.number != null ? `Experiment ${t.number}: ` : ''}${t.title}` : 'Similarity check'
        }
        subtitle={
          t
            ? `${t.course.title} · ${t.submissions} ${t.submissions === 1 ? 'submission' : 'submissions'}${t.language ? ` · ${t.language}` : ''}`
            : undefined
        }
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-44 rounded-card" />
            <div className={cn('grid grid-cols-1 md:grid-cols-4', layout.gap)}>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-36 rounded-card" />
              ))}
            </div>
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(task) => <Dashboard task={task} runId={run ?? task.runs[0]?.id} />}
      </QueryView>
    </>
  );
}

type Step = { icon: LucideIcon; title: string; body: string };
const STEPS: Record<IntegritySource, Step[]> = {
  LAB: [
    { icon: Code2, title: 'Exact', body: 'Same code once comments and spacing are gone.' },
    { icon: Shuffle, title: 'Renamed', body: 'Names, values or block order changed.' },
    {
      icon: Fingerprint,
      title: 'Partial',
      body: 'Fingerprints, then copied stretches line by line.',
    },
    { icon: SquareDashedBottomCode, title: 'Starter code', body: 'Your template never counts.' },
  ],
  ASSIGNMENT: [
    { icon: Code2, title: 'Same text', body: 'Word for word, ignoring case and punctuation.' },
    {
      icon: Fingerprint,
      title: 'Shared passages',
      body: 'Fingerprints, then matching runs of words.',
    },
    {
      icon: UsersRound,
      title: 'Typed answers',
      body: 'PDF-only answers are listed but not compared.',
    },
  ],
};

function Dashboard({ task, runId }: { task: IntegrityTask; runId: string | undefined }) {
  const qc = useQueryClient();
  const navigate = useNavigate({ from: Route.fullPath });
  const start = useRunCheck();
  const runQ = useQuery({ ...integrityQueries.run(runId ?? ''), enabled: !!runId });
  const run = runQ.data;
  const running = run?.status === 'RUNNING' || start.isPending;

  // When a check finishes, refresh the history and the overview.
  const status = run?.status;
  useEffect(() => {
    if (status && status !== 'RUNNING')
      void qc.invalidateQueries({ queryKey: ['teacher', 'integrity', 'task'] });
  }, [status, qc]);

  const onRun = () =>
    start.mutate(
      { source: task.source, taskId: task.id },
      {
        onSuccess: (r) => void navigate({ search: { run: r.id }, replace: true }),
        onError: (e) =>
          toast.error(e instanceof ApiError ? e.message : 'Could not start the check.'),
      },
    );

  return (
    <div className={cn('stagger', layout.stack)}>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-6 p-6">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className={text.heading}>Similarity check</h2>
              <CourseTag course={task.course} />
            </div>
            <p className={cn(text.caption, 'mt-1.5')}>
              Compares every student's latest submission with every other. Pairs that share{' '}
              {task.source === 'LAB' ? 'code' : 'text'} are listed with the matching lines; groups
              of three or more are shown together.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {task.runs.length > 0 && <RunHistory task={task} current={runId} />}
            <Button onClick={onRun} disabled={running || task.submissions < 2}>
              <Play aria-hidden /> {running ? 'Checking…' : run ? 'Run again' : 'Run check'}
            </Button>
          </div>
        </div>
        {running ? (
          <div className="px-6 pb-6">
            <Well className="p-5">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span className={text.bodyStrong}>
                  {run && run.progress > 0
                    ? `Comparing pairs… ${run.pairsCompared} done`
                    : 'Reading submissions and removing starter code…'}
                </span>
                <span className="text-xl font-semibold tabular">{run?.progress ?? 0}%</span>
              </div>
              <ProgressBar value={run?.progress ?? 2} label="Check progress" />
            </Well>
          </div>
        ) : (
          <ul
            className={cn(
              'grid grid-cols-1 gap-3 px-6 pb-6 sm:grid-cols-2',
              task.source === 'LAB' ? 'xl:grid-cols-4' : 'xl:grid-cols-3',
            )}
          >
            {STEPS[task.source].map((s) => (
              <li key={s.title} className={cn(surface.wellRow, 'flex items-start gap-3 p-3.5')}>
                <s.icon className="mt-0.5 size-[18px] shrink-0 text-ink-muted" aria-hidden />
                <span>
                  <span className={cn(text.bodyStrong, 'block')}>{s.title}</span>
                  <span className={text.meta}>{s.body}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {task.submissions < 2 && (
          <p className={cn(text.meta, 'px-6 pb-6')}>Needs at least two submissions to compare.</p>
        )}
      </Card>

      {!runId ? (
        <EmptyState
          icon={ScanSearch}
          title="Not checked yet"
          description="Run a check once submissions are in. It takes a few seconds for a class."
        />
      ) : runQ.isPending ? (
        <Skeleton className="h-96 rounded-card" />
      ) : run?.status === 'FAILED' ? (
        <EmptyState
          icon={ScanSearch}
          title="This check stopped"
          description={run.error ?? 'Something went wrong. Run it again.'}
        />
      ) : run && run.status === 'DONE' ? (
        <Results run={run} />
      ) : null}
    </div>
  );
}

function RunHistory({ task, current }: { task: IntegrityTask; current: string | undefined }) {
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <History aria-hidden /> {task.runs.length} {task.runs.length === 1 ? 'run' : 'runs'}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-72">
        <DropdownMenuLabel>Earlier checks</DropdownMenuLabel>
        {task.runs.map((r) => (
          <DropdownMenuItem
            key={r.id}
            onSelect={() => void navigate({ search: { run: r.id }, replace: true })}
            className={cn(r.id === current && 'font-semibold')}
          >
            <span className="min-w-0 flex-1 truncate">{formatDateTime(r.startedAt)}</span>
            <span className="tabular opacity-80">
              {r.status === 'DONE'
                ? `${r.flagged.veryHigh + r.flagged.high + r.flagged.medium} flagged`
                : r.status.toLowerCase()}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type View = 'pairs' | 'groups' | 'students';
type BandFilter = 'all' | IntegrityBand;

function Results({ run }: { run: IntegrityRunDetail }) {
  const [view, setView] = useState<View>('pairs');
  const flagged = run.flagged.veryHigh + run.flagged.high + run.flagged.medium;
  return (
    <>
      <div className={cn('grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4', layout.gap)}>
        <Stat
          icon={UsersRound}
          tone="blue"
          label="Compared"
          value={run.included}
          caption={`${run.pairsCompared} pairs${run.skipped ? ` · ${run.skipped} skipped` : ''}`}
        />
        <Card className="flex flex-col justify-between gap-5 p-6">
          <div className="flex items-center gap-4">
            <IconTile icon={ScanSearch} tone="clay" />
            <h2 className={cn(text.heading, 'flex-1 truncate')}>Flagged</h2>
          </div>
          <div>
            <span className={text.kpi}>{flagged}</span>
            <div className="mt-3">
              <BandBar flagged={run.flagged} />
            </div>
          </div>
        </Card>
        <Stat
          icon={Layers}
          tone="lavender"
          label="Groups"
          value={run.clusters.length}
          caption={
            run.clusters.length
              ? `largest ${Math.max(...run.clusters.map((c) => c.students.length))} students`
              : 'none of three or more'
          }
        />
        <Stat
          icon={ShieldQuestion}
          tone="sand"
          label="To review"
          value={run.pending}
          caption={flagged ? `of ${flagged} flagged` : 'nothing flagged'}
        />
      </div>
      <p className={text.meta}>
        Checked {formatDateTime(run.startedAt)} by {run.startedBy}.
      </p>
      <Segmented
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'pairs', label: `Pairs · ${run.pairs.length}` },
          { value: 'groups', label: `Groups · ${run.clusters.length}` },
          { value: 'students', label: `Students · ${run.entries.length}` },
        ]}
      />
      {view === 'pairs' ? (
        <PairsView run={run} />
      ) : view === 'groups' ? (
        <GroupsView run={run} />
      ) : (
        <StudentsView run={run} />
      )}
    </>
  );
}

function Stat({
  icon,
  tone,
  label,
  value,
  caption,
}: {
  icon: LucideIcon;
  tone: 'blue' | 'lavender' | 'sand' | 'clay';
  label: string;
  value: number;
  caption: string;
}) {
  return (
    <Card className="flex flex-col justify-between gap-5 p-6">
      <div className="flex items-center gap-4">
        <IconTile icon={icon} tone={tone} />
        <h2 className={cn(text.heading, 'flex-1 truncate')}>{label}</h2>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={text.kpi}>{value}</span>
        <span className={text.caption}>{caption}</span>
      </div>
    </Card>
  );
}

function PairsView({ run }: { run: IntegrityRunDetail }) {
  const [band, setBand] = useState<BandFilter>('all');
  const [hideDismissed, setHideDismissed] = useState(false);
  const shown = run.pairs.filter(
    (p) => (band === 'all' || p.band === band) && !(hideDismissed && p.verdict === 'DISMISSED'),
  );
  if (!run.pairs.length)
    return (
      <EmptyState
        icon={ScanSearch}
        title="No shared code found"
        description={`No two submissions share ${INTEGRITY_BANDS.MEDIUM}% or more of their own ${run.task.source === 'LAB' ? 'code' : 'text'}.`}
      />
    );
  return (
    <Card className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 pb-4">
        <Segmented
          label="Band"
          value={band}
          onChange={setBand}
          options={[
            { value: 'all', label: 'All' },
            { value: 'VERY_HIGH', label: `Very high · ${run.flagged.veryHigh}` },
            { value: 'HIGH', label: `High · ${run.flagged.high}` },
            { value: 'MEDIUM', label: `Medium · ${run.flagged.medium}` },
          ]}
        />
        <span className="flex items-center gap-2.5">
          <Switch id="hide-dismissed" checked={hideDismissed} onCheckedChange={setHideDismissed} />
          <Label htmlFor="hide-dismissed">Hide dismissed</Label>
        </span>
      </div>
      {shown.length ? (
        <ul className="stagger-inner">
          {shown.map((p) => (
            <PairRow key={p.id} p={p} source={run.task.source} />
          ))}
        </ul>
      ) : (
        <p className={cn(text.caption, 'p-6 text-center')}>No pairs match these filters.</p>
      )}
    </Card>
  );
}

function PairRow({ p, source }: { p: IntegrityPairItem; source: IntegritySource }) {
  return (
    <li>
      <Link
        to="/integrity/pairs/$pairId"
        params={{ pairId: p.id }}
        className={cn(
          surface.row,
          'flex flex-wrap items-center gap-x-5 gap-y-3 p-3 md:flex-nowrap',
        )}
      >
        <ScoreMeter score={p.score} band={p.band} />
        <span className="min-w-0 flex-1 basis-64">
          <PairPeople a={p.a} b={p.b} />
        </span>
        <span className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-2">
          <KindBadge source={source} kind={p.kind} />
          {p.cluster && <Badge tone="info">Group {p.cluster}</Badge>}
          <span className={text.meta}>
            {p.regions} {p.regions === 1 ? 'stretch' : 'stretches'} · {p.coverageA}% / {p.coverageB}
            %
          </span>
        </span>
        <span className="flex items-center gap-3">
          <StatusBadge status={VERDICT_LABEL[p.verdict]} className="w-28 justify-center" />
          <ChevronRight className="size-4 text-ink-faint" aria-hidden />
        </span>
      </Link>
    </li>
  );
}

function GroupsView({ run }: { run: IntegrityRunDetail }) {
  if (!run.clusters.length)
    return (
      <EmptyState
        icon={Layers}
        title="No groups"
        description="A group is three or more students whose code is highly similar to one another."
      />
    );
  const byId = new Map(run.pairs.map((p) => [p.id, p]));
  return (
    <div className={cn('grid grid-cols-1 xl:grid-cols-2', layout.gap)}>
      {run.clusters.map((c) => (
        <GroupCard
          key={c.no}
          c={c}
          pairs={c.pairIds.map((id) => byId.get(id)!).filter(Boolean)}
          all={run.pairs}
        />
      ))}
    </div>
  );
}

/** One group: its people, and a grid of how alike each two of them are. */
function GroupCard({
  c,
  pairs,
  all,
}: {
  c: IntegrityCluster;
  pairs: IntegrityPairItem[];
  all: IntegrityPairItem[];
}) {
  const find = (a: string, b: string) =>
    all.find((p) => (p.a.id === a && p.b.id === b) || (p.a.id === b && p.b.id === a));
  const band = integrityBand(c.mean);
  return (
    <Card>
      <CardHeader
        action={
          <span className="text-right">
            <span className={cn('block text-3xl font-semibold tabular', similarity.bandInk[band])}>
              {c.mean}%
            </span>
            <span className={text.meta}>mean · top {c.highest}%</span>
          </span>
        }
      >
        <CardTitle>Group {c.no}</CardTitle>
        <CardDescription>
          {c.students.length} students · {pairs.length} matching pairs
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-5 flex -space-x-2">
          {c.students.map((s) => (
            <UserAvatar key={s.id} name={s.fullName} className="size-10 ring-2 ring-surface" />
          ))}
        </div>
        <div className={table.frame}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>
                  <span className="sr-only">Student</span>
                </th>
                {c.students.map((s, i) => (
                  <th key={s.id} className={cn(table.th, 'text-center')} title={s.fullName}>
                    {i + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.students.map((row, i) => (
                <tr key={row.id}>
                  <td className={cn(table.td, 'max-w-48')}>
                    <span className="mr-2 tabular text-ink-faint">{i + 1}</span>
                    <span className="truncate">{row.fullName}</span>
                  </td>
                  {c.students.map((col) => {
                    if (col.id === row.id)
                      return (
                        <td
                          key={col.id}
                          className={cn(table.td, table.calc, 'text-center text-ink-faint')}
                        >
                          —
                        </td>
                      );
                    const p = find(row.id, col.id);
                    return (
                      <td key={col.id} className={cn(table.td, 'p-1 text-center')}>
                        {p ? (
                          <Link
                            to="/integrity/pairs/$pairId"
                            params={{ pairId: p.id }}
                            className={cn(
                              'inline-flex h-8 min-w-12 items-center justify-center rounded-lg px-2 font-semibold tabular transition-opacity duration-[var(--dur-micro)] hover:opacity-80',
                              p.band === 'VERY_HIGH'
                                ? 'bg-primary text-primary-foreground'
                                : p.band === 'HIGH'
                                  ? 'bg-danger-soft text-danger'
                                  : 'bg-warning-soft text-warning',
                            )}
                            aria-label={`${row.fullName} and ${col.fullName}: ${p.score}%, ${BAND_LABEL[p.band]}`}
                          >
                            {p.score}
                          </Link>
                        ) : (
                          <span className="text-ink-faint">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

const SKIPPED = { SHORT: 'Too little own code', EMPTY: 'Empty (PDF only)' } as const;

function StudentsView({ run }: { run: IntegrityRunDetail }) {
  const top = new Map<string, number>();
  for (const p of run.pairs)
    for (const s of [p.a.id, p.b.id]) top.set(s, Math.max(top.get(s) ?? 0, p.score));
  const pairsOf = (id: string) => run.pairs.filter((p) => p.a.id === id || p.b.id === id).length;
  const rows = [...run.entries].sort(
    (x, y) => (top.get(y.student.id) ?? -1) - (top.get(x.student.id) ?? -1),
  );
  return (
    <Card solid className="p-3">
      <div className={table.frame}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>Student</th>
              <th className={cn(table.th, 'text-right')}>Own tokens</th>
              <th className={cn(table.th, 'text-right')}>Lines</th>
              <th className={cn(table.th, 'text-right')}>Pairs</th>
              <th className={table.th}>Highest match</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const best = top.get(e.student.id);
              return (
                <tr key={e.id} className={table.row}>
                  <td className={table.td}>
                    <StudentLine student={e.student} size="sm" />
                  </td>
                  <td className={cn(table.td, 'text-right')}>{e.tokens}</td>
                  <td className={cn(table.td, 'text-right')}>{e.lines}</td>
                  <td className={cn(table.td, 'text-right')}>
                    {e.skipped ? '—' : pairsOf(e.student.id)}
                  </td>
                  <td className={table.td}>
                    {e.skipped ? (
                      <Badge tone="neutral">Skipped: {SKIPPED[e.skipped].toLowerCase()}</Badge>
                    ) : best != null ? (
                      <ScoreMeter score={best} band={integrityBand(best)} />
                    ) : (
                      <span className={text.meta}>No shared code</span>
                    )}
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
