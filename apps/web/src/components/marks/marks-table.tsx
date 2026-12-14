import {
  type AssessmentScheme,
  type ComputedMarks,
  computeMarks,
  type CourseMarksRow,
  formatMark,
  isValidMark,
  type MarkComponent,
} from '@ailab/contracts';
import type { KeyboardEvent } from 'react';
import { table, text } from '@/design/system';
import { cn } from '@/lib/utils';

/** Unsaved typing, by `${studentId}:${component}`; '' clears the mark. */
export type MarkDrafts = Record<string, string>;
export const draftKey = (studentId: string, component: string) => `${studentId}:${component}`;

/** A draft as a mark: null when cleared, NaN when it isn't a number. */
function parse(draft: string) {
  const t = draft.trim();
  return t === '' ? null : Number(t);
}

/** The marks a row would have with its drafts applied. Invalid typing counts as no mark. */
export function withDrafts(scheme: AssessmentScheme, row: CourseMarksRow, drafts: MarkDrafts) {
  const entries: Record<string, number | null> = { ...row.entries };
  for (const c of scheme.components) {
    const d = drafts[draftKey(row.studentId, c.key)];
    if (d !== undefined) {
      const v = parse(d);
      entries[c.key] = v == null || !isValidMark(v, c.max) ? null : v;
    }
  }
  return entries;
}

export function draftIsValid(draft: string, c: MarkComponent) {
  const v = parse(draft);
  return v == null || isValidMark(v, c.max);
}

/** Column groups in scheme order: Tests, Assignments, Attendance… */
function groupsOf(scheme: AssessmentScheme) {
  const out: { name: string; components: MarkComponent[] }[] = [];
  for (const c of scheme.components) {
    const last = out.at(-1);
    if (last?.name === c.group) last.components.push(c);
    else out.push({ name: c.group, components: [c] });
  }
  return out;
}

/**
 * The class marks table, built from the course's scheme, so theory and practical courses get
 * their own columns from one component. Register number and name stay pinned while the marks
 * scroll sideways. Typed columns are inputs when `onDraft` is given; averages and the total are
 * worked out live (shell-toned cells) with the same function the API uses.
 */
export function MarksTable({
  scheme,
  rows,
  drafts = {},
  onDraft,
}: {
  scheme: AssessmentScheme;
  rows: CourseMarksRow[];
  drafts?: MarkDrafts;
  onDraft?: (key: string, value: string) => void;
}) {
  const groups = groupsOf(scheme);
  const computed = rows.map((r) =>
    computeMarks(scheme, withDrafts(scheme, r, drafts), r.attendance),
  );

  // Enter moves down the column, like a spreadsheet; Shift+Enter moves up.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, row: number, col: string) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const next = e.currentTarget
      .closest('table')
      ?.querySelector<HTMLInputElement>(`[data-cell="${row + (e.shiftKey ? -1 : 1)}:${col}"]`);
    next?.focus();
    next?.select();
  };

  const classAverage = (pick: (m: ComputedMarks) => number | null) => {
    const vs = computed.map(pick).filter((v): v is number => v != null);
    return vs.length ? Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 100) / 100 : null;
  };

  const pinned = 'sticky z-10 bg-surface';
  return (
    <div className={table.frame}>
      <table className={table.table}>
        <thead>
          <tr>
            <th colSpan={2} className={cn(table.group, pinned, 'left-0')}>
              Student
            </th>
            {groups.map((g) => (
              <th
                key={g.name}
                colSpan={g.components.length}
                className={cn(table.group, 'text-center')}
              >
                {g.name}
              </th>
            ))}
            <th className={cn(table.group, 'text-right')}>Total</th>
          </tr>
          <tr>
            <th scope="col" className={cn(table.th, pinned, 'left-0 w-28')}>
              Register no.
            </th>
            <th scope="col" className={cn(table.th, pinned, 'left-28 border-r')}>
              Name
            </th>
            {scheme.components.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(table.th, 'text-right', c.source === 'average' && table.calc)}
              >
                <span className="block">{c.short}</span>
                <span className={cn(text.meta, 'font-normal')}>
                  {c.source === 'average' ? 'avg · ' : c.counts ? '' : 'raw · '}/{formatMark(c.max)}
                </span>
              </th>
            ))}
            <th scope="col" className={cn(table.th, table.calc, 'text-right')}>
              <span className="block">Total</span>
              <span className={cn(text.meta, 'font-normal')}>/{scheme.total}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const m = computed[i]!;
            return (
              <tr key={r.studentId} className={cn(table.row, 'group')}>
                <td className={cn(table.td, pinned, 'left-0 w-28 group-hover:bg-surface-hover')}>
                  {r.registrationNo}
                </td>
                <th
                  scope="row"
                  className={cn(
                    table.td,
                    pinned,
                    'left-28 border-r font-medium group-hover:bg-surface-hover',
                  )}
                >
                  {r.fullName}
                </th>
                {scheme.components.map((c) => (
                  <MarkCell
                    key={c.key}
                    c={c}
                    row={i}
                    studentName={r.fullName}
                    marks={m}
                    draft={drafts[draftKey(r.studentId, c.key)]}
                    saved={r.entries[c.key]}
                    onDraft={onDraft && ((v) => onDraft(draftKey(r.studentId, c.key), v))}
                    onKeyDown={onKeyDown}
                  />
                ))}
                <td
                  className={cn(table.td, table.calc, 'text-right font-semibold')}
                  title={
                    m.complete
                      ? undefined
                      : `So far: ${formatMark(m.subtotal)} (some marks still to come)`
                  }
                >
                  {m.total == null ? (
                    <span className="text-ink-faint">—</span>
                  ) : (
                    <span className={cn(!m.complete && 'text-ink-muted')}>
                      {m.total}
                      {!m.complete && <span className="sr-only"> so far</span>}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        {rows.length > 1 && (
          <tfoot>
            <tr>
              <th
                colSpan={2}
                scope="row"
                className={cn(table.td, pinned, 'left-0 border-r border-b-0', text.meta)}
              >
                Course average
              </th>
              {scheme.components.map((c) => (
                <td
                  key={c.key}
                  className={cn(
                    table.td,
                    'border-b-0 text-right text-ink-muted',
                    c.source === 'average' && table.calc,
                  )}
                >
                  {formatMark(classAverage((m) => m.values[c.key] ?? null))}
                </td>
              ))}
              <td className={cn(table.td, table.calc, 'border-b-0 text-right font-semibold')}>
                {formatMark(classAverage((m) => m.total))}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function MarkCell({
  c,
  row,
  studentName,
  marks,
  draft,
  saved,
  onDraft,
  onKeyDown,
}: {
  c: MarkComponent;
  row: number;
  studentName: string;
  marks: ComputedMarks;
  draft: string | undefined;
  saved: number | undefined;
  onDraft?: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>, row: number, col: string) => void;
}) {
  const value = marks.values[c.key] ?? null;
  if (c.source === 'average' || !onDraft) {
    const fromRegister = c.source === 'attendance' && marks.attendanceSource === 'register';
    return (
      <td
        className={cn(
          table.td,
          'text-right',
          c.source === 'average' && table.calc,
          fromRegister && 'text-ink-muted',
        )}
        title={fromRegister ? `From the register: ${marks.attendancePct}% attended` : undefined}
      >
        {value == null ? <span className="text-ink-faint">—</span> : formatMark(value)}
      </td>
    );
  }

  const shown = draft ?? (saved == null ? '' : String(saved));
  const invalid = draft !== undefined && !draftIsValid(draft, c);
  // Attendance shows the register's mark as a placeholder: type to override, clear to go back.
  const placeholder =
    c.source === 'attendance' && marks.attendanceSource !== 'teacher' && value != null
      ? formatMark(value)
      : '—';
  return (
    <td
      className={cn(
        table.td,
        'px-1.5 py-1 text-right',
        draft !== undefined && !invalid && 'bg-accent-soft/40',
      )}
    >
      <input
        type="text"
        inputMode="decimal"
        data-cell={`${row}:${c.key}`}
        value={shown}
        placeholder={placeholder}
        onChange={(e) => onDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => onKeyDown(e, row, c.key)}
        aria-label={`${c.label} for ${studentName}, out of ${formatMark(c.max)}`}
        aria-invalid={invalid || undefined}
        title={
          invalid
            ? `Out of ${formatMark(c.max)}, in whole or half marks`
            : c.source === 'attendance' && marks.attendanceSource === 'register'
              ? `From the register: ${marks.attendancePct}% attended. Type a mark to override.`
              : undefined
        }
        className={table.input}
      />
    </td>
  );
}

/** "Test average (20) + Assignment 1 (10) + … = 50", from the scheme. */
export function schemeFormula(scheme: AssessmentScheme) {
  return `${scheme.components
    .filter((c) => c.counts)
    .map((c) => `${c.label} (${formatMark(c.max)})`)
    .join(' + ')} = ${scheme.total}`;
}
