import type { QuizListItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ChevronRight, ListTodo, Plus } from 'lucide-react';
import { marksLabel, quizPhase } from '@/components/quizzes/quiz-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { quizQueries } from '@/lib/quizzes';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/quizzes/')({
  component: ClassQuizzes,
});

/** The class's graded quizzes: drafts, published and released, newest first. */
function ClassQuizzes() {
  const { courseId } = Route.useParams();
  const q = useQuery(quizQueries.classQuizzes(courseId));
  const c = useQuery(teacherQueries.class(courseId));
  const canManage = c.data?.role === 'TEACHER';
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(quizzes) => (
        <div className={layout.stack}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              Untimed quizzes students answer once. Choice questions mark themselves; you mark short
              answers.
            </p>
            {canManage && (
              <Button asChild size="sm">
                <Link to="/classes/$courseId/quizzes/new" params={{ courseId }}>
                  <Plus aria-hidden /> New quiz
                </Link>
              </Button>
            )}
          </div>
          {quizzes.length ? (
            <Card className="p-2">
              <ul>
                {quizzes.map((x) => (
                  <QuizRow key={x.id} courseId={courseId} q={x} />
                ))}
              </ul>
            </Card>
          ) : (
            <EmptyState
              icon={ListTodo}
              title="No quizzes yet"
              description={
                canManage
                  ? 'Write a quiz, then publish it to the class.'
                  : 'The course teacher has not written any quizzes.'
              }
            />
          )}
        </div>
      )}
    </QueryView>
  );
}

function QuizRow({ courseId, q }: { courseId: string; q: QuizListItem }) {
  const phase = quizPhase(q);
  return (
    <li className={surface.divider}>
      <Link
        to="/classes/$courseId/quizzes/$quizId"
        params={{ courseId, quizId: q.id }}
        className={cn(surface.row, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3')}
      >
        <IconTile icon={ListTodo} tone={q.status === 'PUBLISHED' ? 'sage' : 'blue'} size="sm" />
        <span className="min-w-0 flex-1 basis-56">
          <span className={cn(text.bodyStrong, 'block truncate')}>{q.title}</span>
          <span className={text.meta}>
            {q.questions} questions · {marksLabel(q.totalMarks)}
            {q.closesAt ? ` · closes ${formatDateTime(q.closesAt)}` : ''}
          </span>
        </span>
        {q.status === 'PUBLISHED' && (
          <span className={cn(text.meta, 'tabular')}>
            {q.submitted}/{q.students} submitted
            {q.awaitingReview > 0 && ` · ${q.awaitingReview} to mark`}
          </span>
        )}
        <Badge tone={phase.tone}>{phase.label}</Badge>
        <ChevronRight className="size-4 text-ink-faint" aria-hidden />
      </Link>
    </li>
  );
}
