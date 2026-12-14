import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ExperimentForm } from '@/components/teaching/experiment-form';
import { Card } from '@/components/ui/card';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';

export const Route = createFileRoute('/_app/classes/$courseId/lab/new')({
  validateSearch: (s: Record<string, unknown>): { module?: string } =>
    typeof s.module === 'string' ? { module: s.module } : {},
  component: NewExperimentPage,
});

function NewExperimentPage() {
  const { courseId } = Route.useParams();
  const { module } = Route.useSearch();
  const q = useQuery(teacherQueries.content(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[640px] rounded-card" />}>
      {(c) =>
        c.canEdit ? (
          <ExperimentForm
            courseId={courseId}
            moduleId={module}
            modules={c.modules.map((m) => ({ id: m.id, title: `${m.position}. ${m.title}` }))}
          />
        ) : (
          <Card className="p-6">
            <p className={text.caption}>Only the course teacher can add experiments.</p>
          </Card>
        )
      }
    </QueryView>
  );
}
