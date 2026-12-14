import type { ExamKind, QuestionPaperItem } from '@ailab/contracts';
import type { Tint } from '@/design/system';
import { formatDate } from '@/lib/dates';

/** One name and colour per kind of exam, used wherever question papers are listed. */
export const EXAM_LOOK: Record<ExamKind, { label: string; tone: Tint }> = {
  INTERNAL: { label: 'Internal test', tone: 'blue' },
  MODEL: { label: 'Model exam', tone: 'sand' },
  END_SEMESTER: { label: 'End semester', tone: 'clay' },
  SUPPLEMENTARY: { label: 'Supplementary', tone: 'lavender' },
};

/** 18 Nov 2025. `heldOn` is a date only, so read it at noon: no time-zone slips a day. */
export function paperDate(p: Pick<QuestionPaperItem, 'heldOn'>) {
  return formatDate(`${p.heldOn}T12:00:00`, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 90 → "1 h 30 min", 180 → "3 h", 45 → "45 min". */
export function paperDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}
