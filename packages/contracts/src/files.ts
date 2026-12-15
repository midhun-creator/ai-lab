import { z } from 'zod';
import { Id, IsoDateTime } from './common.js';
import type { CourseRef } from './learning.js';

/* ───────────── Files ───────────── */

/** Largest PDF accepted for question papers and submissions. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** What an upload is for (POST /v1/files?purpose=…). */
/** question: assignment questions · submission: student work · note: PDF notes · paper: scanned question paper. */
/** message: a chat attachment (a PDF or a picture), uploaded through POST /v1/messages/files. */
export const FilePurposeSchema = z.enum(['question', 'submission', 'note', 'paper']);
export type FilePurpose = z.infer<typeof FilePurposeSchema>;

/** A stored file as the client sees it. The bytes come from GET /v1/files/:id. */
export interface FileRef {
  id: string;
  filename: string;
  sizeBytes: number;
}

/* ───────────── Teacher: assignments ───────────── */

export const AssignmentQuestionsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('TEXT'),
    text: z.string().trim().min(1, 'Type or paste the questions.').max(50_000),
  }),
  z.object({
    kind: z.literal('PDF'),
    fileId: Id,
    /** Optional words shown above the PDF ("Answer any five"). */
    note: z.string().trim().max(2_000).default(''),
  }),
]);

export const CreateAssignmentSchema = z.object({
  courseId: Id,
  sectionId: Id,
  title: z.string().trim().min(3, 'Give the assignment a title.').max(160),
  dueAt: IsoDateTime,
  maxMarks: z.number().int().min(1).max(1000),
  /** Omitted: the institution's default (admin → Institution). */
  maxAttempts: z.number().int().min(1).max(5).optional(),
  questions: AssignmentQuestionsSchema,
});
export type CreateAssignmentRequest = z.input<typeof CreateAssignmentSchema>;

export interface TeacherCourse extends CourseRef {
  modules: { id: string; title: string }[];
}

export interface TeacherAssignmentItem {
  id: string;
  title: string;
  course: CourseRef;
  module: { id: string; title: string };
  dueAt: string;
  maxMarks: number;
  maxAttempts: number;
  /** The typed questions, or the note shown above the PDF. */
  instructions: string;
  questionFile: FileRef | null;
  /** Students who have submitted at least once, of those enrolled. */
  submitted: number;
  enrolled: number;
}

export interface TeacherAssignments {
  courses: TeacherCourse[];
  assignments: TeacherAssignmentItem[];
}
