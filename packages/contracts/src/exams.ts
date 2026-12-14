import { z } from 'zod';
import { Id, IsoDateTime } from './common.js';
import type { CourseRef } from './learning.js';

/*
 * Exams (docs/data-model.md "Exams"). Teachers build and publish an exam for a course; enrolled
 * students take it once, inside a proctored full-screen page. The server owns the clock and the
 * answer key; the browser reports what it sees (tab switches, paste, leaving full screen …) and
 * the server decides what counts toward the violation limit.
 */

export const EXAM_QUESTION_TYPES = [
  'SINGLE',
  'MULTIPLE',
  'TRUE_FALSE',
  'SHORT',
  'NUMERIC',
  'CODE',
] as const;
export type ExamQuestionType = (typeof EXAM_QUESTION_TYPES)[number];
export type ExamStatus = 'DRAFT' | 'PUBLISHED' | 'RESULTS_RELEASED';
export type ViolationAction = 'AUTO_SUBMIT' | 'WARN';
export type SubmitReason = 'STUDENT' | 'TIME' | 'VIOLATIONS';

export const QUESTION_TYPE_LABEL: Record<ExamQuestionType, string> = {
  SINGLE: 'Multiple choice',
  MULTIPLE: 'Multiple answers',
  TRUE_FALSE: 'True or false',
  SHORT: 'Short answer',
  NUMERIC: 'Numerical',
  CODE: 'Code',
};

/** Questions graded by the server; the rest wait for the teacher (SHORT only when no accepted answer matches). */
export const AUTO_GRADED: ReadonlySet<ExamQuestionType> = new Set([
  'SINGLE',
  'MULTIPLE',
  'TRUE_FALSE',
  'NUMERIC',
]);

/* ───────────── Answers and keys ───────────── */

export const ExamResponseSchema = z.union([
  z.object({ choice: z.number().int().min(0).max(19) }),
  z.object({ choices: z.array(z.number().int().min(0).max(19)).max(20) }),
  z.object({ value: z.boolean() }),
  z.object({ value: z.number().finite() }),
  z.object({ text: z.string().max(20000) }),
]);
export type ExamResponse = z.infer<typeof ExamResponseSchema>;

export type ExamAnswerKey =
  | { choice: number }
  | { choices: number[] }
  | { value: boolean }
  | { value: number; tolerance: number }
  | { accepted: string[] }
  | null;

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The server's mark for one answer: full marks or zero for objective questions, full marks for a
 * short answer that matches an accepted answer, and null when a teacher has to decide.
 */
export function autoMark(
  type: ExamQuestionType,
  key: ExamAnswerKey,
  response: ExamResponse | null,
  marks: number,
): number | null {
  if (type === 'CODE') return null;
  if (type === 'SHORT') {
    if (!key || !('accepted' in key) || !response || !('text' in response)) return null;
    return key.accepted.some((a) => norm(a) === norm(response.text)) ? marks : null;
  }
  if (!response || !key) return 0;
  switch (type) {
    case 'SINGLE':
      return 'choice' in key && 'choice' in response && key.choice === response.choice ? marks : 0;
    case 'MULTIPLE': {
      if (!('choices' in key) || !('choices' in response)) return 0;
      const a = [...new Set(key.choices)].sort();
      const b = [...new Set(response.choices)].sort();
      return a.length === b.length && a.every((v, i) => v === b[i]) ? marks : 0;
    }
    case 'TRUE_FALSE':
      return 'value' in key &&
        'value' in response &&
        typeof key.value === 'boolean' &&
        key.value === response.value
        ? marks
        : 0;
    case 'NUMERIC':
      return 'value' in key &&
        'tolerance' in key &&
        'value' in response &&
        typeof response.value === 'number' &&
        Math.abs(response.value - key.value) <= key.tolerance + 1e-9
        ? marks
        : 0;
  }
}

/* ───────────── Authoring (teacher) ───────────── */

export const ExamQuestionInputSchema = z
  .object({
    type: z.enum(EXAM_QUESTION_TYPES),
    prompt: z.string().trim().min(1, 'Write the question.').max(5000),
    options: z
      .array(z.string().trim().min(1, 'Fill in every choice.').max(500))
      .max(10)
      .default([]),
    answer: z
      .union([
        z.object({ choice: z.number().int().min(0) }),
        z.object({ choices: z.array(z.number().int().min(0)).min(1) }),
        z.object({ value: z.boolean() }),
        z.object({ value: z.number().finite(), tolerance: z.number().min(0).default(0) }),
        z.object({ accepted: z.array(z.string().trim().min(1).max(500)).max(20) }),
      ])
      .nullable()
      .default(null),
    marks: z
      .number()
      .min(0.5, 'At least half a mark.')
      .max(100)
      .refine((m) => Number.isInteger(m * 2), 'Whole or half marks.'),
    language: z.string().trim().max(40).nullable().default(null),
  })
  .superRefine((q, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    const choice = q.type === 'SINGLE' || q.type === 'MULTIPLE';
    if (choice && q.options.length < 2) issue('options', 'Give at least two choices.');
    const a = q.answer;
    const inRange = (i: number) => i < q.options.length;
    if (q.type === 'SINGLE' && !(a && 'choice' in a && inRange(a.choice)))
      issue('answer', 'Mark the correct choice.');
    if (q.type === 'MULTIPLE' && !(a && 'choices' in a && a.choices.every(inRange)))
      issue('answer', 'Mark the correct choices.');
    if (q.type === 'TRUE_FALSE' && !(a && 'value' in a && typeof a.value === 'boolean'))
      issue('answer', 'Choose true or false.');
    if (q.type === 'NUMERIC' && !(a && 'value' in a && typeof a.value === 'number'))
      issue('answer', 'Give the correct value.');
  });
export type ExamQuestionInput = z.input<typeof ExamQuestionInputSchema>;

export const ExamDraftSchema = z
  .object({
    title: z.string().trim().min(3, 'Give the exam a title.').max(160),
    instructions: z.string().trim().max(5000).default(''),
    opensAt: IsoDateTime,
    closesAt: IsoDateTime,
    durationMinutes: z.number().int().min(5, 'At least 5 minutes.').max(480),
    maxViolations: z.number().int().min(1).max(20).default(3),
    violationAction: z.enum(['AUTO_SUBMIT', 'WARN']).default('AUTO_SUBMIT'),
    shuffleQuestions: z.boolean().default(true),
    shuffleOptions: z.boolean().default(true),
    marksComponent: z.string().max(40).nullable().default(null),
    questions: z.array(ExamQuestionInputSchema).max(200).default([]),
  })
  .superRefine((e, ctx) => {
    if (Date.parse(e.closesAt) <= Date.parse(e.opensAt))
      ctx.addIssue({ code: 'custom', path: ['closesAt'], message: 'Close after it opens.' });
  });
export type ExamDraft = z.input<typeof ExamDraftSchema>;

export interface ExamQuestionDetail {
  id: string;
  type: ExamQuestionType;
  prompt: string;
  options: string[];
  answer: ExamAnswerKey;
  marks: number;
  language: string | null;
}

export interface TeacherExamItem {
  id: string;
  title: string;
  status: ExamStatus;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  totalMarks: number;
  questionCount: number;
  /** Attempts started, submitted, and still waiting on a teacher's marks. */
  started: number;
  submitted: number;
  needsReview: number;
  enrolled: number;
}

export interface TeacherExam extends Omit<
  TeacherExamItem,
  'started' | 'submitted' | 'needsReview'
> {
  course: CourseRef;
  instructions: string;
  maxViolations: number;
  violationAction: ViolationAction;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  marksComponent: string | null;
  /** Marks columns of the course's scheme the score can go to. */
  components: { key: string; label: string; max: number }[];
  questions: ExamQuestionDetail[];
  /** Once anyone has started, the questions and timing are locked (time can still be extended). */
  locked: boolean;
}

/* ───────────── Proctoring events ───────────── */

export const EXAM_EVENT_TYPES = [
  'back_navigation',
  'leave_attempt',
  'tab_hidden',
  'focus_lost',
  'fullscreen_exit',
  'paste',
  'copy',
  'cut',
  'drop',
  'context_menu',
  'shortcut',
  'multi_screen',
  'no_fullscreen',
] as const;
export type ClientExamEventType = (typeof EXAM_EVENT_TYPES)[number];
/** Server-noticed events: another tab or device took over, the connection dropped, extensions. */
export type ExamEventType =
  | ClientExamEventType
  | 'second_session'
  | 'offline'
  | 'started'
  | 'resumed'
  | 'submitted'
  | 'extended'
  | 'reopened';

/** Which reports count toward the limit. Focus loss counts only from 2 seconds away. */
export const COUNTED_EVENTS: ReadonlySet<ExamEventType> = new Set([
  'back_navigation',
  'leave_attempt',
  'tab_hidden',
  'focus_lost',
  'fullscreen_exit',
  'paste',
  'second_session',
]);
export const FOCUS_LOSS_MIN_SECONDS = 2;

export const EVENT_LABEL: Record<ExamEventType, string> = {
  back_navigation: 'Pressed Back',
  leave_attempt: 'Tried to leave the exam',
  tab_hidden: 'Switched tab or app',
  focus_lost: 'Window lost focus',
  fullscreen_exit: 'Left full screen',
  paste: 'Tried to paste',
  copy: 'Tried to copy',
  cut: 'Tried to cut',
  drop: 'Dragged content in',
  context_menu: 'Right-clicked',
  shortcut: 'Blocked shortcut',
  multi_screen: 'More than one screen',
  no_fullscreen: 'Browser could not go full screen',
  second_session: 'Opened in another tab or device',
  offline: 'Connection lost',
  started: 'Started',
  resumed: 'Resumed',
  submitted: 'Submitted',
  extended: 'Time extended',
  reopened: 'Reopened by the teacher',
};

export const ExamEventReportSchema = z.object({
  sessionKey: z.string().min(16).max(64),
  events: z
    .array(
      z.object({
        type: z.enum(EXAM_EVENT_TYPES),
        clientAt: IsoDateTime,
        /** Small facts only, never content: { seconds }, { length }, { key }. */
        detail: z
          .object({
            seconds: z.number().min(0).max(86400).optional(),
            length: z.number().int().min(0).max(1e7).optional(),
            key: z.string().max(24).optional(),
          })
          .default({}),
      }),
    )
    .max(50)
    .default([]),
});
export type ExamEventReport = z.input<typeof ExamEventReportSchema>;

export interface ExamEventItem {
  type: ExamEventType;
  counted: boolean;
  at: string;
  detail: { seconds?: number; length?: number; key?: string; minutes?: number };
}

/* ───────────── Taking (student) ───────────── */

export type StudentExamState =
  'upcoming' | 'open' | 'in_progress' | 'submitted' | 'missed' | 'released';

export interface StudentExamItem {
  id: string;
  title: string;
  course: CourseRef;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  totalMarks: number;
  questionCount: number;
  state: StudentExamState;
  /** When released: the student's score. */
  score: number | null;
}

export interface StudentExamLobby extends StudentExamItem {
  instructions: string;
  maxViolations: number;
  violationAction: ViolationAction;
  serverNow: string;
}

/** A question as the student sees it: no key, options in this student's order. */
export interface ExamPaperQuestion {
  id: string;
  number: number;
  type: ExamQuestionType;
  prompt: string;
  /** Choices in display order, each with its original index (what answers refer to). */
  options: { index: number; text: string }[];
  marks: number;
  language: string | null;
}

export interface ExamAttemptView {
  attemptId: string;
  examId: string;
  title: string;
  course: CourseRef;
  sessionKey: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  serverNow: string;
  deadlineAt: string;
  totalMarks: number;
  maxViolations: number;
  violationAction: ViolationAction;
  violationCount: number;
  questions: ExamPaperQuestion[];
  answers: Record<string, ExamResponse>;
}

export const SaveExamAnswerSchema = z.object({
  sessionKey: z.string().min(16).max(64),
  response: ExamResponseSchema.nullable(),
});
export type SaveExamAnswerRequest = z.infer<typeof SaveExamAnswerSchema>;

export const ExamSessionSchema = z.object({ sessionKey: z.string().min(16).max(64) });

/** Starting or resuming. A reload in the same tab sends its last key, so it is not taken for a second tab. */
export const ExamStartSchema = z.object({ resumeKey: z.string().min(16).max(64).optional() });

export interface ExamPulse {
  serverNow: string;
  deadlineAt: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  submitReason: SubmitReason | null;
  violationCount: number;
  maxViolations: number;
  /** The counted events just recorded, so the page can warn. */
  counted: number;
}

export interface StudentExamResult {
  examId: string;
  title: string;
  course: CourseRef;
  score: number;
  totalMarks: number;
  submittedAt: string | null;
  submitReason: SubmitReason | null;
  questions: {
    number: number;
    type: ExamQuestionType;
    prompt: string;
    options: string[];
    marks: number;
    response: ExamResponse | null;
    awarded: number | null;
    feedback: string | null;
    /** The key for objective questions, shown once results are out. */
    answer: ExamAnswerKey;
  }[];
}

/* ───────────── Results (teacher) ───────────── */

export interface ExamAttemptRow {
  attemptId: string | null;
  student: { id: string; name: string; registerNo: string | null };
  state: 'not_started' | 'in_progress' | 'submitted';
  startedAt: string | null;
  submittedAt: string | null;
  deadlineAt: string | null;
  submitReason: SubmitReason | null;
  answered: number;
  violationCount: number;
  /** Seen in the last 30 seconds (heartbeat). */
  online: boolean;
  score: number | null;
  needsReview: boolean;
}

export interface ExamMonitor {
  exam: Pick<
    TeacherExam,
    | 'id'
    | 'title'
    | 'status'
    | 'opensAt'
    | 'closesAt'
    | 'durationMinutes'
    | 'totalMarks'
    | 'maxViolations'
    | 'marksComponent'
    | 'questionCount'
    | 'course'
  >;
  serverNow: string;
  rows: ExamAttemptRow[];
}

export interface ExamAttemptReview {
  attemptId: string;
  exam: ExamMonitor['exam'];
  student: ExamAttemptRow['student'];
  status: 'IN_PROGRESS' | 'SUBMITTED';
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  submitReason: SubmitReason | null;
  violationCount: number;
  score: number | null;
  questions: (ExamQuestionDetail & {
    number: number;
    /** Where it appeared in this student's shuffled paper. */
    studentNumber: number;
    response: ExamResponse | null;
    autoMarks: number | null;
    awardedMarks: number | null;
    feedback: string | null;
  })[];
  events: ExamEventItem[];
}

export const GradeExamAttemptSchema = z.object({
  grades: z
    .array(
      z.object({
        questionId: Id,
        marks: z
          .number()
          .min(0)
          .refine((m) => Number.isInteger(m * 2), 'Whole or half marks.')
          .nullable(),
        feedback: z.string().trim().max(2000).nullable().default(null),
      }),
    )
    .min(1)
    .max(200),
});
export type GradeExamAttemptRequest = z.input<typeof GradeExamAttemptSchema>;

export const ExtendAttemptSchema = z.object({
  minutes: z.number().int().min(1).max(240),
  reason: z.string().trim().min(3, 'Say why, for the record.').max(300),
});
export type ExtendAttemptRequest = z.input<typeof ExtendAttemptSchema>;
