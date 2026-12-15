import type { QuizAttemptRow, TeacherQuiz } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, CircleCheck, EyeOff, Pencil, Send, Trash2, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { GRADING_LOOK, marksLabel, quizPhase } from '@/components/quizzes/quiz-meta';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, table, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { quizQueries, useDeleteQuiz, useQuizAction } from '@/lib/quizzes';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/quizzes/$quizId/')({
  component: QuizPage,
});

function QuizPage() {
  const { courseId, quizId } = Route.useParams();
  const q = useQuery(quizQueries.quiz(quizId));
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/quizzes" params={{ courseId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Quizzes
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(quiz) => (
          <>
            <Header quiz={quiz} courseId={courseId} />
            {quiz.status === 'PUBLISHED' && <Attempts quiz={quiz} courseId={courseId} />}
            <Questions quiz={quiz} />
          </>
        )}
      </QueryView>
    </div>
  );
}

function Header({ quiz, courseId }: { quiz: TeacherQuiz; courseId: string }) {
  const phase = quizPhase(quiz);
  const act = useQuizAction(quiz.id);
  const del = useDeleteQuiz();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<'delete' | 'release' | null>(null);
  const run = (a: 'publish' | 'unpublish', done: string) =>
    act.mutate(a, {
      onSuccess: () => toast.success(done),
      onError: (e) => toast.error(actionError(e)),
    });
  return (
    <Card className={cn(layout.pad, 'grid gap-4')}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={text.heading}>{quiz.title}</h2>
            <Badge tone={phase.tone}>{phase.label}</Badge>
          </div>
          <p className={cn(text.meta, 'mt-1')}>
            {quiz.questions} questions · {marksLabel(quiz.totalMarks)}
            {quiz.closesAt ? ` · closes ${formatDateTime(quiz.closesAt)}` : ' · no closing time'}
          </p>
        </div>
        {quiz.canManage && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link
                to="/classes/$courseId/quizzes/$quizId/edit"
                params={{ courseId, quizId: quiz.id }}
              >
                <Pencil aria-hidden /> Edit
              </Link>
            </Button>
            {quiz.status === 'DRAFT' ? (
              <>
                <Button
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => run('publish', 'Published to the class')}
                >
                  <Send aria-hidden /> Publish
                </Button>
                <Button variant="danger" size="sm" onClick={() => setConfirm('delete')}>
                  <Trash2 aria-hidden /> Delete
                </Button>
              </>
            ) : (
              <>
                {!quiz.locked && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={act.isPending}
                    onClick={() => run('unpublish', 'Hidden from students')}
                  >
                    <EyeOff aria-hidden /> Unpublish
                  </Button>
                )}
                {!quiz.resultsReleasedAt && (
                  <Button
                    size="sm"
                    disabled={act.isPending || quiz.submitted === 0 || quiz.awaitingReview > 0}
                    title={
                      quiz.awaitingReview > 0
                        ? 'Mark every short answer first'
                        : quiz.submitted === 0
                          ? 'Nobody has submitted yet'
                          : undefined
                    }
                    onClick={() => setConfirm('release')}
                  >
                    <CircleCheck aria-hidden /> Release results
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {quiz.instructions && (
        <p className={cn(text.body, 'whitespace-pre-wrap')}>{quiz.instructions}</p>
      )}
      {quiz.status === 'PUBLISHED' && quiz.locked && !quiz.resultsReleasedAt && (
        <p className={text.meta}>
          Students have started, so questions are locked and the quiz can't be hidden.
          {quiz.awaitingReview > 0 &&
            ` ${quiz.awaitingReview} short-answer submission(s) to mark before release.`}
        </p>
      )}
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this draft?"
        description="The quiz and its questions are removed. This can't be undone."
        confirm="Delete quiz"
        done="Quiz deleted"
        onConfirm={() =>
          del
            .mutateAsync(quiz.id)
            .then(() => navigate({ to: '/classes/$courseId/quizzes', params: { courseId } }))
        }
      />
      <ConfirmDialog
        open={confirm === 'release'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Release results?"
        description={`${quiz.submitted} student(s) will see their marks, the right answers and your feedback. A later submission shows once it is marked.`}
        confirm="Release"
        done="Results released"
        onConfirm={() => act.mutateAsync('release')}
      />
    </Card>
  );
}

function Attempts({ quiz, courseId }: { quiz: TeacherQuiz; courseId: string }) {
  const q = useQuery(quizQueries.attempts(quiz.id));
  return (
    <Card className={cn(layout.pad, 'grid gap-4')}>
      <h3 className={text.rowTitle}>
        Submissions{' '}
        <span className={cn(text.caption, 'tabular')}>
          · {quiz.submitted}/{quiz.students}
        </span>
      </h3>
      <QueryView query={q} skeleton={<Skeleton className="h-40 rounded-tile" />}>
        {(rows) =>
          rows.length ? (
            <div className={table.frame}>
              <table className={table.table}>
                <thead>
                  <tr>
                    <th className={table.th}>Student</th>
                    <th className={table.th}>Status</th>
                    <th className={table.th}>Submitted</th>
                    <th className={cn(table.th, 'text-right')}>Score</th>
                    <th className={table.th}>
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <AttemptRow key={r.student.id} r={r} quiz={quiz} courseId={courseId} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={UsersRound} description="No students are enrolled in this course." />
          )
        }
      </QueryView>
    </Card>
  );
}

function AttemptRow({
  r,
  quiz,
  courseId,
}: {
  r: QuizAttemptRow;
  quiz: TeacherQuiz;
  courseId: string;
}) {
  const look = GRADING_LOOK[r.grading];
  const submitted = r.grading === 'AWAITING_REVIEW' || r.grading === 'GRADED';
  return (
    <tr className={table.row}>
      <td className={table.td}>
        <span className="font-medium">{r.student.fullName}</span>
        {r.student.registrationNo && (
          <span className={cn(text.meta, 'ml-2')}>{r.student.registrationNo}</span>
        )}
      </td>
      <td className={table.td}>
        <Badge tone={look.tone}>{look.label}</Badge>
      </td>
      <td className={table.td}>{r.submittedAt ? formatDateTime(r.submittedAt) : '—'}</td>
      <td className={cn(table.td, 'text-right')}>
        {r.score != null ? `${r.score}/${quiz.totalMarks}` : '—'}
      </td>
      <td className={cn(table.td, 'text-right')}>
        {submitted && r.attemptId && (
          <Button asChild variant="ghost" size="sm">
            <Link
              to="/classes/$courseId/quizzes/$quizId/attempts/$attemptId"
              params={{ courseId, quizId: quiz.id, attemptId: r.attemptId }}
            >
              {r.grading === 'AWAITING_REVIEW' ? 'Mark' : 'View'}
            </Link>
          </Button>
        )}
      </td>
    </tr>
  );
}

function Questions({ quiz }: { quiz: TeacherQuiz }) {
  if (!quiz.questionList.length)
    return (
      <EmptyState
        icon={Pencil}
        title="No questions yet"
        description="Add at least one question before publishing."
      />
    );
  return (
    <Card className={cn(layout.pad, 'grid gap-5')}>
      <h3 className={text.rowTitle}>Questions</h3>
      <ol className="grid gap-5">
        {quiz.questionList.map((x) => (
          <li key={x.id} className="grid gap-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className={cn(text.bodyStrong, 'tabular')}>{x.position}.</span>
              <span className={cn(text.body, 'flex-1 whitespace-pre-wrap')}>{x.prompt}</span>
              <Badge tone="neutral">
                {x.type === 'CHOICE' ? 'Multiple choice' : 'Short answer'}
              </Badge>
              <span className={cn(text.meta, 'tabular')}>{marksLabel(x.marks)}</span>
            </div>
            {x.type === 'CHOICE' && (
              <ul className="grid gap-1 pl-6">
                {x.options.map((o, k) => (
                  <li
                    key={k}
                    className={cn(text.body, k === x.correctOption && 'font-semibold text-success')}
                  >
                    {String.fromCharCode(65 + k)}. {o}
                    {k === x.correctOption && <span className="sr-only"> (right answer)</span>}
                    {k === x.correctOption && (
                      <CircleCheck className="ml-1 inline size-4" aria-hidden />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
