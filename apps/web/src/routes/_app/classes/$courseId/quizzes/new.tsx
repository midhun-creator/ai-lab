import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { QuizEditor } from '@/components/quizzes/quiz-editor';
import { BackLink } from '@/components/ui/query-view';
import { toast } from '@/components/ui/toast';
import { layout } from '@/design/system';
import { useCreateQuiz } from '@/lib/quizzes';

export const Route = createFileRoute('/_app/classes/$courseId/quizzes/new')({
  component: NewQuiz,
});

/** Write a new quiz; it is saved as a draft and opens on its own page. */
function NewQuiz() {
  const { courseId } = Route.useParams();
  const create = useCreateQuiz(courseId);
  const navigate = useNavigate();
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/quizzes" params={{ courseId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Quizzes
        </BackLink>
      </Link>
      <QuizEditor
        saving={create.isPending}
        submitLabel="Save draft"
        onSave={(body) =>
          create.mutateAsync(body).then((r) => {
            toast.success('Quiz saved as a draft');
            void navigate({
              to: '/classes/$courseId/quizzes/$quizId',
              params: { courseId, quizId: r.id },
            });
          })
        }
      />
    </div>
  );
}
