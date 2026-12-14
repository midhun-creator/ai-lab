import { createFileRoute } from '@tanstack/react-router';
import { TeacherMarks } from '@/components/marks/teacher-marks';

/** Internal marks for the class: the same editable table as before, inside the workspace. */
export const Route = createFileRoute('/_app/classes/$courseId/marks')({
  component: ClassMarks,
});

function ClassMarks() {
  const { courseId } = Route.useParams();
  return <TeacherMarks courseId={courseId} />;
}
