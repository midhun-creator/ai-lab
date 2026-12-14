import { createFileRoute } from '@tanstack/react-router';
import { StudentMarks } from '@/components/marks/student-marks';
import { TeacherMarks } from '@/components/marks/teacher-marks';
import { useAuth } from '@/lib/auth-context';

/**
 * Internal marks for the course. The course's type (theory or practical) picks the scheme;
 * teachers get the editable class table, students their own breakdown.
 */
export const Route = createFileRoute('/_app/courses/$courseId/_course/marks')({
  component: MarksSection,
});

function MarksSection() {
  const { courseId } = Route.useParams();
  const { hasRole } = useAuth();
  return hasRole('TEACHER') ? (
    <TeacherMarks courseId={courseId} />
  ) : (
    <StudentMarks courseId={courseId} />
  );
}
