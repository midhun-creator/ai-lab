import { z } from 'zod';
import { Id, IsoDateTime } from './common.js';
import type { CourseRef } from './learning.js';

/*
 * Course quizzes (docs/quizzes.md). A teacher builds a quiz of multiple-choice and short-answer
 * questions and publishes it to the course. Each enrolled student answers once: answers are
 * saved as they go and submitted once. Choice answers are marked by the server; short answers
 * by a teacher, with feedback. Students see marks only after the teacher releases results.
 */

export type QuizStatus = 'DRAFT' | 'PUBLISHED';
export type QuizQuestionType = 'CHOICE' | 'SHORT';
export type QuizAttemptStatus = 'IN_PROGRESS' | 'SUBMITTED';

/** Where one student's attempt stands, from the teacher's side. */
export type QuizGrading = 'NOT_STARTED' | 'IN_PROGRESS' | 'AWAITING_REVIEW' | 'GRADED';

export const QUIZ_GRADING_LABEL: Record<QuizGrading, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'Answering',
  AWAITING_REVIEW: 'Awaiting review',
  GRADED: 'Graded',
};

const marks = z
  .number({ error: 'Enter the marks.' })
  .min(0.5, 'At least 0.5 marks.')
  .max(100, 'At most 100 marks.')
  .refine((n) => Math.round(n * 2) === n * 2, 'Use whole or half marks.');

export const QuizQuestionInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CHOICE'),
    prompt: z.string().trim().min(1, 'Write the question.').max(5000),
    options: z
      .array(z.string().trim().min(1, 'Fill in every option, or remove it.').max(500))
      .min(2, 'Give at least two options.')
      .max(8, 'At most eight options.'),
    correctOption: z.number().int().min(0),
    marks,
  }),
  z.object({
    type: z.literal('SHORT'),
    prompt: z.string().trim().min(1, 'Write the question.').max(5000),
    marks,
  }),
]);
export type QuizQuestionInput = z.input<typeof QuizQuestionInputSchema>;

export const QuizSchema = z
  .object({
    title: z.string().trim().min(3, 'Give the quiz a title.').max(160),
    instructions: z.string().trim().max(5000).default(''),
    closesAt: IsoDateTime.nullable().default(null),
    questions: z.array(QuizQuestionInputSchema).max(100, 'At most 100 questions.').default([]),
  })
  .superRefine((q, ctx) => {
    q.questions.forEach((x, i) => {
      if (x.type === 'CHOICE' && x.correctOption >= x.options.length)
        ctx.addIssue({
          code: 'custom',
          path: ['questions', i, 'correctOption'],
          message: 'Mark which option is right.',
        });
    });
  });
export type QuizRequest = z.input<typeof QuizSchema>;

/** Answers as the student has them now; saved as they go and once more on submit. */
export const QuizAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: Id,
        choice: z.number().int().min(0).nullable().default(null),
        text: z.string().max(10_000).nullable().default(null),
      }),
    )
    .max(100),
});
export type QuizAnswersRequest = z.input<typeof QuizAnswersSchema>;

export const QuizGradesSchema = z.object({
  grades: z
    .array(
      z.object({
        questionId: Id,
        marks: z.number().min(0).max(100),
        feedback: z.string().trim().max(5000).default(''),
      }),
    )
    .min(1)
    .max(100),
});
export type QuizGradesRequest = z.input<typeof QuizGradesSchema>;

/* ───────────── Teacher views ───────────── */

export interface QuizListItem {
  id: string;
  title: string;
  status: QuizStatus;
  closesAt: string | null;
  questions: number;
  totalMarks: number;
  publishedAt: string | null;
  resultsReleasedAt: string | null;
  submitted: number;
  awaitingReview: number;
  students: number;
}

export interface TeacherQuizQuestion {
  id: string;
  position: number;
  type: QuizQuestionType;
  prompt: string;
  options: string[];
  correctOption: number | null;
  marks: number;
}

export interface TeacherQuiz extends QuizListItem {
  course: CourseRef;
  instructions: string;
  questionList: TeacherQuizQuestion[];
  /** Questions can change only until someone starts answering. */
  locked: boolean;
  canManage: boolean;
}

export interface QuizAttemptRow {
  student: { id: string; fullName: string; registrationNo: string | null };
  attemptId: string | null;
  grading: QuizGrading;
  submittedAt: string | null;
  score: number | null;
}

export interface QuizAttemptReview {
  id: string;
  quiz: { id: string; title: string; totalMarks: number; resultsReleasedAt: string | null };
  course: CourseRef;
  student: { id: string; fullName: string; registrationNo: string | null };
  status: QuizAttemptStatus;
  grading: QuizGrading;
  submittedAt: string | null;
  score: number | null;
  answers: {
    question: TeacherQuizQuestion;
    choice: number | null;
    text: string | null;
    autoMarks: number | null;
    awardedMarks: number | null;
    feedback: string;
  }[];
}

/* ───────────── Student views ───────────── */

export interface StudentQuizItem {
  id: string;
  course: CourseRef;
  title: string;
  closesAt: string | null;
  questions: number;
  totalMarks: number;
  /** NOT_STARTED, IN_PROGRESS (saved, not sent) or SUBMITTED. */
  state: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED';
  submittedAt: string | null;
  /** Only once results are released. */
  score: number | null;
  released: boolean;
  open: boolean;
}

export interface StudentQuiz extends StudentQuizItem {
  instructions: string;
  questionList: {
    id: string;
    position: number;
    type: QuizQuestionType;
    prompt: string;
    options: string[];
    marks: number;
    /** After release only. */
    correctOption: number | null;
  }[];
  /** This student's own answers; marks and feedback only after release. */
  answers: {
    questionId: string;
    choice: number | null;
    text: string | null;
    marks: number | null;
    feedback: string;
  }[];
  savedAt: string | null;
}
