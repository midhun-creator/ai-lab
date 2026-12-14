import {
  ASSESSMENT_SCHEMES,
  editableComponents,
  type ExamStatus,
  type StudentExamState,
  type SubmitReason,
} from '@ailab/contracts';
import type { Tone } from '@/design/system';

/** Where an exam stands, from its status and times (the server's clock decides the details). */
export type ExamPhase = 'draft' | 'scheduled' | 'open' | 'closed' | 'released';

export function examPhase(
  e: { status: ExamStatus; opensAt: string; closesAt: string },
  now = Date.now(),
): ExamPhase {
  if (e.status === 'DRAFT') return 'draft';
  if (e.status === 'RESULTS_RELEASED') return 'released';
  if (now < Date.parse(e.opensAt)) return 'scheduled';
  if (now < Date.parse(e.closesAt)) return 'open';
  return 'closed';
}

export const PHASE_LOOK: Record<ExamPhase, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  open: { label: 'Open now', tone: 'success' },
  closed: { label: 'Closed', tone: 'warning' },
  released: { label: 'Results released', tone: 'accent' },
};

export const STUDENT_STATE_LOOK: Record<StudentExamState, { label: string; tone: Tone }> = {
  upcoming: { label: 'Upcoming', tone: 'info' },
  open: { label: 'Open now', tone: 'success' },
  in_progress: { label: 'In progress', tone: 'warning' },
  submitted: { label: 'Submitted', tone: 'neutral' },
  missed: { label: 'Missed', tone: 'danger' },
  released: { label: 'Result out', tone: 'accent' },
};

export const REASON_LABEL: Record<SubmitReason, string> = {
  STUDENT: 'Submitted',
  TIME: 'Time ran out',
  VIOLATIONS: 'Auto-submitted (violations)',
};

export const minutesLabel = (m: number) =>
  m % 60 === 0 ? `${m / 60} hr` : m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`;

/** `<input type="datetime-local">` value in the browser's time zone, and back. */
export function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : '');

/** "12:05" style countdown, with hours when needed. */
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

export const marksLabel = (n: number) => `${n} mark${n === 1 ? '' : 's'}`;

/** Marks columns an exam can feed (same rule as the server: typed components, not attendance). */
export function componentsFor(kind: 'THEORY' | 'PRACTICAL') {
  return editableComponents(ASSESSMENT_SCHEMES[kind])
    .filter((c) => c.key !== 'attendance')
    .map((c) => ({ key: c.key, label: c.label, max: c.max }));
}

/** "Opens 12 Dec, 10:00 · closes 12:00" (the date once when it is the same day). */
export function formatWindow(opensAt: string, closesAt: string) {
  const o = new Date(opensAt);
  const c = new Date(closesAt);
  const day = (d: Date) => d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return o.toDateString() === c.toDateString()
    ? `Opens ${day(o)}, ${time(o)} · closes ${time(c)}`
    : `Opens ${day(o)}, ${time(o)} · closes ${day(c)}, ${time(c)}`;
}
