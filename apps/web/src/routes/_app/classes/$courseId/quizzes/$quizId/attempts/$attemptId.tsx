import type { QuizAttemptReview } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, CircleCheck, CircleX } from 'lucide-react';
import { useState } from 'react';
import { GRADING_LOOK, marksLabel } from '@/components/quizzes/quiz-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { quizQueries, useGradeQuizAttempt } from '@/lib/quizzes';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/quizzes/$quizId/attempts/$attemptId')(
  {
    component: AttemptPage,
  },
);

function AttemptPage() {
  const { courseId, quizId, attemptId } = Route.useParams();
  const q = useQuery(quizQueries.attempt(attemptId));
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/quizzes/$quizId" params={{ courseId, quizId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Quiz
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(a) => <Review key={`${a.id}:${a.score}`} a={a} />}
      </QueryView>
    </div>
  );
}

type Draft = Record<string, { marks: string; feedback: string }>;

/**
 * One student's answers. Choice answers arrive marked; the teacher marks short answers (and
 * may override a choice mark), with feedback, then saves once.
 */
function Review({ a }: { a: QuizAttemptReview }) {
  const look = GRADING_LOOK[a.grading];
  const grade = useGradeQuizAttempt(a.id);
  const [draft, setDraft] = useState<Draft>(() =>
    Object.fromEntries(
      a.answers.map((x) => {
        const m = x.awardedMarks ?? x.autoMarks;
        return [x.question.id, { marks: m == null ? '' : String(m), feedback: x.feedback }];
      }),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const changed = a.answers.filter((x) => {
    const d = draft[x.question.id]!;
    const m = x.awardedMarks ?? x.autoMarks;
    return d.marks !== (m == null ? '' : String(m)) || d.feedback !== x.feedback;
  });

  async function save() {
    const local: Record<string, string> = {};
    const grades = changed.map((x) => {
      const d = draft[x.question.id]!;
      const n = Number(d.marks);
      if (d.marks.trim() === '' || !Number.isFinite(n) || n < 0 || n > x.question.marks)
        local[x.question.id] = `Enter 0 to ${x.question.marks}.`;
      return { questionId: x.question.id, marks: n, feedback: d.feedback };
    });
    setErrors(local);
    if (Object.keys(local).length) return;
    try {
      await grade.mutateAsync({ grades });
      toast.success('Marks saved');
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.length) {
        setErrors(
          Object.fromEntries(
            e.fieldErrors.map((f) => {
              const i = Number(f.path.split('.')[1]);
              return [grades[i]?.questionId ?? f.path, f.message];
            }),
          ),
        );
      }
      toast.error(e instanceof ApiError ? e.message : "Couldn't save the marks. Try again.");
    }
  }

  const unmarked = a.answers.filter(
    (x) => x.question.type === 'SHORT' && x.text?.trim() && x.awardedMarks == null,
  ).length;

  return (
    <>
      <Card className={cn(layout.pad, 'flex flex-wrap items-center gap-4')}>
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={text.heading}>{a.student.fullName}</h2>
            <Badge tone={look.tone}>{look.label}</Badge>
          </div>
          <p className={cn(text.meta, 'mt-1')}>
            {a.student.registrationNo ? `${a.student.registrationNo} · ` : ''}
            {a.quiz.title}
            {a.submittedAt ? ` · submitted ${formatDateTime(a.submittedAt)}` : ''}
          </p>
        </div>
        <span className={cn(text.heading, 'tabular')}>
          {a.score ?? '—'}
          <span className={text.caption}>/{a.quiz.totalMarks}</span>
        </span>
      </Card>
      {unmarked > 0 && (
        <p className={text.caption}>
          {unmarked} short answer{unmarked === 1 ? '' : 's'} to mark.
        </p>
      )}

      {a.answers.map((x) => {
        const q = x.question;
        const d = draft[q.id]!;
        const id = `g-${q.id}`;
        const answered = q.type === 'CHOICE' ? x.choice != null : !!x.text?.trim();
        return (
          <Card key={q.id} className={cn(layout.pad, 'grid gap-4')}>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className={cn(text.bodyStrong, 'tabular')}>{q.position}.</span>
              <span className={cn(text.body, 'flex-1 whitespace-pre-wrap')}>{q.prompt}</span>
              <span className={cn(text.meta, 'tabular')}>{marksLabel(q.marks)}</span>
            </div>
            {q.type === 'CHOICE' ? (
              <ul className="grid gap-1">
                {q.options.map((o, k) => {
                  const picked = x.choice === k;
                  const right = q.correctOption === k;
                  return (
                    <li
                      key={k}
                      className={cn(
                        surface.well,
                        'flex items-center gap-2 px-3 py-2',
                        right && 'text-success',
                        picked && !right && 'text-danger',
                      )}
                    >
                      {right ? (
                        <CircleCheck className="size-4" aria-hidden />
                      ) : picked ? (
                        <CircleX className="size-4" aria-hidden />
                      ) : (
                        <span className="size-4" aria-hidden />
                      )}
                      <span className="flex-1">
                        {String.fromCharCode(65 + k)}. {o}
                      </span>
                      {picked && <Badge tone={right ? 'success' : 'danger'}>Their answer</Badge>}
                      {right && <span className="sr-only">Right answer</span>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={cn(surface.well, 'px-4 py-3')}>
                <p className={cn(text.body, 'whitespace-pre-wrap')}>
                  {answered ? x.text : <span className="text-ink-muted">No answer</span>}
                </p>
              </div>
            )}
            {!answered && (
              <p className={text.meta}>Not answered: scores 0 unless you give marks.</p>
            )}
            <div className="grid items-start gap-4 sm:grid-cols-[8rem_1fr]">
              <FormField id={`${id}-m`} label="Marks" error={errors[q.id]}>
                <Input
                  id={`${id}-m`}
                  type="number"
                  min={0}
                  max={q.marks}
                  step={0.5}
                  value={d.marks}
                  aria-invalid={!!errors[q.id]}
                  onChange={(e) =>
                    setDraft((s) => ({ ...s, [q.id]: { ...d, marks: e.target.value } }))
                  }
                />
              </FormField>
              <FormField id={`${id}-f`} label="Feedback" hint="Shown to the student after release.">
                <Textarea
                  id={`${id}-f`}
                  value={d.feedback}
                  maxLength={5000}
                  className="min-h-20"
                  onChange={(e) =>
                    setDraft((s) => ({ ...s, [q.id]: { ...d, feedback: e.target.value } }))
                  }
                />
              </FormField>
            </div>
          </Card>
        );
      })}

      <div className="flex items-center justify-end gap-3">
        {a.quiz.resultsReleasedAt && (
          <span className={text.meta}>Results are released: changes show to the student.</span>
        )}
        <Button onClick={save} disabled={grade.isPending || changed.length === 0}>
          {grade.isPending ? 'Saving…' : 'Save marks'}
        </Button>
      </div>
    </>
  );
}
