import {
  ASSESSMENT_SCHEMES,
  type CourseRef,
  editableComponents,
  type ExamAnswerKey,
  type ExamQuestionType,
  type ExamResponse,
  type Tint,
} from '@ailab/contracts';
import type { Prisma } from '../generated/prisma/client.js';

/** Saves and the server's own closing allow this much past the deadline, for the network. */
export const GRACE_MS = 10_000;
/** A tab that checked in within this window is "online" (heartbeat every 15 s). */
export const ONLINE_MS = 30_000;
/** A silence this long between check-ins is logged as a dropped connection. */
export const OFFLINE_MS = 45_000;

export const num = (d: Prisma.Decimal | number | null | undefined) =>
  d == null ? null : Number(d);

export const courseRef = (c: {
  id: string;
  code: string;
  title: string;
  tint: string;
}): CourseRef => ({
  id: c.id,
  code: c.code,
  title: c.title,
  tint: c.tint as Tint,
});

export const totalOf = (qs: { marks: Prisma.Decimal | number }[]) =>
  qs.reduce((t, q) => t + Number(q.marks), 0);

/** The marks columns an exam can feed: every typed (non-average) component of the scheme. */
export function markComponents(kind: 'THEORY' | 'PRACTICAL') {
  return editableComponents(ASSESSMENT_SCHEMES[kind])
    .filter((c) => c.key !== 'attendance')
    .map((c) => ({ key: c.key, label: c.label, max: c.max }));
}

export function shuffled<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Whether a response has the shape its question expects. */
export function responseFits(type: ExamQuestionType, r: ExamResponse, optionCount: number) {
  switch (type) {
    case 'SINGLE':
      return 'choice' in r && r.choice < optionCount;
    case 'MULTIPLE':
      return 'choices' in r && r.choices.every((c) => c < optionCount);
    case 'TRUE_FALSE':
      return 'value' in r && typeof r.value === 'boolean';
    case 'NUMERIC':
      return 'value' in r && typeof r.value === 'number';
    case 'SHORT':
    case 'CODE':
      return 'text' in r;
  }
}

export const asKey = (j: Prisma.JsonValue | null): ExamAnswerKey => (j ?? null) as ExamAnswerKey;
export const asResponse = (j: Prisma.JsonValue | null | undefined): ExamResponse | null =>
  j && typeof j === 'object' && !Array.isArray(j) && Object.keys(j).length
    ? (j as ExamResponse)
    : null;

/** One answer's marks: the teacher's if given, else the server's. */
export const answerMarks = (a: {
  awardedMarks: Prisma.Decimal | null;
  autoMarks: Prisma.Decimal | null;
}) => num(a.awardedMarks) ?? num(a.autoMarks);

/** Short and code answers still waiting on a teacher. */
export function needsReview(
  questions: { id: string; type: ExamQuestionType }[],
  answers: {
    questionId: string;
    awardedMarks: Prisma.Decimal | null;
    autoMarks: Prisma.Decimal | null;
    response: Prisma.JsonValue;
  }[],
) {
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  return questions.some((q) => {
    const a = byQ.get(q.id);
    return !!a && asResponse(a.response) !== null && answerMarks(a) === null;
  });
}
