import { z } from 'zod';
import type { FileRef } from './files.js';

/**
 * Student learning area: courses, modules, resources, experiments (lab), assignments,
 * attendance, calendar, notifications and performance. Requests are validated with zod;
 * responses are plain types. All dates are ISO strings (server time is the truth).
 */

export type Tint = 'sage' | 'lavender' | 'blue' | 'sand' | 'clay';
export type ActivityKind = 'RESOURCE' | 'ASSIGNMENT' | 'EXPERIMENT' | 'QUIZ';
export type ResourceKind = 'PAGE' | 'URL' | 'VIDEO' | 'FILE';
export type CodeStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'PASSED' | 'FAILED';
/** Submitted lab code, as the teacher sees it: Code → Code review → Verified. */
export type LabStatus =
  'NOT_STARTED' | 'SUBMITTED' | 'IN_REVIEW' | 'CORRECTION_REQUESTED' | 'VERIFIED';
/** What a student sees for an assignment. GRADED (not yet released) shows as SUBMITTED. */
export type AssignmentState =
  'NOT_OPEN' | 'TODO' | 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'RELEASED' | 'MISSED';
export type ModuleState = 'OPEN' | 'LOCKED' | 'SCHEDULED';

export interface PersonRef {
  id: string;
  fullName: string;
}

export interface CourseRef {
  id: string;
  code: string;
  title: string;
  tint: Tint;
}

/* ───────────── Courses ───────────── */

export interface CourseSummary extends CourseRef {
  description: string;
  credits: number | null;
  teachers: PersonRef[];
  /** 0–100: completed activities / visible activities. */
  progress: number;
  moduleCount: number;
  activityCount: number;
  /** Attendance in this course, null before the first session. */
  attendancePct: number | null;
  nextSession: SessionItem | null;
  /** Work waiting for the student in this course. */
  dueCount: number;
}

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  title: string;
  completed: boolean;
  /** Resource kind, experiment number, etc. */
  meta: {
    resourceKind?: ResourceKind;
    minutes?: number | null;
    url?: string | null;
    experimentNo?: number;
    dueAt?: string;
    maxMarks?: number;
    /** Human-readable status, coloured by the design system's statusTone. */
    status?: string;
  };
}

export interface ModuleItem {
  id: string;
  position: number;
  title: string;
  summary: string;
  state: ModuleState;
  availableFrom: string | null;
  /** Shown when locked: what unlocks it. */
  lockReason: string | null;
  progress: number;
  activities: ActivityItem[];
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  publishedAt: string;
  /** When the text was last changed after posting; null if never. */
  editedAt: string | null;
  author: PersonRef;
  course: CourseRef;
}

export interface CourseDetail extends CourseSummary {
  department: string;
  semester: string;
  modules: ModuleItem[];
  announcements: AnnouncementItem[];
  /** Published question papers (listed by GET /student/courses/:id/papers). */
  paperCount: number;
}

/* ───────────── Question papers ───────────── */

export type ExamKind = 'INTERNAL' | 'MODEL' | 'END_SEMESTER' | 'SUPPLEMENTARY';

export interface QuestionPaperItem {
  id: string;
  title: string;
  kind: ExamKind;
  /** Exam date, YYYY-MM-DD. */
  heldOn: string;
  durationMinutes: number;
  maxMarks: number;
  /** The original scanned paper is linked. */
  hasFile: boolean;
}

export interface QuestionPaperDetail extends QuestionPaperItem {
  /** Markdown: instructions, parts and questions. */
  body: string;
  fileUrl: string | null;
  /** The scanned original the teacher uploaded; shown inline. */
  file: FileRef | null;
  course: CourseRef;
  /** The course's other papers, newest first, for moving between them. */
  others: QuestionPaperItem[];
}

/* ───────────── Resources ───────────── */

export interface ResourceDetail {
  id: string;
  title: string;
  kind: ResourceKind;
  body: string | null;
  url: string | null;
  /** The PDF of a FILE resource. */
  file: FileRef | null;
  minutes: number | null;
  completed: boolean;
  course: CourseRef;
  module: { id: string; title: string };
  /** Previous / next activity in the module, for "continue". */
  next: { id: string; kind: ActivityKind; title: string } | null;
}

/* ───────────── Lab ───────────── */

export interface TestCaseView {
  position: number;
  input: string;
  expectedOutput: string;
}

export interface LabReviewView {
  id: string;
  decision: 'COMMENT' | 'CORRECTION' | 'VERIFY';
  comment: string;
  marks: number | null;
  createdAt: string;
  reviewer: PersonRef;
  versionNo: number;
}

export interface ExperimentDetail {
  id: string;
  number: number;
  title: string;
  aim: string;
  theory: string;
  algorithm: string;
  expectedOutput: string;
  language: string;
  dueAt: string;
  maxMarks: number;
  course: CourseRef;
  module: { id: string; title: string };
  /** Visible test cases only. The count of hidden ones is given separately. */
  tests: TestCaseView[];
  hiddenTestCount: number;
  code: {
    status: CodeStatus;
    code: string;
    submittedAt: string | null;
    updatedAt: string | null;
  };
  /** The teacher's side: code review, then verification. */
  review: {
    status: LabStatus;
    /** The student can change and submit code (not with the teacher, not verified). */
    editable: boolean;
    versionNo: number;
    marks: number | null;
    verifiedAt: string | null;
    versions: { versionNo: number; submittedAt: string; code: string }[];
    reviews: LabReviewView[];
  };
  /** Whether the hardware execution service is connected. */
  executionAvailable: boolean;
}

export const SaveCodeSchema = z.object({ code: z.string().max(100_000) });
export type SaveCodeRequest = z.infer<typeof SaveCodeSchema>;

export interface LabItem {
  id: string;
  number: number;
  title: string;
  dueAt: string;
  maxMarks: number;
  course: CourseRef;
  codeStatus: CodeStatus;
  status: LabStatus;
  marks: number | null;
  locked: boolean;
}

/* ───────────── Assignments ───────────── */

export interface AssignmentItem {
  id: string;
  title: string;
  course: CourseRef;
  opensAt: string;
  dueAt: string;
  cutoffAt: string;
  maxMarks: number;
  state: AssignmentState;
  late: boolean;
  score: number | null;
  submittedAt: string | null;
}

export interface AssignmentDetail extends AssignmentItem {
  /** The typed questions; when `questionFile` is set, an optional note shown above the PDF. */
  instructions: string;
  /** The question paper as a PDF, when the teacher uploaded one. */
  questionFile: FileRef | null;
  maxAttempts: number;
  latePolicy: { penaltyPerDayPct?: number; maxPenaltyPct?: number };
  module: { id: string; title: string };
  draftBody: string;
  draftSavedAt: string | null;
  canSubmit: boolean;
  /**
   * The latest submission can be removed (and the attempt given back): it is waiting for the
   * teacher, nobody has reviewed it yet and the late cutoff hasn't passed.
   */
  canWithdraw: boolean;
  /** Why submitting is blocked, in plain words. */
  blockedReason: string | null;
  versions: {
    versionNo: number;
    textBody: string;
    /** The PDF the student submitted with this version, if any. */
    file: FileRef | null;
    submittedAt: string;
    late: boolean;
  }[];
  feedback: {
    score: number | null;
    feedback: string;
    releasedAt: string;
    reviewer: PersonRef;
  } | null;
}

export const SaveDraftSchema = z.object({ body: z.string().max(50_000) });
export type SaveDraftRequest = z.infer<typeof SaveDraftSchema>;
/** A typed answer, a PDF (uploaded first through POST /v1/files?purpose=submission), or both. */
export const SubmitAssignmentSchema = z
  .object({
    body: z.string().trim().max(50_000).default(''),
    fileId: z.uuid().optional(),
  })
  .refine((v) => v.body.length > 0 || v.fileId, {
    message: 'Write your answer or attach a PDF before submitting.',
    path: ['body'],
  });
export type SubmitAssignmentRequest = z.input<typeof SubmitAssignmentSchema>;

/* ───────────── Attendance and calendar ───────────── */

export interface SessionItem {
  id: string;
  kind: 'LECTURE' | 'LAB' | 'TUTORIAL';
  title: string;
  room: string;
  startsAt: string;
  endsAt: string;
  course: CourseRef;
}

export interface AttendanceCourse {
  course: CourseRef;
  total: number;
  present: number;
  late: number;
  absent: number;
  pct: number | null;
}

export interface AttendanceSummary {
  threshold: number;
  overall: { total: number; attended: number; pct: number | null };
  courses: AttendanceCourse[];
  /** Most recent first. */
  history: (SessionItem & { status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' })[];
  /** Weekly attendance %, oldest first, for the trend chart. */
  weekly: { weekStart: string; pct: number | null }[];
}

export type CalendarEventType =
  'lecture' | 'lab' | 'tutorial' | 'assignment' | 'experiment' | 'module' | 'exam';
export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  title: string;
  startsAt: string;
  endsAt: string | null;
  course: CourseRef;
  link: string | null;
  /** For deadlines: the student's status. */
  status?: string;
}
export const CalendarQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
});

/* ───────────── Notifications ───────────── */

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
export interface NotificationList {
  unread: number;
  items: NotificationItem[];
}

/* ───────────── Today and performance ───────────── */

export interface DueItem {
  id: string;
  kind: 'ASSIGNMENT' | 'EXPERIMENT';
  title: string;
  course: CourseRef;
  dueAt: string;
  status: string;
  link: string;
}

export interface FeedbackItem {
  id: string;
  kind: 'ASSIGNMENT' | 'EXPERIMENT';
  title: string;
  course: CourseRef;
  status: string;
  score: number | null;
  maxMarks: number;
  comment: string;
  at: string;
  link: string;
}

export interface TodayResponse {
  stats: {
    attendancePct: number | null;
    attendanceThreshold: number;
    dueThisWeek: number;
    labsVerified: number;
    labsTotal: number;
    averagePct: number | null;
  };
  schedule: SessionItem[];
  due: DueItem[];
  continueWith: {
    id: string;
    kind: ActivityKind;
    title: string;
    course: CourseRef;
    link: string;
  } | null;
  courses: CourseSummary[];
  feedback: FeedbackItem[];
  announcements: AnnouncementItem[];
}

export interface PerformanceResponse {
  overall: {
    attendancePct: number | null;
    assignmentsPct: number | null;
    labPct: number | null;
    labsVerified: number;
    labsTotal: number;
    submitted: number;
    assignmentsTotal: number;
  };
  courses: {
    course: CourseRef;
    attendancePct: number | null;
    assignmentsPct: number | null;
    labCompletion: number;
    marksEarned: number;
    marksPossible: number;
  }[];
  timeline: FeedbackItem[];
}

/* ───────────── AI tutor ───────────── */

export interface TutorExperiment {
  id: string;
  number: number;
  title: string;
  course: CourseRef;
  viva: { q: string; a: string }[];
  quiz: { q: string; options: string[]; answer: number; why: string }[];
}
export interface TutorResponse {
  aiAvailable: boolean;
  experiments: TutorExperiment[];
}

/* ───────────── AI tutor: ask ───────────── */

export const TutorAskSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  /** The experiment the student has open, so answers can be about it. */
  experimentId: z.uuid().optional(),
  /** The student's time zone, for dates in the answer. */
  timeZone: z.string().max(64).optional(),
});
export type TutorAskRequest = z.infer<typeof TutorAskSchema>;

export type TutorCard =
  | { type: 'stat'; label: string; value: string; caption?: string; tone?: 'good' | 'bad' }
  | {
      type: 'list';
      title: string;
      items: { title: string; meta: string; link?: string; badge?: string }[];
    }
  | { type: 'bars'; title: string; threshold?: number; items: { label: string; value: number }[] }
  | { type: 'steps'; title: string; items: string[] }
  | { type: 'viva'; experiment: TutorExperimentRef; questions: { q: string; a: string }[] }
  | {
      type: 'quiz';
      experiment: TutorExperimentRef;
      questions: { q: string; options: string[]; answer: number; why: string }[];
    };

export interface TutorExperimentRef {
  id: string;
  number: number;
  title: string;
  course: CourseRef;
}

export interface TutorReply {
  /** Plain text; **bold** is allowed. */
  text: string;
  cards: TutorCard[];
  /** Follow-up questions to offer as chips. */
  suggestions: string[];
  /** Where the answer came from: the student's own data, the AI server, or nowhere. */
  source: 'builtin' | 'ai' | 'none';
  /** A link to open for more. */
  link?: { label: string; to: string };
}

export interface TutorStatus {
  aiAvailable: boolean;
  /** The experiment the request named, if the student can open it. */
  experiment: TutorExperimentRef | null;
  suggestions: string[];
}

/* ───────────── My submissions (docs/student-submissions.md) ───────────── */

export type SubmissionKind = 'ASSIGNMENT' | 'LAB';
/**
 * One stage for both kinds, so they can be filtered together:
 * DRAFT (started, not sent) · SUBMITTED (with the teacher, not picked up) · IN_REVIEW (being
 * marked or reviewed) · RETURNED (sent back: a returned assignment or a lab correction) ·
 * COMPLETED (graded and released, or verified).
 */
export type SubmissionStage = 'DRAFT' | 'SUBMITTED' | 'IN_REVIEW' | 'RETURNED' | 'COMPLETED';

export const SUBMISSION_STAGE_LABEL: Record<SubmissionStage, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  IN_REVIEW: 'Under review',
  RETURNED: 'Returned',
  COMPLETED: 'Completed',
};

export interface StudentSubmissionItem {
  /** The assignment or experiment (activity) id: links go to its own page. */
  id: string;
  kind: SubmissionKind;
  title: string;
  course: CourseRef;
  stage: SubmissionStage;
  /** The status in the words of its own page (Graded, Correction required, Verified …). */
  status: string;
  /** Latest version sent to the teacher; null for a draft never sent. */
  submittedAt: string | null;
  /** Latest change: a save, a submission or a teacher's decision. */
  updatedAt: string;
  version: number;
  /** Only once released (assignments) or given (labs). */
  marks: number | null;
  maxMarks: number;
  /** Released feedback (assignments) or the latest review comment (labs). */
  feedback: string | null;
  late: boolean;
}
