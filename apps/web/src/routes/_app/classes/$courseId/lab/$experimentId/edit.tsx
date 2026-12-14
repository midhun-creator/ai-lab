import { useQueries } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ExperimentForm } from '@/components/teaching/experiment-form';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';

export const Route = createFileRoute('/_app/classes/$courseId/lab/$experimentId/edit')({
  validateSearch: (s: Record<string, unknown>): { module?: string } =>
    typeof s.module === 'string' ? { module: s.module } : {},
  component: EditExperimentPage,
});

/** The experiment form, filled in, for changing an experiment the class already has. */
function EditExperimentPage() {
  const { courseId, experimentId } = Route.useParams();
  const { module } = Route.useSearch();
  const [content, exp] = useQueries({
    queries: [teacherQueries.content(courseId), teacherQueries.experiment(experimentId)],
  });
  if (content.error || exp.error) {
    return (
      <Card className="p-6">
        <p className={text.caption}>This experiment couldn't be opened.</p>
      </Card>
    );
  }
  if (!content.data || !exp.data) return <Skeleton className="h-[640px] rounded-card" />;
  if (!content.data.canEdit) {
    return (
      <Card className="p-6">
        <p className={text.caption}>Only the course teacher can change experiments.</p>
      </Card>
    );
  }
  return (
    <div>
      <p className={text.overline}>Editing experiment {exp.data.number}</p>
      <div className="mt-4">
        <ExperimentForm
          key={exp.data.id}
          courseId={courseId}
          moduleId={module}
          editing={exp.data}
          modules={content.data.modules.map((m) => ({
            id: m.id,
            title: `${m.position}. ${m.title}`,
          }))}
        />
      </div>
    </div>
  );
}
