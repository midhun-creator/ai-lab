import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { LabBoard } from '@/components/learning/lab-board';
import { useCourse } from '@/components/learning/course-sections';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { studentQueries } from '@/lib/student';

/**
 * This course's experiments, from first line of code to verified code. The same board as the
 * Lab page, from the same query, narrowed to one course.
 */
export const Route = createFileRoute('/_app/courses/$courseId/_course/experiments')({
  component: ExperimentsSection,
});

function ExperimentsSection() {
  const c = useCourse();
  const q = useQuery({
    ...studentQueries.labs(),
    select: (labs) => labs.filter((l) => l.course.id === c.id),
  });
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
      {(labs) => (
        <LabBoard labs={labs} showCourse={false} emptyText="This course has no lab experiments." />
      )}
    </QueryView>
  );
}
