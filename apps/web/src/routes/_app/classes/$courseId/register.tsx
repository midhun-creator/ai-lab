import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ExportAttendanceDialog } from '@/components/teaching/export-attendance-dialog';
import { SessionDialog } from '@/components/teaching/session-dialog';
import { SessionBoard, useDayRange } from '@/components/teaching/session-list';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';

export const Route = createFileRoute('/_app/classes/$courseId/register')({
  component: ClassRegister,
});

/** This class's sessions: mark the ones that have started, correct earlier ones, add more. */
function ClassRegister() {
  const { courseId } = Route.useParams();
  const range = useDayRange(45, 14);
  const q = useQuery(teacherQueries.schedule(range.from, range.to));
  const c = useQuery(teacherQueries.class(courseId));
  return (
    <div className={layout.stack}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={text.caption}>
          Everyone starts as present; mark who was absent or late. The last six weeks and the next
          two.
        </p>
        <div className="flex flex-wrap gap-2">
          <ExportAttendanceDialog courseId={courseId} />
          {c.data?.role === 'TEACHER' && <SessionDialog courseId={courseId} />}
        </div>
      </div>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(s) => (
          <SessionBoard
            sessions={s.sessions.filter((x) => x.course.id === courseId)}
            canCancel={c.data?.role === 'TEACHER'}
          />
        )}
      </QueryView>
    </div>
  );
}
