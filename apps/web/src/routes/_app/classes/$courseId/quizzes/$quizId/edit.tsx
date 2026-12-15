import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { QuizEditor, quizToRequest } from '@/components/quizzes/quiz-editor';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout } from '@/design/system';
import { quizQueries, useUpdateQuiz } from '@/lib/quizzes';

export const Route = createFileRoute('/_app/classes/$courseId/quizzes/$quizId/edit')({
  component: EditQuiz,
});

function EditQuiz() {
  const { courseId, quizId } = Route.useParams();
  const q = useQuery(quizQueries.quiz(quizId));
  const update = useUpdateQuiz(quizId);
  const navigate = useNavigate();
  const back = () =>
    void navigate({ to: '/classes/$courseId/quizzes/$quizId', params: { courseId, quizId } });
  return (
    <div className={layout.stack}>
      <Link to="/classes/$courseId/quizzes/$quizId" params={{ courseId, quizId }}>
        <BackLink>
          <ArrowLeft className="size-4" aria-hidden /> Quiz
        </BackLink>
      </Link>
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(quiz) => (
          <QuizEditor
            key={quiz.id}
            initial={quizToRequest(quiz)}
            locked={quiz.locked}
            saving={update.isPending}
            submitLabel="Save changes"
            onSave={(body) =>
              update.mutateAsync(body).then(() => {
                toast.success('Quiz saved');
                back();
              })
            }
          />
        )}
      </QueryView>
    </div>
  );
}
