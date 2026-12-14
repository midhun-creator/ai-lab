import type { ReviewLabDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, BadgeCheck, CornerUpLeft } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { CodeEditor } from '@/components/learning/code-editor';
import { CourseTag } from '@/components/learning/course-tag';
import { LAB_LABEL } from '@/components/learning/labels';
import {
  actionError,
  HistoryItem,
  StudentLine,
  useNextInQueue,
} from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { teacherQueries, useLabCorrection, useLabVerify } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/review/lab/$labId')({
  component: LabReviewPage,
});

const DECISION = { COMMENT: 'Comment', CORRECTION: 'Correction required', VERIFY: 'Verified' };

function LabReviewPage() {
  const { labId } = Route.useParams();
  const q = useQuery(teacherQueries.reviewLab(labId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/review" search={{ tab: 'lab' }}>
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Review
            </BackLink>
          </Link>
        }
        title={
          q.data ? `Experiment ${q.data.experiment.number}: ${q.data.experiment.title}` : 'Lab code'
        }
        subtitle={q.data ? `${q.data.student.fullName} · ${q.data.course.title}` : undefined}
      />
      <QueryView
        query={q}
        skeleton={
          <div className={cn('grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
            <Skeleton className="h-[420px] rounded-card lg:col-span-8" />
            <Skeleton className="h-72 rounded-card lg:col-span-4" />
          </div>
        }
      >
        {(l) => <Body key={`${l.id}:${l.versions.length}:${l.reviews.length}`} l={l} />}
      </QueryView>
    </>
  );
}

function Body({ l }: { l: ReviewLabDetail }) {
  const [versionNo, setVersionNo] = useState(l.versions.at(-1)!.versionNo);
  const v = l.versions.find((x) => x.versionNo === versionNo)!;
  const latest = versionNo === l.versions.at(-1)!.versionNo;
  return (
    <div className={cn('grid grid-cols-1 items-start lg:grid-cols-12', layout.gap)}>
      <div className={cn('lg:col-span-8', layout.stack)}>
        <Card className="p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <StudentLine student={l.student}>
              {' '}
              · Version {v.versionNo} · {formatDateTime(v.submittedAt)}
            </StudentLine>
            {l.versions.length > 1 && (
              <Segmented
                label="Version"
                value={String(versionNo)}
                onChange={(x) => setVersionNo(Number(x))}
                options={l.versions.map((x) => ({
                  value: String(x.versionNo),
                  label: `v${x.versionNo}`,
                }))}
              />
            )}
          </div>
          <CodeEditor
            value={v.code}
            onChange={() => undefined}
            readOnly
            label={`${l.student.fullName}'s code, version ${v.versionNo}`}
          />
          {latest && l.lastRun && l.lastRun.length > 0 && (
            <div className="mt-5">
              <p className={text.overline}>Last run</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {l.lastRun.map((t) => (
                  <li key={t.position}>
                    <StatusBadge status={t.passed ? 'Passed' : 'Failed'} />
                    <span className={cn(text.meta, 'ml-1.5')}>
                      Test {t.position}
                      {t.hidden && ' (hidden)'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <Card className="p-7">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <p className={text.overline}>Experiment</p>
            <CourseTag course={l.course} />
            <span className={text.meta}>{l.experiment.language}</span>
          </div>
          <p className={text.bodyStrong}>Aim</p>
          <p className="mt-1 whitespace-pre-wrap text-md">{l.experiment.aim}</p>
          {l.experiment.expectedOutput && (
            <>
              <p className={cn(text.bodyStrong, 'mt-5')}>Expected output</p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-shell p-4 font-mono text-sm">
                {l.experiment.expectedOutput}
              </pre>
            </>
          )}
        </Card>
      </div>
      <div className={cn('lg:col-span-4', layout.stack)}>
        <DecisionCard l={l} />
        {l.reviews.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-5">
                {l.reviews.map((r) => (
                  <HistoryItem
                    key={r.id}
                    status={DECISION[r.decision]}
                    who={r.reviewer.fullName}
                    at={r.createdAt}
                    versionNo={r.versionNo}
                    detail={r.marks != null ? `${r.marks} / ${l.experiment.maxMarks}` : undefined}
                    comment={r.comment}
                  />
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Verify with marks (course teacher), or send it back with what to fix. */
function DecisionCard({ l }: { l: ReviewLabDetail }) {
  const [marks, setMarks] = useState('');
  const [comment, setComment] = useState('');
  const verify = useLabVerify(l.id);
  const correct = useLabCorrection(l.id);
  const next = useNextInQueue();
  const busy = verify.isPending || correct.isPending;
  const max = l.experiment.maxMarks;

  if (l.status === 'VERIFIED' || l.status === 'CORRECTION_REQUESTED') {
    return (
      <Card className="p-6">
        <StatusBadge status={LAB_LABEL[l.status]} />
        <p className={cn(text.caption, 'mt-3')}>
          {l.status === 'VERIFIED'
            ? `Verified with ${l.marks} / ${max} marks. The code is locked.`
            : 'Back with the student for a correction. It returns to your queue when they submit again.'}
        </p>
      </Card>
    );
  }

  const n = Number(marks);
  const marksError =
    marks.trim() === ''
      ? null
      : !Number.isInteger(n) || n < 0 || n > max
        ? `Enter a whole mark from 0 to ${max}.`
        : null;
  const done = (label: string) => () => void next('LAB', l.id, l.experiment.id, label);
  const fail = (e: unknown) => toast.error(actionError(e));

  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className={text.heading}>Code review</p>
        <StatusBadge status={LAB_LABEL[l.status]} />
      </div>
      <div className="grid gap-5">
        <FormField
          id="comment"
          label="Comment"
          hint="Needed when you ask for a correction; optional when verifying."
        >
          <Textarea
            id="comment"
            rows={5}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="What to fix, or a note for the student"
          />
        </FormField>
        {l.canVerify && (
          <FormField id="marks" label={`Marks out of ${max}`} error={marksError ?? undefined}>
            <Input
              id="marks"
              type="number"
              inputMode="numeric"
              min={0}
              max={max}
              step={1}
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              aria-invalid={!!marksError}
              aria-describedby={marksError ? 'marks-error' : undefined}
              className="text-xl font-semibold tabular"
            />
          </FormField>
        )}
        <div className="flex flex-wrap gap-3">
          {l.canVerify && (
            <Button
              disabled={busy || marks.trim() === '' || !!marksError}
              onClick={() =>
                verify.mutate(
                  { marks: n, comment },
                  { onSuccess: done('Code verified'), onError: fail },
                )
              }
            >
              <BadgeCheck aria-hidden /> {verify.isPending ? 'Verifying…' : 'Verify'}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={busy || !comment.trim()}
            onClick={() =>
              correct.mutate(
                { comment },
                { onSuccess: done('Correction requested'), onError: fail },
              )
            }
          >
            <CornerUpLeft aria-hidden /> {correct.isPending ? 'Sending…' : 'Request correction'}
          </Button>
        </div>
        {!l.canVerify && (
          <p className={text.meta}>Only the course teacher can verify and award marks.</p>
        )}
      </div>
    </Card>
  );
}
