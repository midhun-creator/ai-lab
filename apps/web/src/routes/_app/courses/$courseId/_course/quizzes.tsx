import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCourse } from '@/components/learning/course-sections';
import { StudentQuizList } from '@/components/quizzes/student-quiz-list';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { quizQueries } from '@/lib/quizzes';

export const Route = createFileRoute('/_app/courses/$courseId/_course/quizzes')({
  component: QuizzesSection,
});

/** The course's published quizzes, open ones first. */
function QuizzesSection() {
  const c = useCourse();
  const q = useQuery(quizQueries.courseQuizzes(c.id));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(quizzes) => <StudentQuizList quizzes={quizzes} showCourse={false} />}
    </QueryView>
  );
}
