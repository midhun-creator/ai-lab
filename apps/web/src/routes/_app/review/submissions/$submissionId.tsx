import type { ReviewSubmissionDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, CircleAlert, CornerUpLeft, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { PdfViewer } from '@/components/files/pdf-viewer';
import { CourseTag } from '@/components/learning/course-tag';
import { Markdown } from '@/components/learning/markdown';
import { ReleaseButton } from '@/components/review/release-button';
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
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { teacherQueries, useGradeSubmission, useReturnSubmission } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/review/submissions/$submissionId')({
  component: SubmissionReviewPage,
});

const STATUS: Record<ReviewSubmissionDetail['status'], string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  GRADING: 'Under review',
  GRADED: 'Graded',
  RELEASED: 'Graded',
  RETURNED: 'Returned',
};

function SubmissionReviewPage() {
  const { submissionId } = Route.useParams();
  const q = useQuery(teacherQueries.reviewSubmission(submissionId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/review">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Review
            </BackLink>
          </Link>
        }
        title={q.data?.assignment.title ?? 'Submission'}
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
        {(s) => <Body key={`${s.id}:${s.versions.length}:${s.reviews.length}`} s={s} />}
      </QueryView>
    </>
  );
}

function Body({ s }: { s: ReviewSubmissionDetail }) {
  const [versionNo, setVersionNo] = useState(s.versions.at(-1)!.versionNo);
  const v = s.versions.find((x) => x.versionNo === versionNo)!;
  return (
    <div className={cn('grid grid-cols-1 items-start lg:grid-cols-12', layout.gap)}>
      <div className={cn('lg:col-span-8', layout.stack)}>
        <Card className="p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <StudentLine student={s.student}>
              {' '}
              · Submitted {formatDateTime(v.submittedAt)}
              {v.late && <span className="font-medium text-warning"> · late</span>}
            </StudentLine>
            {s.versions.length > 1 && (
              <Segmented
                label="Version"
                value={String(versionNo)}
                onChange={(x) => setVersionNo(Number(x))}
                options={s.versions.map((x) => ({
                  value: String(x.versionNo),
                  label: `v${x.versionNo}`,
                }))}
              />
            )}
          </div>
          {v.file && <PdfViewer file={v.file} title="Student's submission" />}
          {v.textBody && (
            <p className={cn('whitespace-pre-wrap text-lg leading-8', v.file && 'mt-5')}>
              {v.textBody}
            </p>
          )}
        </Card>
        <Card className="p-7">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <p className={text.overline}>Questions</p>
            <CourseTag course={s.course} />
          </div>
          {s.assignment.instructions && <Markdown source={s.assignment.instructions} />}
          {s.assignment.questionFile && (
            <PdfViewer
              file={s.assignment.questionFile}
              title="Question paper"
              height="medium"
              className="mt-4"
            />
          )}
        </Card>
      </div>
      <div className={cn('lg:col-span-4', layout.stack)}>
        <GradeCard s={s} />
        {s.reviews.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-5">
                {s.reviews.map((r) => (
                  <HistoryItem
                    key={r.id}
                    status={
                      r.action === 'RETURN' ? 'Returned' : r.releasedAt ? 'Graded' : 'Not released'
                    }
                    who={r.reviewer.fullName}
                    at={r.createdAt}
                    versionNo={r.versionNo}
                    detail={r.score != null ? `${r.score} / ${s.assignment.maxMarks}` : undefined}
                    comment={r.feedback}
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

function GradeCard({ s }: { s: ReviewSubmissionDetail }) {
  const last = s.reviews.find((r) => r.action === 'GRADE');
  const [score, setScore] = useState(last?.score != null ? String(last.score) : '');
  const [feedback, setFeedback] = useState(last?.feedback ?? '');
  const grade = useGradeSubmission(s.id);
  const next = useNextInQueue();
  const max = s.assignment.maxMarks;

  const n = Number(score);
  const scoreError =
    score.trim() === ''
      ? null
      : !Number.isFinite(n) || n < 0 || n > max
        ? `Enter a mark from 0 to ${max}.`
        : !Number.isInteger(n * 2)
          ? 'Use whole or half marks.'
          : null;
  const ready = score.trim() !== '' && !scoreError;

  const save = (release: boolean) =>
    grade.mutate(
      { score: n, feedback, release },
      {
        onSuccess: () =>
          void next(
            'ASSIGNMENT',
            s.id,
            s.assignment.id,
            release ? 'Graded and released' : 'Grade saved, not released yet',
          ),
        onError: (e) => toast.error(actionError(e)),
      },
    );

  if (s.status === 'RETURNED') {
    return (
      <Card className="p-6">
        <StatusBadge status="Returned" />
        <p className={cn(text.caption, 'mt-3')}>
          This is back with the student for changes. It returns to your queue when they submit
          again.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className={text.heading}>Grade</p>
        <StatusBadge status={s.status === 'GRADED' ? 'Not released' : STATUS[s.status]} />
      </div>
      {s.status === 'GRADED' && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-shell px-4 py-3">
          <p className={text.caption}>
            Graded {last?.score} / {max}. The student can't see it yet.
          </p>
          {s.canRelease && (
            <ReleaseButton ids={[s.id]} title={s.assignment.title} label="Release now" />
          )}
        </div>
      )}
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) save(s.canRelease);
        }}
      >
        <FormField id="score" label={`Marks out of ${max}`} error={scoreError ?? undefined}>
          <Input
            id="score"
            inputMode="decimal"
            type="number"
            min={0}
            max={max}
            step={0.5}
            value={score}
            onChange={(e) => setScore(e.target.value)}
            aria-invalid={!!scoreError}
            aria-describedby={scoreError ? 'score-error' : undefined}
            className="text-xl font-semibold tabular"
            autoFocus
          />
        </FormField>
        <FormField id="feedback" label="Feedback" hint="The student sees this with the grade.">
          <Textarea
            id="feedback"
            rows={5}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What went well, what to improve"
          />
        </FormField>
        <div className="flex flex-wrap gap-3">
          {s.canRelease ? (
            <>
              <Button type="submit" disabled={!ready || grade.isPending}>
                <Send aria-hidden /> {grade.isPending ? 'Saving…' : 'Grade and release'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!ready || grade.isPending}
                onClick={() => save(false)}
              >
                Save without releasing
              </Button>
            </>
          ) : (
            <Button type="button" disabled={!ready || grade.isPending} onClick={() => save(false)}>
              {grade.isPending ? 'Saving…' : 'Save grade'}
            </Button>
          )}
        </div>
      </form>
      {s.status !== 'RELEASED' && (
        <div className="mt-6 border-t border-line-soft pt-5">
          <ReturnDialog s={s} />
        </div>
      )}
      {s.status === 'RELEASED' && (
        <p className={cn(text.meta, 'mt-5 flex items-center gap-2')}>
          <CircleAlert className="size-4" aria-hidden /> Already released. Saving changes the
          student's grade.
        </p>
      )}
    </Card>
  );
}

/** Send the work back with a reason; the student can submit again. */
function ReturnDialog({ s }: { s: ReviewSubmissionDetail }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const ret = useReturnSubmission(s.id);
  const next = useNextInQueue();
  return (
    <Dialog open={open} onOpenChange={(o) => !ret.isPending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="-ml-3">
          <CornerUpLeft aria-hidden /> Return for changes
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Return for changes?"
        description={`${s.student.fullName} will see your note and can submit again, even with no attempts left.`}
      >
        <FormField id="return-reason" label="What should they change?">
          <Textarea
            id="return-reason"
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
        </FormField>
        <DialogActions>
          <DialogClose asChild>
            <Button variant="outline" disabled={ret.isPending}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            disabled={!reason.trim() || ret.isPending}
            onClick={() =>
              ret.mutate(
                { feedback: reason },
                {
                  onSuccess: () => {
                    setOpen(false);
                    void next('ASSIGNMENT', s.id, s.assignment.id, 'Returned to the student');
                  },
                  onError: (e) => toast.error(actionError(e)),
                },
              )
            }
          >
            <CornerUpLeft aria-hidden /> {ret.isPending ? 'Returning…' : 'Return'}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
