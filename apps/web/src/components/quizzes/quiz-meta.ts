import type { QuizGrading, QuizListItem, StudentQuizItem } from '@ailab/contracts';
import type { Tone } from '@/design/system';

/** Where a quiz stands for its teacher. */
export function quizPhase(q: Pick<QuizListItem, 'status' | 'resultsReleasedAt' | 'closesAt'>) {
  if (q.status === 'DRAFT') return { label: 'Draft', tone: 'neutral' as Tone };
  if (q.resultsReleasedAt) return { label: 'Results released', tone: 'success' as Tone };
  if (q.closesAt && new Date(q.closesAt) < new Date())
    return { label: 'Closed', tone: 'info' as Tone };
  return { label: 'Published', tone: 'accent' as Tone };
}

export const GRADING_LOOK: Record<QuizGrading, { label: string; tone: Tone }> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral' },
  IN_PROGRESS: { label: 'Answering', tone: 'info' },
  AWAITING_REVIEW: { label: 'Awaiting review', tone: 'warning' },
  GRADED: { label: 'Graded', tone: 'success' },
};

/** Where a quiz stands for a student. */
export function studentQuizLook(q: StudentQuizItem): { label: string; tone: Tone } {
  if (q.state === 'SUBMITTED')
    return q.released ? { label: 'Graded', tone: 'success' } : { label: 'Submitted', tone: 'info' };
  if (!q.open) return { label: 'Closed', tone: 'neutral' };
  if (q.state === 'IN_PROGRESS') return { label: 'In progress', tone: 'warning' };
  return { label: 'To do', tone: 'accent' };
}

export const marksLabel = (n: number) => `${n} mark${n === 1 ? '' : 's'}`;
