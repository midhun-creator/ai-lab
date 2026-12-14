import { z } from 'zod';
import type { FileRef } from './files.js';
import type { CourseRef, LabReviewView, LabStatus, PersonRef } from './learning.js';

/**
 * Teacher review: one queue for everything a teacher must act on. Assignments are graded
 * (hidden), then released to the student, or returned for changes. Lab code is verified with
 * marks, or a correction is requested. See docs/state-machines.md §6 and §7.
 */

export type SubmissionStatus =
  'DRAFT' | 'SUBMITTED' | 'GRADING' | 'GRADED' | 'RELEASED' | 'RETURNED';

export interface ReviewStudent extends PersonRef {
  registrationNo: string | null;
}

/** A submission waiting for the teacher: to grade (SUBMITTED) or to release (GRADED). */
export interface ReviewAssignmentItem {
  kind: 'ASSIGNMENT';
  id: string;
  assignment: { id: string; title: string; maxMarks: number };
  course: CourseRef;
  student: ReviewStudent;
  status: SubmissionStatus;
  versionNo: number;
  submittedAt: string;
  late: boolean;
  hasFile: boolean;
  /** The hidden grade, once graded and not yet released. */
  score: number | null;
}

/** Lab code waiting for review (SUBMITTED or IN_REVIEW). */
export interface ReviewLabItem {
  kind: 'LAB';
  id: string;
  experiment: { id: string; number: number; title: string; maxMarks: number };
  course: CourseRef;
  student: ReviewStudent;
  status: LabStatus;
  versionNo: number;
  submittedAt: string;
}

export interface ReviewQueue {
  /** Oldest first, so the longest-waiting work is at the top. */
  assignments: ReviewAssignmentItem[];
  lab: ReviewLabItem[];
  /** Graded and waiting to be released, per assignment. */
  toRelease: { assignmentId: string; title: string; course: CourseRef; count: number }[];
  /** Whether the caller may release grades and verify lab code (course teacher, not assistant). */
  canRelease: boolean;
}

export interface SubmissionReviewView {
  id: string;
  action: 'GRADE' | 'RETURN';
  score: number | null;
  feedback: string;
  createdAt: string;
  releasedAt: string | null;
  reviewer: PersonRef;
  versionNo: number;
}

export interface ReviewSubmissionDetail {
  id: string;
  status: SubmissionStatus;
  assignment: {
    id: string;
    title: string;
    instructions: string;
    questionFile: FileRef | null;
    maxMarks: number;
    maxAttempts: number;
    dueAt: string;
  };
  course: CourseRef;
  student: ReviewStudent;
  versions: {
    versionNo: number;
    textBody: string;
    file: FileRef | null;
    submittedAt: string;
    late: boolean;
  }[];
  /** Newest first, released or not. */
  reviews: SubmissionReviewView[];
  /** The caller may release this grade (course teacher). */
  canRelease: boolean;
}

export interface ReviewLabDetail {
  id: string;
  status: LabStatus;
  experiment: {
    id: string;
    number: number;
    title: string;
    aim: string;
    expectedOutput: string;
    language: string;
    maxMarks: number;
  };
  course: CourseRef;
  student: ReviewStudent;
  marks: number | null;
  verifiedAt: string | null;
  /** Oldest first. */
  versions: { versionNo: number; code: string; submittedAt: string }[];
  /** Newest first. */
  reviews: LabReviewView[];
  /** Results of the student's last run, by test (hidden tests included for the teacher). */
  lastRun: { position: number; passed: boolean; hidden: boolean }[] | null;
  /** The caller may verify (course teacher). */
  canVerify: boolean;
}

/** Marks in half steps, like Course Marks. */
const halfStep = (n: number) => Number.isInteger(n * 2);

export const GradeSubmissionSchema = z.object({
  score: z.number().min(0).max(1000).refine(halfStep, 'Use whole or half marks.'),
  feedback: z.string().trim().max(5000).default(''),
  /** Release to the student straight away (course teacher only). */
  release: z.boolean().default(false),
});
export type GradeSubmissionRequest = z.input<typeof GradeSubmissionSchema>;

export const ReturnSubmissionSchema = z.object({
  feedback: z.string().trim().min(1, 'Tell the student what to change.').max(5000),
});
export type ReturnSubmissionRequest = z.input<typeof ReturnSubmissionSchema>;

export const ReleaseGradesSchema = z.object({
  submissionIds: z.array(z.uuid()).min(1).max(500),
});
export type ReleaseGradesRequest = z.input<typeof ReleaseGradesSchema>;

export const LabCorrectionSchema = z.object({
  comment: z.string().trim().min(1, 'Tell the student what to fix.').max(5000),
});
export type LabCorrectionRequest = z.input<typeof LabCorrectionSchema>;

export const LabVerifySchema = z.object({
  marks: z.number().int('Use whole marks.').min(0).max(1000),
  comment: z.string().trim().max(5000).default(''),
});
export type LabVerifyRequest = z.input<typeof LabVerifySchema>;
