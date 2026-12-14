import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/shell/page-header';
import { SessionBoard, useDayRange } from '@/components/teaching/session-list';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { teacherQueries } from '@/lib/teacher';

export const Route = createFileRoute('/_app/register/')({
  component: RegisterPage,
});

/** Attendance across all classes: what needs marking first, then what's coming and what's done. */
function RegisterPage() {
  const range = useDayRange(30, 7);
  const q = useQuery(teacherQueries.schedule(range.from, range.to));
  return (
    <>
      <PageHeader title="Register" subtitle="Take attendance for every course you teach" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(s) => <SessionBoard sessions={s.sessions} showCourse />}
      </QueryView>
    </>
  );
}
