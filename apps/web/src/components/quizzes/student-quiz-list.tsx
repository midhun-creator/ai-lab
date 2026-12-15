import type { StudentQuizItem } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ListTodo } from 'lucide-react';
import { CourseTag } from '@/components/learning/course-tag';
import { marksLabel, studentQuizLook } from '@/components/quizzes/quiz-meta';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** A student's quizzes, to do first; each opens its answering or result page. */
export function StudentQuizList({
  quizzes,
  showCourse = true,
}: {
  quizzes: StudentQuizItem[];
  showCourse?: boolean;
}) {
  if (!quizzes.length)
    return (
      <Card className="p-3">
        <EmptyState
          icon={ListTodo}
          description="No quizzes yet. When your teacher publishes one, it appears here and you get a notification."
        />
      </Card>
    );
  const rank = (q: StudentQuizItem) =>
    q.state !== 'SUBMITTED' && q.open ? 0 : q.state === 'SUBMITTED' ? 1 : 2;
  const sorted = [...quizzes].sort((a, b) => rank(a) - rank(b));
  return (
    <Card className="p-2">
      <ul>
        {sorted.map((q) => {
          const look = studentQuizLook(q);
          return (
            <li key={q.id} className={surface.divider}>
              <Link
                to="/quizzes/$quizId"
                params={{ quizId: q.id }}
                className={cn(surface.row, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3')}
              >
                <IconTile icon={ListTodo} tone={rank(q) === 0 ? 'sage' : 'blue'} size="sm" />
                <span className="min-w-0 flex-1 basis-56">
                  <span className={cn(text.bodyStrong, 'block truncate')}>{q.title}</span>
                  <span className={text.meta}>
                    {q.questions} questions · {marksLabel(q.totalMarks)}
                    {q.closesAt ? ` · closes ${formatDateTime(q.closesAt)}` : ''}
                  </span>
                </span>
                {showCourse && <CourseTag course={q.course} />}
                {q.released && q.score != null && (
                  <span className={cn(text.bodyStrong, 'tabular')}>
                    {q.score}/{q.totalMarks}
                  </span>
                )}
                <Badge tone={look.tone}>{look.label}</Badge>
                <ChevronRight className="size-4 text-ink-faint" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
