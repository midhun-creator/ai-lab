import type { QuestionPaperItem } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { Clock, FileDown, FileQuestion } from 'lucide-react';
import { EXAM_LOOK, paperDate, paperDuration } from '@/components/learning/exam-meta';
import { IconTile } from '@/components/ui/icon-tile';
import { surface, text, tint } from '@/design/system';
import { cn } from '@/lib/utils';

/** One question paper in a list: exam, date, duration, marks, and whether the PDF is there. */
export function PaperRow({
  courseId,
  p,
  compact,
}: {
  courseId: string;
  p: QuestionPaperItem;
  /** Narrow lists (a side card): leave out the exam pill. */
  compact?: boolean;
}) {
  const look = EXAM_LOOK[p.kind];
  return (
    <Link
      to="/courses/$courseId/papers/$paperId"
      params={{ courseId, paperId: p.id }}
      className={cn(surface.row, 'flex items-center gap-4 p-3')}
    >
      <IconTile icon={FileQuestion} tone={look.tone} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{p.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className={text.meta}>{paperDate(p)}</span>
          <span className={cn(text.meta, 'inline-flex items-center gap-1')}>
            <Clock className="size-3.5" aria-hidden /> {paperDuration(p.durationMinutes)}
          </span>
          <span className={text.meta}>{p.maxMarks} marks</span>
        </span>
      </span>
      {p.hasFile && (
        <FileDown className="size-4 shrink-0 text-ink-muted" aria-label="Original PDF available" />
      )}
      {!compact && (
        <span
          className={cn(
            'hidden h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold sm:inline-flex',
            tint[look.tone],
          )}
        >
          {look.label}
        </span>
      )}
    </Link>
  );
}
