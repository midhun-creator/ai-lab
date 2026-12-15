import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { StudentQuizList } from '@/components/quizzes/student-quiz-list';
import { PageHeader } from '@/components/shell/page-header';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { quizQueries } from '@/lib/quizzes';

export const Route = createFileRoute('/_app/quizzes/')({
  component: QuizzesPage,
});

/** Every published quiz across the student's courses. */
function QuizzesPage() {
  const q = useQuery(quizQueries.mine());
  return (
    <>
      <PageHeader title="Quizzes" subtitle="Answer course quizzes and see your results" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(quizzes) => <StudentQuizList quizzes={quizzes} />}
      </QueryView>
    </>
  );
}
