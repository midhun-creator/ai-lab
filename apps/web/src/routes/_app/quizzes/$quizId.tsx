import type { StudentQuiz } from '@ailab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, CircleCheck, CircleX, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { marksLabel, studentQuizLook } from '@/components/quizzes/quiz-meta';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { SaveIndicator } from '@/components/ui/save-indicator';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { quizApi, quizQueries } from '@/lib/quizzes';
import { useAutosave } from '@/lib/use-autosave';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/quizzes/$quizId')({
  component: QuizPage,
});

function QuizPage() {
  const { quizId } = Route.useParams();
  const q = useQuery(quizQueries.studentQuiz(quizId));
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/quizzes">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Quizzes
            </BackLink>
          </Link>
        }
        title={q.data?.title ?? 'Quiz'}
        subtitle={
          q.data
            ? `${q.data.questions} questions · ${marksLabel(q.data.totalMarks)}${q.data.closesAt ? ` · closes ${formatDateTime(q.data.closesAt)}` : ''}`
            : undefined
        }
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[560px] rounded-card" />}>
        {(quiz) =>
          quiz.state !== 'SUBMITTED' && quiz.open ? (
            <Answering key={quiz.id} quiz={quiz} />
          ) : (
            <Finished quiz={quiz} />
          )
        }
      </QueryView>
    </>
  );
}

type Answers = Record<string, { choice: number | null; text: string | null }>;

const toBody = (quiz: StudentQuiz, a: Answers) => ({
  answers: quiz.questionList.map((q) => ({
    questionId: q.id,
    choice: a[q.id]?.choice ?? null,
    text: a[q.id]?.text ?? null,
  })),
});

/**
 * Answering. Every change is saved to the server a moment later, so a refresh or a closed
 * tab loses nothing; submitting sends the final answers once and locks them.
 */
function Answering({ quiz }: { quiz: StudentQuiz }) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Answers>(() =>
    Object.fromEntries(quiz.answers.map((a) => [a.questionId, { choice: a.choice, text: a.text }])),
  );
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const save = useAutosave(answers, (a) => quizApi.save(quiz.id, toBody(quiz, a)), {
    enabled: !submitting,
    initialSavedAt: quiz.savedAt,
  });

  const unanswered = useMemo(
    () =>
      quiz.questionList.filter((q) =>
        q.type === 'CHOICE' ? answers[q.id]?.choice == null : !answers[q.id]?.text?.trim(),
      ).length,
    [answers, quiz.questionList],
  );

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    try {
      const done = await quizApi.submit(quiz.id, toBody(quiz, answers));
      qc.setQueryData(quizQueries.studentQuiz(quiz.id).queryKey, done);
      void qc.invalidateQueries({ queryKey: ['student', 'quizzes'] });
      void qc.invalidateQueries({ queryKey: ['student', 'submissions'] });
      toast.success('Quiz submitted', { description: 'Your teacher will release the results.' });
    } catch (e) {
      // Already submitted elsewhere (another tab, a retried click): show what was sent.
      if (e instanceof ApiError && e.status === 409) {
        toast.error(e.message);
        void qc.invalidateQueries({ queryKey: quizQueries.studentQuiz(quiz.id).queryKey });
      } else {
        toast.error(
          e instanceof ApiError ? e.message : "Couldn't submit. Your answers are saved; try again.",
        );
      }
      setSubmitting(false);
      setConfirm(false);
    }
  }

  return (
    <div className={layout.stack}>
      <Card className={cn(layout.pad, 'flex flex-wrap items-center gap-3')}>
        <CourseTag course={quiz.course} link />
        <Badge tone={studentQuizLook(quiz).tone}>{studentQuizLook(quiz).label}</Badge>
        <span className={text.meta}>One attempt. Answers save as you go.</span>
        <SaveIndicator state={save.state} savedAt={save.savedAt} className="ml-auto" />
      </Card>
      {quiz.instructions && (
        <p className={cn(text.body, 'whitespace-pre-wrap')}>{quiz.instructions}</p>
      )}
      {quiz.questionList.map((q) => (
        <Card key={q.id} className={cn(layout.pad, 'grid gap-4')}>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className={cn(text.bodyStrong, 'tabular')}>{q.position}.</span>
            <span className={cn(text.body, 'flex-1 whitespace-pre-wrap')} id={`p-${q.id}`}>
              {q.prompt}
            </span>
            <span className={cn(text.meta, 'tabular')}>{marksLabel(q.marks)}</span>
          </div>
          {q.type === 'CHOICE' ? (
            <div role="radiogroup" aria-labelledby={`p-${q.id}`} className="grid gap-2">
              {q.options.map((o, k) => {
                const on = answers[q.id]?.choice === k;
                return (
                  <label
                    key={k}
                    className={cn(
                      surface.well,
                      'flex cursor-pointer items-center gap-3 px-3 py-2.5',
                      on && 'ring-2 ring-accent',
                    )}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      checked={on}
                      disabled={submitting}
                      onChange={() =>
                        setAnswers((s) => ({ ...s, [q.id]: { choice: k, text: null } }))
                      }
                      className="size-4 accent-accent"
                    />
                    <span>
                      {String.fromCharCode(65 + k)}. {o}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <Textarea
              aria-labelledby={`p-${q.id}`}
              value={answers[q.id]?.text ?? ''}
              maxLength={10_000}
              disabled={submitting}
              placeholder="Your answer"
              onChange={(e) =>
                setAnswers((s) => ({ ...s, [q.id]: { choice: null, text: e.target.value } }))
              }
            />
          )}
        </Card>
      ))}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className={text.meta}>
          {unanswered
            ? `${unanswered} of ${quiz.questions} not answered`
            : 'Every question answered'}
        </span>
        <Button onClick={() => setConfirm(true)} disabled={submitting}>
          <Send aria-hidden /> Submit quiz
        </Button>
      </div>
      <Dialog open={confirm} onOpenChange={(o) => !submitting && setConfirm(o)}>
        <DialogContent
          title="Submit your answers?"
          description={
            unanswered
              ? `${unanswered} question${unanswered === 1 ? ' is' : 's are'} not answered and will score 0. You can't change answers after submitting.`
              : "You can't change answers after submitting."
          }
        >
          <DialogActions>
            <DialogClose asChild>
              <Button variant="outline" disabled={submitting}>
                Keep working
              </Button>
            </DialogClose>
            <Button onClick={submit} disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit'}
            </Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** After submitting (or after the quiz closed): what was sent, and marks once released. */
function Finished({ quiz }: { quiz: StudentQuiz }) {
  const look = studentQuizLook(quiz);
  const byQ = new Map(quiz.answers.map((a) => [a.questionId, a]));
  return (
    <div className={layout.stack}>
      <Card className={cn(layout.pad, 'flex flex-wrap items-center gap-4')}>
        <CourseTag course={quiz.course} link />
        <Badge tone={look.tone}>{look.label}</Badge>
        <p className={cn(text.caption, 'min-w-0 flex-1 basis-60')}>
          {quiz.state === 'SUBMITTED'
            ? quiz.released
              ? `Submitted ${formatDateTime(quiz.submittedAt!)}. Your results are below.`
              : `Submitted ${formatDateTime(quiz.submittedAt!)}. Results appear here when your teacher releases them.`
            : 'This quiz has closed. You did not submit it.'}
        </p>
        {quiz.released && quiz.score != null && (
          <span className={cn(text.heading, 'tabular')}>
            {quiz.score}
            <span className={text.caption}>/{quiz.totalMarks}</span>
          </span>
        )}
      </Card>
      {quiz.questionList.map((q) => {
        const a = byQ.get(q.id);
        return (
          <Card key={q.id} className={cn(layout.pad, 'grid gap-3')}>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className={cn(text.bodyStrong, 'tabular')}>{q.position}.</span>
              <span className={cn(text.body, 'flex-1 whitespace-pre-wrap')}>{q.prompt}</span>
              <span className={cn(text.meta, 'tabular')}>
                {quiz.released && a?.marks != null ? `${a.marks}/${q.marks}` : marksLabel(q.marks)}
              </span>
            </div>
            {q.type === 'CHOICE' ? (
              <ul className="grid gap-1">
                {q.options.map((o, k) => {
                  const picked = a?.choice === k;
                  const right = quiz.released && q.correctOption === k;
                  const wrong = quiz.released && picked && q.correctOption !== k;
                  return (
                    <li
                      key={k}
                      className={cn(
                        surface.well,
                        'flex items-center gap-2 px-3 py-2',
                        right && 'text-success',
                        wrong && 'text-danger',
                      )}
                    >
                      {right ? (
                        <CircleCheck className="size-4" aria-hidden />
                      ) : wrong ? (
                        <CircleX className="size-4" aria-hidden />
                      ) : (
                        <span className="size-4" aria-hidden />
                      )}
                      <span className="flex-1">
                        {String.fromCharCode(65 + k)}. {o}
                      </span>
                      {picked && <Badge tone="neutral">Your answer</Badge>}
                      {right && <span className="sr-only">Right answer</span>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={cn(surface.well, 'px-4 py-3')}>
                <p className={cn(text.body, 'whitespace-pre-wrap')}>
                  {a?.text?.trim() ? a.text : <span className="text-ink-muted">No answer</span>}
                </p>
              </div>
            )}
            {quiz.released && a?.feedback && (
              <p className={cn(text.body, 'whitespace-pre-wrap')}>
                <span className="font-semibold">Feedback: </span>
                {a.feedback}
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
