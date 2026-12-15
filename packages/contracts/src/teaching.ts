import { z } from 'zod';
import type { AssessmentKind } from './marks.js';
import type {
  ActivityKind,
  AnnouncementItem,
  CourseRef,
  ExamKind,
  PersonRef,
  QuestionPaperItem,
  ResourceKind,
  Tint,
} from './learning.js';
import type { FileRef } from './files.js';
import type { ReviewStudent } from './review.js';

/**
 * The teacher workspace: classes, their content, people, attendance and schedule. Everything
 * is scoped to the courses the caller is staff on. Assistants can look at everything and take
 * attendance; creating and publishing is for the course teacher (docs/permissions.md).
 */

export type SessionKind = 'LECTURE' | 'LAB' | 'TUTORIAL';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
export type StaffRole = 'TEACHER' | 'ASSISTANT';
/** Students see a course only while it is PUBLISHED; ARCHIVED leaves every workspace list. */
export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
/** Why a student needs attention: attendance under the threshold, or work missed. */
export type RiskFlag = 'ATTENDANCE' | 'MISSING_WORK';

export interface TeacherSessionItem {
  id: string;
  course: CourseRef;
  kind: SessionKind;
  title: string;
  room: string;
  startsAt: string;
  endsAt: string;
  /** When attendance was taken; null until then. */
  takenAt: string | null;
  /** Present or late, once taken. */
  attended: number | null;
  enrolled: number;
}

export interface DeadlineItem {
  id: string;
  kind: 'ASSIGNMENT' | 'EXPERIMENT';
  title: string;
  course: CourseRef;
  dueAt: string;
  /** Students who have submitted (assignments) or sent code (experiments). */
  submitted: number;
  enrolled: number;
}

export interface ActivityEvent {
  id: string;
  kind: 'SUBMISSION' | 'LAB_CODE';
  student: PersonRef;
  title: string;
  course: CourseRef;
  at: string;
  late: boolean;
  /** Where to act on it. */
  link: string;
}

export interface TeacherClassItem extends CourseRef {
  status: CourseStatus;
  semester: string;
  kind: AssessmentKind;
  role: StaffRole;
  students: number;
  /** Class average over taken sessions; null before any. */
  attendancePct: number | null;
  sessionsTaken: number;
  /** Submissions and lab code waiting for review. */
  toReview: number;
  atRisk: number;
  modules: number;
  nextSession: TeacherSessionItem | null;
}

export interface TeacherOverview {
  counts: {
    toGrade: number;
    toVerify: number;
    toRelease: number;
    attendanceDue: number;
    atRisk: number;
  };
  /** Today's sessions in time order. */
  today: TeacherSessionItem[];
  /** Earlier sessions (last 14 days) whose attendance hasn't been taken. */
  attendanceDue: TeacherSessionItem[];
  classes: TeacherClassItem[];
  /** Due in the next 14 days. */
  deadlines: DeadlineItem[];
  /** Latest submissions across the classes. */
  activity: ActivityEvent[];
  threshold: number;
}

/* ───────────── One class ───────────── */

export interface RosterRow {
  student: ReviewStudent;
  attendance: { attended: number; total: number; pct: number | null };
  assignments: { submitted: number; due: number; total: number };
  lab: { verified: number; submitted: number; total: number };
  risk: RiskFlag[];
}

export interface ClassRoster {
  threshold: number;
  rows: RosterRow[];
}

export interface ClassOverview {
  course: CourseRef & {
    status: CourseStatus;
    description: string;
    semester: string;
    semesterId: string;
    department: string;
    departmentId: string;
    kind: AssessmentKind;
    credits: number | null;
  };
  role: StaffRole;
  staff: (PersonRef & { role: StaffRole })[];
  students: number;
  stats: {
    attendancePct: number | null;
    sessionsTaken: number;
    /** Submitted of what was due so far, as a percentage. */
    assignmentPct: number | null;
    labVerifiedPct: number | null;
    toReview: number;
    atRisk: number;
  };
  upcoming: TeacherSessionItem[];
  announcements: AnnouncementItem[];
  threshold: number;
}

export interface ContentActivity {
  id: string;
  kind: ActivityKind;
  title: string;
  status: ContentStatus;
  resourceKind?: ResourceKind;
  dueAt?: string;
  maxMarks?: number;
  experimentNo?: number;
  /** Students who opened/finished (resources) or submitted (assignments, experiments). */
  reached?: number;
}

export interface ContentModule {
  id: string;
  title: string;
  summary: string;
  status: ContentStatus;
  position: number;
  activities: ContentActivity[];
}

export interface ClassContent {
  canEdit: boolean;
  modules: ContentModule[];
  enrolled: number;
}

export interface ClassLabItem {
  id: string;
  number: number;
  title: string;
  status: ContentStatus;
  module: string;
  language: string;
  dueAt: string;
  maxMarks: number;
  tests: number;
  hiddenTests: number;
  submitted: number;
  verified: number;
  corrections: number;
  enrolled: number;
}

export interface TeacherPaperItem extends QuestionPaperItem {
  status: ContentStatus;
}

export interface SessionDetail {
  session: TeacherSessionItem;
  /** Everyone enrolled, by registration number; status null until taken. */
  roster: { student: ReviewStudent; status: AttendanceStatus | null; pct: number | null }[];
  threshold: number;
}

export interface TeacherStudentRow {
  student: ReviewStudent;
  classes: { course: CourseRef; pct: number | null; risk: RiskFlag[] }[];
  attendancePct: number | null;
  /** Assignments past their cutoff with nothing submitted. */
  missed: number;
  risk: RiskFlag[];
}

export interface GradebookClass {
  course: CourseRef & { semester: string; kind: AssessmentKind };
  role: StaffRole;
  students: number;
  /** Marks typed so far, of the marks the scheme needs from the teacher. */
  marksEntered: number;
  marksExpected: number;
  updatedAt: string | null;
  /** Graded assignments waiting to be released. */
  toRelease: number;
  assignments: number;
  labVerified: number;
  labTotal: number;
}

export interface TeacherSchedule {
  sessions: TeacherSessionItem[];
  deadlines: DeadlineItem[];
}

/* ───────────── Requests ───────────── */

const title = z.string().trim().min(1, 'Give it a title.').max(200);
export const ContentStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN']);

export const CreateModuleSchema = z.object({
  title,
  summary: z.string().trim().max(2000).default(''),
  publish: z.boolean().default(true),
});
export type CreateModuleRequest = z.input<typeof CreateModuleSchema>;

export const UpdateModuleSchema = z
  .object({
    title: title.optional(),
    summary: z.string().trim().max(2000).optional(),
    status: ContentStatusSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change.');
export type UpdateModuleRequest = z.input<typeof UpdateModuleSchema>;

export const SetStatusSchema = z.object({ status: ContentStatusSchema });

/** Every module of a class, or every item in a module, in the new order. */
export const ReorderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(300) });
export type ReorderRequest = z.input<typeof ReorderSchema>;

/** Move an item to the end of another module of the same class. */
export const MoveActivitySchema = z.object({ sectionId: z.uuid() });
export type MoveActivityRequest = z.input<typeof MoveActivitySchema>;
export type SetStatusRequest = z.input<typeof SetStatusSchema>;

export const CreateResourceSchema = z
  .object({
    sectionId: z.uuid(),
    title,
    kind: z.enum(['PAGE', 'URL', 'VIDEO', 'FILE']),
    body: z.string().trim().max(100_000).default(''),
    /** The uploaded PDF (purpose "note") for FILE resources. */
    fileId: z.uuid().nullable().default(null),
    url: z
      .string()
      .trim()
      .max(2000)
      .refine((u) => !u || /^https?:\/\//i.test(u), 'Use a link that starts with https://')
      .default(''),
    minutes: z.number().int().min(1).max(600).nullable().default(null),
    publish: z.boolean().default(true),
  })
  .refine((r) => (r.kind === 'PAGE' ? !!r.body : r.kind === 'FILE' ? !!r.fileId : !!r.url), {
    message: 'Add the text of the page, the link, or the PDF.',
    path: ['body'],
  });
export type CreateResourceRequest = z.input<typeof CreateResourceSchema>;

export const CreateAnnouncementSchema = z.object({
  title,
  body: z.string().trim().min(1, 'Write the announcement.').max(5000),
});
export type CreateAnnouncementRequest = z.input<typeof CreateAnnouncementSchema>;

/** Fix or update a posted announcement; students see it marked as edited. */
export const UpdateAnnouncementSchema = CreateAnnouncementSchema;
export type UpdateAnnouncementRequest = z.input<typeof UpdateAnnouncementSchema>;

const PaperFields = z.object({
  title,
  kind: z.enum(['INTERNAL', 'MODEL', 'END_SEMESTER', 'SUPPLEMENTARY'] satisfies ExamKind[]),
  heldOn: z.iso.date(),
  durationMinutes: z.number().int().min(10).max(600),
  maxMarks: z.number().int().min(1).max(1000),
  body: z.string().trim().max(100_000).default(''),
  /** The scanned paper (purpose "paper"); typed questions, a PDF or both. */
  fileId: z.uuid().nullable().default(null),
  publish: z.boolean().default(true),
});
export const CreatePaperSchema = PaperFields.refine((p) => !!p.body || !!p.fileId, {
  message: 'Type the questions or upload the paper as a PDF.',
  path: ['body'],
});
export type CreatePaperRequest = z.input<typeof CreatePaperSchema>;
export const UpdatePaperSchema = PaperFields.omit({ publish: true }).refine(
  (p) => !!p.body || !!p.fileId,
  { message: 'Type the questions or upload the paper as a PDF.', path: ['body'] },
);
export type UpdatePaperRequest = z.input<typeof UpdatePaperSchema>;

export const TestCaseSchema = z.object({
  input: z.string().max(10_000).default(''),
  expectedOutput: z.string().min(1, 'Add the expected output.').max(10_000),
  hidden: z.boolean().default(false),
});

export const VivaSchema = z.object({
  q: z.string().trim().min(1, 'Write the question.').max(1000),
  a: z.string().trim().min(1, 'Write the answer.').max(5000),
});
export const QuizQuestionSchema = z
  .object({
    q: z.string().trim().min(1, 'Write the question.').max(1000),
    options: z.array(z.string().trim().min(1, 'Fill in every option.').max(500)).min(2).max(6),
    answer: z.number().int().min(0),
    why: z.string().trim().max(2000).default(''),
  })
  .refine((x) => x.answer < x.options.length, {
    message: 'Pick the correct option.',
    path: ['answer'],
  });

export const CreateExperimentSchema = z.object({
  sectionId: z.uuid(),
  title,
  aim: z.string().trim().min(1, 'Add the aim.').max(5000),
  theory: z.string().trim().max(50_000).default(''),
  algorithm: z.string().trim().max(50_000).default(''),
  expectedOutput: z.string().max(10_000).default(''),
  /** Omitted: the institution's default language. */
  language: z.enum(['python', 'c', 'cpp', 'java', 'javascript']).optional(),
  starterCode: z.string().max(50_000).default(''),
  dueAt: z.iso.datetime({ offset: true }),
  maxMarks: z.number().int().min(1).max(100),
  testCases: z.array(TestCaseSchema).min(1, 'Add at least one test case.').max(30),
  /** Viva practice in the student's AI tutor. */
  viva: z.array(VivaSchema).max(30).default([]),
  /** Practice quiz in the AI tutor; never graded. */
  quiz: z.array(QuizQuestionSchema).max(30).default([]),
  publish: z.boolean().default(true),
});
export type CreateExperimentRequest = z.input<typeof CreateExperimentSchema>;

const SessionFields = z.object({
  kind: z.enum(['LECTURE', 'LAB', 'TUTORIAL']),
  title: z.string().trim().max(200).default(''),
  room: z.string().trim().max(100).default(''),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
});
const endsAfterStart = {
  check: (s: { startsAt: string; endsAt: string }) => new Date(s.endsAt) > new Date(s.startsAt),
  error: { message: 'It must end after it starts.', path: ['endsAt'] },
};

export const CreateSessionSchema = SessionFields.extend({
  /** 1 = just this session; more repeats it on the same weekday and time. */
  repeatWeeks: z.number().int().min(1).max(20).default(1),
}).refine(endsAfterStart.check, endsAfterStart.error);
export type CreateSessionRequest = z.input<typeof CreateSessionSchema>;

/** Reschedule a session, or change its kind or room. */
export const UpdateSessionSchema = SessionFields.refine(endsAfterStart.check, endsAfterStart.error);
export type UpdateSessionRequest = z.input<typeof UpdateSessionSchema>;

/** An archived class, listed so it can be restored. */
export interface ArchivedClassItem extends CourseRef {
  semester: string;
  role: 'TEACHER' | 'ASSISTANT';
  students: number;
  archivedAt: string;
}

export const SaveAttendanceSchema = z.object({
  marks: z
    .array(
      z.object({
        studentId: z.uuid(),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
      }),
    )
    .min(1)
    .max(500),
});
export type SaveAttendanceRequest = z.input<typeof SaveAttendanceSchema>;

export const RangeQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
});

/* ───────────── Running a class: course, enrolment, editing ───────────── */

export const TINTS = ['sage', 'lavender', 'blue', 'sand', 'clay'] as const satisfies Tint[];

/** What a teacher can pick when creating a class. */
export interface ClassOptions {
  departments: { id: string; code: string; name: string }[];
  semesters: { id: string; label: string; year: string; current: boolean }[];
  /** The teacher's own department, preselected. */
  departmentId: string | null;
}

const courseCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,15}$/, 'Letters, digits and dashes, 2 to 16 characters.');

export const CreateClassSchema = z.object({
  code: courseCode,
  title,
  description: z.string().trim().max(2000).default(''),
  credits: z.number().int().min(0).max(20).nullable().default(null),
  kind: z.enum(['THEORY', 'PRACTICAL'] satisfies AssessmentKind[]),
  tint: z.enum(TINTS).default('sage'),
  departmentId: z.uuid(),
  semesterId: z.uuid(),
});
export type CreateClassRequest = z.input<typeof CreateClassSchema>;

export const UpdateClassSchema = z
  .object({
    code: courseCode.optional(),
    title: title.optional(),
    description: z.string().trim().max(2000).optional(),
    credits: z.number().int().min(0).max(20).nullable().optional(),
    tint: z.enum(TINTS).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'] satisfies CourseStatus[]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change.');
export type UpdateClassRequest = z.input<typeof UpdateClassSchema>;

/** A reading, link, video or PDF, as the teacher edits it. */
export interface TeacherResource {
  id: string;
  sectionId: string;
  title: string;
  status: ContentStatus;
  kind: ResourceKind;
  body: string | null;
  url: string | null;
  file: FileRef | null;
  minutes: number | null;
}

export const UpdateResourceSchema = z.object({
  title: title.optional(),
  body: z.string().trim().max(100_000).optional(),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((u) => !u || /^https?:\/\//i.test(u), 'Use a link that starts with https://')
    .optional(),
  fileId: z.uuid().optional(),
  minutes: z.number().int().min(1).max(600).nullable().optional(),
});
export type UpdateResourceRequest = z.input<typeof UpdateResourceSchema>;

/** An experiment with everything the form edits, hidden tests included (staff only). */
export interface TeacherExperiment {
  id: string;
  sectionId: string;
  number: number;
  title: string;
  status: ContentStatus;
  aim: string;
  theory: string;
  algorithm: string;
  expectedOutput: string;
  language: string;
  starterCode: string;
  dueAt: string;
  maxMarks: number;
  testCases: { input: string; expectedOutput: string; hidden: boolean }[];
  viva: { q: string; a: string }[];
  quiz: { q: string; options: string[]; answer: number; why: string }[];
  /** Students who have sent code; changing tests then doesn't touch their earlier runs. */
  submitted: number;
}

export const UpdateExperimentSchema = CreateExperimentSchema.omit({ publish: true });
export type UpdateExperimentRequest = z.input<typeof UpdateExperimentSchema>;

/** Change an assignment. Marks can't drop below a grade already given. */
export const UpdateAssignmentSchema = z
  .object({
    title: z.string().trim().min(3, 'Give the assignment a title.').max(160).optional(),
    dueAt: z.iso.datetime({ offset: true }).optional(),
    maxMarks: z.number().int().min(1).max(1000).optional(),
    maxAttempts: z.number().int().min(1).max(5).optional(),
    /** Typed questions, or the note above the PDF. */
    instructions: z.string().trim().max(50_000).optional(),
    /** A new question PDF (purpose "question"). */
    fileId: z.uuid().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change.');
export type UpdateAssignmentRequest = z.input<typeof UpdateAssignmentSchema>;

export interface TeacherPaper extends TeacherPaperItem {
  body: string;
  file: FileRef | null;
}

/* ───────────── Attendance export (docs/attendance-export.md) ───────────── */

const IsoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-14.');

/**
 * Either one session (`sessionId`) or every saved session from `from` to `to` (dates in the
 * institution's time zone, both included, at most a year).
 */
export const AttendanceExportQuerySchema = z
  .object({
    sessionId: z.uuid().optional(),
    from: IsoDay.optional(),
    to: IsoDay.optional(),
  })
  .superRefine((q, ctx) => {
    if (q.sessionId) {
      if (q.from || q.to)
        ctx.addIssue({
          code: 'custom',
          path: ['sessionId'],
          message: 'Choose a session or a date range, not both.',
        });
      return;
    }
    if (!q.from) ctx.addIssue({ code: 'custom', path: ['from'], message: 'Choose the first day.' });
    if (!q.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose the last day.' });
    if (q.from && q.to) {
      const days = (Date.parse(q.to) - Date.parse(q.from)) / 864e5;
      if (Number.isNaN(days))
        ctx.addIssue({ code: 'custom', path: ['from'], message: 'Use real dates.' });
      else if (days < 0)
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: 'The last day must be on or after the first.',
        });
      else if (days > 366)
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: 'Export at most one year at a time.',
        });
    }
  });
export type AttendanceExportQuery = z.input<typeof AttendanceExportQuerySchema>;

/** What an export would contain, so the dialog can say so before downloading. */
export interface AttendanceExportSummary {
  /** Sessions with a saved register: these are exported. */
  saved: number;
  /** Sessions in the range whose register was never saved: left out. */
  unsaved: number;
  students: number;
  filename: string;
}
