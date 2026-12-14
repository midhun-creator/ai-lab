import type { TeacherExamItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ChevronRight, Plus, Timer } from 'lucide-react';
import { examPhase, minutesLabel, PHASE_LOOK } from '@/components/exams/exam-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { examQueries } from '@/lib/exams';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/exams/')({
  component: ClassExams,
});

/** The class's online exams: drafts, scheduled, running and finished, newest first. */
function ClassExams() {
  const { courseId } = Route.useParams();
  const q = useQuery(examQueries.classExams(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(exams) => (
        <div className={layout.stack}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              Timed, proctored exams students take online. Publish one to schedule it.
            </p>
            <Button asChild size="sm">
              <Link to="/classes/$courseId/exams/new" params={{ courseId }}>
                <Plus aria-hidden /> New exam
              </Link>
            </Button>
          </div>
          {exams.length ? (
            <Card className="p-2">
              <ul>
                {exams.map((e) => (
                  <ExamRow key={e.id} courseId={courseId} e={e} />
                ))}
              </ul>
            </Card>
          ) : (
            <EmptyState
              icon={Timer}
              title="No exams yet"
              description="Write an exam, set its window and publish it to the class."
            />
          )}
        </div>
      )}
    </QueryView>
  );
}

function ExamRow({ courseId, e }: { courseId: string; e: TeacherExamItem }) {
  const phase = examPhase(e);
  const look = PHASE_LOOK[phase];
  return (
    <li className={surface.divider}>
      <Link
        to="/classes/$courseId/exams/$examId"
        params={{ courseId, examId: e.id }}
        className={cn(surface.row, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3')}
      >
        <IconTile icon={Timer} tone={phase === 'open' ? 'sage' : 'blue'} size="sm" />
        <span className="min-w-0 flex-1 basis-56">
          <span className={cn(text.bodyStrong, 'block truncate')}>{e.title}</span>
          <span className={text.meta}>
            {formatDateTime(e.opensAt)} · {minutesLabel(e.durationMinutes)} · {e.questionCount}{' '}
            questions · {e.totalMarks} marks
          </span>
        </span>
        {phase !== 'draft' && (
          <span className={cn(text.meta, 'tabular')}>
            {e.submitted}/{e.enrolled} submitted
            {e.needsReview > 0 && ` · ${e.needsReview} to mark`}
          </span>
        )}
        <Badge tone={look.tone}>{look.label}</Badge>
        <ChevronRight className="size-4 text-ink-faint" aria-hidden />
      </Link>
    </li>
  );
}
