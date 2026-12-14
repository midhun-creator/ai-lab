import type { ExperimentDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Code2,
  EyeOff,
  MessageSquareWarning,
  SearchCheck,
  ShieldCheck,
  SquareTerminal,
} from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { TutorOrb } from '@/components/tutor/orb';
import { useTutor } from '@/components/tutor/tutor-context';
import { LAB_LABEL } from '@/components/learning/labels';
import { DueChip } from '@/components/learning/due-chip';
import { LabStepper } from '@/components/learning/lab-stages';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/courses/$courseId/experiments/$experimentId')({
  component: ExperimentPage,
});

function ExperimentPage() {
  const { courseId, experimentId } = Route.useParams();
  const q = useQuery(studentQueries.experiment(experimentId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/courses/$courseId/experiments" params={{ courseId }}>
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> {q.data?.course.title ?? 'Course'} ·
              Experiments
            </BackLink>
          </Link>
        }
        title={q.data ? `Experiment ${q.data.number}` : 'Experiment'}
        subtitle={q.data?.title}
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-44 rounded-card" />
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(e) => <ExperimentBody e={e} />}
      </QueryView>
    </>
  );
}

type Tab = 'brief' | 'review';

function ExperimentBody({ e }: { e: ExperimentDetail }) {
  const tutor = useTutor();
  const [tab, setTab] = useState<Tab>(
    e.review.status === 'CORRECTION_REQUESTED' ? 'review' : 'brief',
  );
  const verified = e.review.status === 'VERIFIED';
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="p-6 sm:p-8 lg:col-span-12">
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <CourseTag course={e.course} link />
            <span className={text.meta}>{e.module.title}</span>
            <DueChip
              dueAt={e.dueAt}
              done={['SUBMITTED', 'IN_REVIEW', 'VERIFIED'].includes(e.review.status)}
            />
            <span className={text.meta}>{e.maxMarks} marks</span>
          </div>
          <div className="flex items-center gap-2">
            {verified ? (
              <span className="inline-flex h-11 items-center gap-2 rounded-full bg-success-soft px-5 font-semibold text-success">
                <ShieldCheck className="size-[18px]" aria-hidden /> {e.review.marks}/{e.maxMarks} ·
                Verified
              </span>
            ) : (
              <Button asChild>
                <Link to="/workspace/$experimentId" params={{ experimentId: e.id }}>
                  <SquareTerminal aria-hidden /> Open workspace
                </Link>
              </Button>
            )}
          </div>
        </div>
        <LabStepper code={e.code.status} status={e.review.status} experimentId={e.id} />
      </Card>

      <div className={cn('lg:col-span-8', layout.stack)}>
        <Segmented
          label="Experiment sections"
          value={tab}
          onChange={(v) => setTab(v as Tab)}
          options={[
            { value: 'brief', label: 'Brief' },
            { value: 'review', label: `Code review · ${e.review.versions.length}` },
          ]}
        />
        {tab === 'brief' ? <Brief e={e} /> : <CodeReview e={e} />}
      </div>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card tilt="right" className="overflow-hidden">
          <CardHeader
            action={
              <StatusBadge
                status={
                  !e.review.editable
                    ? LAB_LABEL[e.review.status]
                    : e.code.status === 'PASSED'
                      ? 'Ready to submit'
                      : e.code.status === 'NOT_STARTED'
                        ? 'Not started'
                        : 'In progress'
                }
              />
            }
          >
            <CardTitle>Your code</CardTitle>
            <CardDescription>
              {e.code.updatedAt
                ? `Saved ${formatRelative(e.code.updatedAt)}`
                : 'Starter code from your teacher'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="max-h-56 overflow-hidden rounded-tile bg-terminal p-4 font-mono text-sm leading-6 text-terminal-ink/90 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
              {e.code.code || '# Nothing written yet'}
            </pre>
            {!verified && (
              <Button asChild variant="outline" className="mt-4 w-full">
                <Link to="/workspace/$experimentId" params={{ experimentId: e.id }}>
                  <Code2 aria-hidden />{' '}
                  {!e.review.editable
                    ? 'View code'
                    : e.code.status === 'NOT_STARTED'
                      ? 'Start coding'
                      : 'Continue coding'}
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
        <Card className="flex gap-4 p-5">
          <TutorOrb size={44} track />
          <div className="min-w-0">
            <p className={text.bodyStrong}>Prepare for the viva</p>
            <p className={cn(text.caption, 'mt-0.5')}>
              Practise the questions your teacher may ask, or ask the tutor for a hint.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4">
              <Button variant="link" onClick={() => tutor.send('Practise the viva', e.id)}>
                Practise the viva
              </Button>
              <Button variant="link" onClick={() => tutor.send('Give me a hint', e.id)}>
                Get a hint
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line-soft py-5 first:pt-0 last:border-0 last:pb-0">
      <h3 className={text.overline}>{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Brief({ e }: { e: ExperimentDetail }) {
  return (
    <Card className="p-7">
      <Section title="Aim">
        <p className={cn(text.heading, 'font-medium leading-8')}>{e.aim}</p>
      </Section>
      <Section title="Theory">
        <p className={cn(text.body, 'leading-7')}>{e.theory}</p>
      </Section>
      <Section title="Algorithm">
        <ol className="space-y-2">
          {e.algorithm.split('\n').map((line, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-deep">
                {i + 1}
              </span>
              <span className={cn(text.body, 'pt-0.5')}>{line.replace(/^\d+\.\s*/, '')}</span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Expected output">
        <pre className="rounded-tile bg-shell/70 p-4 font-mono text-sm leading-6">
          {e.expectedOutput}
        </pre>
      </Section>
      <Section title="Test cases">
        <div className="grid gap-3 sm:grid-cols-2">
          {e.tests.map((t) => (
            <div key={t.position} className="rounded-tile border border-line-soft p-4">
              <p className={text.overline}>Test {t.position}</p>
              <p className={cn(text.meta, 'mt-2')}>Input</p>
              <pre className="mt-1 rounded-lg bg-shell/70 px-3 py-2 font-mono text-sm">
                {t.input || '(none)'}
              </pre>
              <p className={cn(text.meta, 'mt-2')}>Expected</p>
              <pre className="mt-1 rounded-lg bg-shell/70 px-3 py-2 font-mono text-sm">
                {t.expectedOutput}
              </pre>
            </div>
          ))}
        </div>
        {e.hiddenTestCount > 0 && (
          <p className={cn(text.caption, 'mt-3 flex items-center gap-2')}>
            <EyeOff className="size-4" aria-hidden /> {e.hiddenTestCount} hidden{' '}
            {e.hiddenTestCount === 1 ? 'test is' : 'tests are'} also checked when you submit.
          </p>
        )}
      </Section>
    </Card>
  );
}

/** What the student submitted, what the teacher said, and what happens next. */
function CodeReview({ e }: { e: ExperimentDetail }) {
  const r = e.review;
  const correction =
    r.status === 'CORRECTION_REQUESTED'
      ? r.reviews.find((x) => x.decision === 'CORRECTION')
      : undefined;
  const items = [
    ...r.versions.map((v) => ({ at: v.submittedAt, kind: 'version' as const, v })),
    ...r.reviews.map((x) => ({ at: x.createdAt, kind: 'review' as const, r: x })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (!items.length) {
    return (
      <EmptyState
        icon={SearchCheck}
        title="Nothing submitted yet"
        description="Once your code passes the visible tests, submit it from the workspace. Your teacher reviews it, then verifies it."
        action={
          <Button asChild>
            <Link to="/workspace/$experimentId" params={{ experimentId: e.id }}>
              <SquareTerminal aria-hidden /> Open workspace
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className={layout.stack}>
      {correction && (
        <div className="flex gap-4 rounded-card bg-danger-soft p-5">
          <IconTile icon={MessageSquareWarning} tone="clay" />
          <div className="min-w-0">
            <p className={cn(text.bodyStrong, 'text-danger')}>
              {correction.reviewer.fullName} asked for a correction
            </p>
            <p className={cn(text.body, 'mt-1')}>“{correction.comment}”</p>
            <p className={cn(text.meta, 'mt-2')}>
              On version {correction.versionNo} · {formatRelative(correction.createdAt)}. Fix your
              code in the workspace, run it, and submit it again.
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link to="/workspace/$experimentId" params={{ experimentId: e.id }}>
                <SquareTerminal aria-hidden /> Fix in the workspace
              </Link>
            </Button>
          </div>
        </div>
      )}
      <Card className="p-7">
        <div className="mb-6 flex items-center justify-between gap-3">
          <p className={text.title}>Version {r.versionNo}</p>
          <StatusBadge status={LAB_LABEL[r.status]} />
        </div>
        <ol className="relative space-y-6 before:absolute before:bottom-2 before:left-[19px] before:top-2 before:w-px before:bg-line-soft">
          {items.map((it, i) =>
            it.kind === 'version' ? (
              <li key={i} className="relative flex gap-4">
                <span className="relative z-10 grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  v{it.v.versionNo}
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <p className={text.bodyStrong}>You submitted version {it.v.versionNo}</p>
                  <p className={text.meta}>{formatDateTime(it.v.submittedAt)}</p>
                  <details className="group mt-3" open={it.v.versionNo === r.versionNo}>
                    <summary
                      className={cn(
                        text.meta,
                        'cursor-pointer font-medium text-ink hover:text-accent-deep',
                      )}
                    >
                      <span className="group-open:hidden">Show the code</span>
                      <span className="hidden group-open:inline">Hide the code</span>
                    </summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-tile bg-terminal p-4 font-mono text-sm leading-6 text-terminal-ink/90">
                      {it.v.code}
                    </pre>
                  </details>
                </div>
              </li>
            ) : (
              <li key={i} className="relative flex gap-4">
                <span
                  className={cn(
                    'relative z-10 grid size-10 shrink-0 place-items-center rounded-full',
                    it.r.decision === 'CORRECTION'
                      ? 'bg-danger-soft text-danger'
                      : it.r.decision === 'VERIFY'
                        ? 'bg-success-soft text-success'
                        : 'bg-shell text-ink-muted',
                  )}
                >
                  {it.r.decision === 'CORRECTION' ? (
                    <MessageSquareWarning className="size-4" aria-hidden />
                  ) : it.r.decision === 'VERIFY' ? (
                    <ShieldCheck className="size-4" aria-hidden />
                  ) : (
                    <SearchCheck className="size-4" aria-hidden />
                  )}
                </span>
                <div className={cn(surface.well, 'min-w-0 flex-1 p-4')}>
                  <p className={text.bodyStrong}>
                    {it.r.reviewer.fullName}{' '}
                    {it.r.decision === 'CORRECTION'
                      ? 'requested a correction'
                      : it.r.decision === 'VERIFY'
                        ? `verified it · ${it.r.marks ?? '—'}/${e.maxMarks}`
                        : 'commented'}
                  </p>
                  {it.r.comment && <p className={cn(text.body, 'mt-1')}>“{it.r.comment}”</p>}
                  <p className={cn(text.meta, 'mt-1')}>
                    On version {it.r.versionNo} · {formatDateTime(it.r.createdAt)}
                  </p>
                </div>
              </li>
            ),
          )}
        </ol>
        {(r.status === 'SUBMITTED' || r.status === 'IN_REVIEW') && (
          <p className={cn(text.caption, 'mt-6 border-t border-line-soft pt-5')}>
            Your teacher is reviewing version {r.versionNo}. You'll be notified when they verify it
            or ask for a change.
          </p>
        )}
      </Card>
    </div>
  );
}
