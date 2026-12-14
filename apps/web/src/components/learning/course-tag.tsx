import type { CourseRef } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { tint, tintDeep } from '@/design/system';
import { cn } from '@/lib/utils';

/** A course's colour dot and code; links to the course when `link` is set. */
export function CourseTag({
  course,
  link,
  className,
}: {
  course: CourseRef;
  link?: boolean;
  className?: string;
}) {
  const body = (
    <>
      <span className={cn('size-2 rounded-full', tintDeep[course.tint])} />
      {course.code}
    </>
  );
  const cls = cn(
    'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold tracking-wide',
    tint[course.tint],
    className,
  );
  return link ? (
    <Link
      to="/courses/$courseId"
      params={{ courseId: course.id }}
      className={cn(cls, 'hover:brightness-95')}
    >
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}
