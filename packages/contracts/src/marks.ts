import { z } from 'zod';
import type { Tint } from './learning.js';

/**
 * Internal assessment (course marks). One set of rules per course type: the course says which
 * type it is, and every table, form and total comes from its scheme below. The API and the web
 * app both calculate with `computeMarks`, so a total is worked out the same way everywhere.
 *
 * To add an assessment component later, add it to a scheme. Nothing else needs to change: the
 * database stores marks by component key, and the table builds its columns from the scheme.
 */

export const AssessmentKindSchema = z.enum(['THEORY', 'PRACTICAL']);
export type AssessmentKind = z.infer<typeof AssessmentKindSchema>;

interface ComponentBase {
  /** Stored in the database; never rename one that has marks. */
  key: string;
  label: string;
  /** Column heading in the table. */
  short: string;
  /** Columns that share a group sit under one heading (e.g. Tests). */
  group: string;
  max: number;
  /** Counts toward the total. Marks that only feed an average don't. */
  counts: boolean;
}
export type MarkComponent =
  /** Typed in by the teacher. */
  | (ComponentBase & { source: 'entered' })
  /** The mean of two entered marks (both on the same scale as this one). */
  | (ComponentBase & { source: 'average'; of: readonly [string, string] })
  /** Attendance % × max, from the class register, unless the teacher types a mark. */
  | (ComponentBase & { source: 'attendance' });

export interface AssessmentScheme {
  kind: AssessmentKind;
  label: string;
  total: number;
  components: readonly MarkComponent[];
}

export const ASSESSMENT_SCHEMES: Record<AssessmentKind, AssessmentScheme> = {
  THEORY: {
    kind: 'THEORY',
    label: 'Theory',
    total: 50,
    components: [
      {
        key: 'test1',
        label: 'Test 1',
        short: 'Test 1',
        group: 'Tests',
        max: 20,
        counts: false,
        source: 'entered',
      },
      {
        key: 'test2',
        label: 'Test 2',
        short: 'Test 2',
        group: 'Tests',
        max: 20,
        counts: false,
        source: 'entered',
      },
      {
        key: 'testAvg',
        label: 'Test average',
        short: 'Average',
        group: 'Tests',
        max: 20,
        counts: true,
        source: 'average',
        of: ['test1', 'test2'],
      },
      {
        key: 'assignment1',
        label: 'Assignment 1',
        short: 'Assign. 1',
        group: 'Assignments',
        max: 10,
        counts: true,
        source: 'entered',
      },
      {
        key: 'assignment2',
        label: 'Assignment 2',
        short: 'Assign. 2',
        group: 'Assignments',
        max: 10,
        counts: true,
        source: 'entered',
      },
      {
        key: 'attendance',
        label: 'Attendance',
        short: 'Attendance',
        group: 'Attendance',
        max: 10,
        counts: true,
        source: 'attendance',
      },
    ],
  },
  PRACTICAL: {
    kind: 'PRACTICAL',
    label: 'Practical',
    total: 75,
    components: [
      {
        key: 'labExam1',
        label: 'Lab exam 1',
        short: 'Exam 1',
        group: 'Lab exams',
        max: 15,
        counts: false,
        source: 'entered',
      },
      {
        key: 'labExam2',
        label: 'Lab exam 2',
        short: 'Exam 2',
        group: 'Lab exams',
        max: 15,
        counts: false,
        source: 'entered',
      },
      {
        key: 'labExamAvg',
        label: 'Lab exam average',
        short: 'Average',
        group: 'Lab exams',
        max: 15,
        counts: true,
        source: 'average',
        of: ['labExam1', 'labExam2'],
      },
      {
        key: 'openEnded',
        label: 'Open-ended',
        short: 'Open-ended',
        group: 'Practical work',
        max: 7.5,
        counts: true,
        source: 'entered',
      },
      {
        key: 'labWork',
        label: 'Lab work',
        short: 'Lab work',
        group: 'Practical work',
        max: 37.5,
        counts: true,
        source: 'entered',
      },
      {
        key: 'attendance',
        label: 'Attendance',
        short: 'Attendance',
        group: 'Attendance',
        max: 15,
        counts: true,
        source: 'attendance',
      },
    ],
  },
};

/** Components a teacher can type a mark for (attendance only as an override). */
export function editableComponents(scheme: AssessmentScheme) {
  return scheme.components.filter((c) => c.source !== 'average');
}

/** Marks are whole or half marks, from 0 to the component's maximum. */
export const MARK_STEP = 0.5;
export function isValidMark(value: number, max: number) {
  return (
    Number.isFinite(value) && value >= 0 && value <= max && Number.isInteger(value / MARK_STEP)
  );
}

/** Two decimals, without float noise (13.75, not 13.750000000000002). */
const round2 = (x: number) => Math.round(x * 100) / 100;

export interface AttendanceCount {
  /** Sessions the student attended (present or late). */
  attended: number;
  /** Sessions in the course whose register was taken for this student. */
  held: number;
}

export interface ComputedMarks {
  /** Every component's mark, or null while it can't be worked out yet. */
  values: Record<string, number | null>;
  /** Where the attendance mark came from. */
  attendanceSource: 'register' | 'teacher' | null;
  /** Attendance %, rounded, as shown elsewhere in the app. */
  attendancePct: number | null;
  /** The counted marks added up, before rounding. */
  subtotal: number;
  /** Rounded up to a whole mark; null when nothing has been marked yet. */
  total: number | null;
  /** Every counted component has a mark. */
  complete: boolean;
}

/**
 * Works out averages, the attendance mark and the total for one student.
 * Averages need both marks; until then they (and the total) are shown as pending.
 */
export function computeMarks(
  scheme: AssessmentScheme,
  entries: Readonly<Record<string, number | null | undefined>>,
  attendance: AttendanceCount,
): ComputedMarks {
  const values: Record<string, number | null> = {};
  let attendanceSource: ComputedMarks['attendanceSource'] = null;
  const attendancePct = attendance.held
    ? Math.round((attendance.attended / attendance.held) * 100)
    : null;

  for (const c of scheme.components) {
    if (c.source === 'entered') values[c.key] = entries[c.key] ?? null;
  }
  for (const c of scheme.components) {
    if (c.source === 'average') {
      const [a, b] = c.of.map((k) => values[k]);
      values[c.key] = a == null || b == null ? null : round2((a + b) / 2);
    } else if (c.source === 'attendance') {
      const typed = entries[c.key];
      if (typed != null) {
        values[c.key] = typed;
        attendanceSource = 'teacher';
      } else if (attendance.held) {
        values[c.key] = round2((attendance.attended / attendance.held) * c.max);
        attendanceSource = 'register';
      } else {
        values[c.key] = null;
      }
    }
  }

  // Add in hundredths so 62.000000001 never rounds up to 63.
  let hundredths = 0;
  let any = false;
  let complete = true;
  for (const c of scheme.components) {
    if (!c.counts) continue;
    const v = values[c.key];
    if (v == null) complete = false;
    else {
      hundredths += Math.round(v * 100);
      any = true;
    }
  }
  // Attendance alone (it fills in automatically) isn't a mark yet.
  const marked = scheme.components.some((c) => c.source === 'entered' && values[c.key] != null);
  return {
    values,
    attendanceSource,
    attendancePct,
    subtotal: hundredths / 100,
    total: any && marked ? Math.ceil(hundredths / 100) : null,
    complete,
  };
}

/** Shows 7.5 as "7.5", 13.75 as "13.75", 20 as "20". */
export function formatMark(v: number | null | undefined) {
  return v == null ? '—' : String(round2(v));
}

// ───────────────────── API shapes ─────────────────────

export interface CourseMarksRow {
  studentId: string;
  registrationNo: string;
  fullName: string;
  /** Marks typed by the teacher, by component key. */
  entries: Record<string, number>;
  attendance: AttendanceCount;
}

/** The whole class, for the course's teachers. */
export interface CourseMarks {
  course: {
    id: string;
    code: string;
    title: string;
    description: string;
    tint: Tint;
    semester: string;
    department: string;
  };
  kind: AssessmentKind;
  rows: CourseMarksRow[];
  /** When a mark was last changed, if ever. */
  updatedAt: string | null;
}

/** One student's own marks (students never see classmates' marks). */
export interface StudentCourseMarks {
  kind: AssessmentKind;
  row: CourseMarksRow;
  updatedAt: string | null;
}

export interface TeacherCourseItem {
  id: string;
  code: string;
  title: string;
  tint: Tint;
  semester: string;
  kind: AssessmentKind;
  studentCount: number;
}

export const SaveMarksSchema = z.object({
  marks: z
    .array(
      z.object({
        studentId: z.uuid(),
        component: z.string().min(1).max(40),
        /** null clears the mark (for attendance: back to the register). */
        value: z.number().nullable(),
      }),
    )
    .min(1)
    .max(2000),
});
export type SaveMarksRequest = z.infer<typeof SaveMarksSchema>;
