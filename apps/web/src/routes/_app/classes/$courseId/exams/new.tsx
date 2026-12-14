import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { ExamBuilder } from '@/components/exams/exam-builder';
import { componentsFor } from '@/components/exams/exam-meta';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout } from '@/design/system';
import { useCreateExam } from '@/lib/exams';
import { teacherQueries } from '@/lib/teacher';

export const Route = createFileRoute('/_app/classes/$courseId/exams/new')({
  component: NewExam,
});

/** Write a new exam; it is saved as a draft and opens on its own page. */
function NewExam() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.class(courseId));
  const create = useCreateExam(courseId);
  const navigate = useNavigate();
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/exams" params={{ courseId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Exams
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(c) => (
          <ExamBuilder
            components={componentsFor(c.course.kind)}
            saving={create.isPending}
            onSave={(draft) =>
              create.mutateAsync(draft).then((exam) => {
                toast.success('Exam saved as a draft');
                void navigate({
                  to: '/classes/$courseId/exams/$examId',
                  params: { courseId, examId: exam.id },
                  search: { view: 'paper' },
                });
              })
            }
          />
        )}
      </QueryView>
    </div>
  );
}
