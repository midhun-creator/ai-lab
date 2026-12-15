import type { ImportRequest, ImportResult } from '@ailab/contracts';
import { createFileRoute, Link } from '@tanstack/react-router';
import { CircleCheck, Download, FileUp, TriangleAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ConsoleHeader, DataTable, Dot, Mono, Panel, Td, Th, Tr } from '@/components/admin/console';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { layout, text } from '@/design/system';
import { adminApi, useAdminAction } from '@/lib/admin';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/people/import')({
  component: ImportPage,
});

type Kind = ImportRequest['kind'];
type Row = ImportRequest['rows'][number];

const COLUMNS: Record<
  Kind,
  { key: keyof Row; head: string; example: string; required: boolean }[]
> = {
  STUDENT: [
    { key: 'fullName', head: 'full_name', example: 'Asha Menon', required: true },
    { key: 'username', head: 'username', example: 'asha.menon', required: true },
    { key: 'email', head: 'email', example: 'asha.menon@college.edu', required: true },
    { key: 'number', head: 'registration_no', example: '24CHE001', required: true },
    { key: 'batch', head: 'class', example: 'DCHE/2024-27/A', required: false },
    { key: 'phone', head: 'phone', example: '', required: false },
  ],
  TEACHER: [
    { key: 'fullName', head: 'full_name', example: 'Rahul Nair', required: true },
    { key: 'username', head: 'username', example: 't.rahul', required: true },
    { key: 'email', head: 'email', example: 'rahul.nair@college.edu', required: true },
    { key: 'number', head: 'employee_id', example: 'EMP-104', required: true },
    { key: 'department', head: 'department', example: 'CHE', required: false },
    { key: 'designation', head: 'designation', example: 'Lecturer', required: false },
    { key: 'phone', head: 'phone', example: '', required: false },
  ],
};

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = input.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

function toRows(kind: Kind, csv: string): { rows: Row[]; missing: string[] } {
  const all = parseCsv(csv);
  if (!all.length) return { rows: [], missing: [] };
  const header = all[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const cols = COLUMNS[kind];
  const alias: Record<string, string> = {
    name: 'full_name',
    reg_no: 'registration_no',
    registration_number: 'registration_no',
    employee_no: 'employee_id',
    batch: 'class',
    dept: 'department',
  };
  const idx = (h: string) => header.findIndex((x) => (alias[x] ?? x) === h);
  const missing = cols.filter((c) => c.required && idx(c.head) < 0).map((c) => c.head);
  const rows = all.slice(1).map((r) => {
    const out: Record<string, string> = {};
    for (const c of cols) {
      const i = idx(c.head);
      if (i >= 0) out[c.key] = (r[i] ?? '').trim();
    }
    return { fullName: '', username: '', email: '', number: '', ...out } as Row;
  });
  return { rows, missing };
}

function ImportPage() {
  const [kind, setKind] = useState<Kind>('STUDENT');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { rows, missing } = useMemo(() => toRows(kind, csv), [kind, csv]);
  const run = useAdminAction(
    (b: ImportRequest) => adminApi.post<ImportResult>('/users/import', b),
    {
      success: (r) => (r.dryRun ? '' : `${r.created} account${r.created === 1 ? '' : 's'} created`),
      onDone: (r) => setResult(r),
    },
  );

  const template = () => {
    const cols = COLUMNS[kind];
    const body = `${cols.map((c) => c.head).join(',')}\r\n${cols.map((c) => c.example).join(',')}\r\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' }));
    a.download = `ailab-${kind.toLowerCase()}s-template.csv`;
    a.click();
  };

  const errorsByRow = new Map<number, { field: string; message: string }[]>();
  for (const e of result?.errors ?? [])
    errorsByRow.set(e.row, [...(errorsByRow.get(e.row) ?? []), e]);
  const done = result && !result.dryRun && result.created > 0;

  return (
    <>
      <ConsoleHeader
        title="Import people"
        trail={[{ label: 'People', to: '/admin/people' }, { label: 'Import' }]}
      />
      <div className={cn('stagger', layout.stack)}>
        <Panel
          title="1 · The file"
          description="One row per person. Every row is checked first; nothing is created unless all rows are right."
          actions={
            <Button size="sm" variant="outline" onClick={template}>
              <Download aria-hidden />
              Template
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="Who"
              value={kind}
              onChange={(k) => {
                setKind(k);
                setResult(null);
              }}
              options={[
                { value: 'STUDENT', label: 'Students' },
                { value: 'TEACHER', label: 'Teachers' },
              ]}
            />
            <input
              ref={file}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setCsv(await f.text());
                setResult(null);
                e.target.value = '';
              }}
            />
            <Button size="sm" variant="soft" onClick={() => file.current?.click()}>
              <FileUp aria-hidden />
              Choose a CSV file
            </Button>
            <span className={text.meta}>or paste below</span>
          </div>
          <p className={cn('mt-4', text.meta)}>
            Columns:{' '}
            {COLUMNS[kind].map((c) => (c.required ? c.head : `${c.head} (optional)`)).join(', ')}.{' '}
            {kind === 'STUDENT'
              ? 'Class is PROGRAM/LABEL/SECTION, e.g. DCHE/2024-27/A.'
              : 'Department is its code, e.g. CHE.'}{' '}
            New accounts have no password: people set one with “Forgot password”.
          </p>
          <Textarea
            aria-label="CSV"
            rows={6}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setResult(null);
            }}
            placeholder={COLUMNS[kind].map((c) => c.head).join(',')}
            className="mt-3 font-mono text-sm"
          />
        </Panel>

        {csv.trim() && (
          <Panel
            title={`2 · Check ${rows.length} row${rows.length === 1 ? '' : 's'}`}
            description={
              missing.length
                ? `Missing column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`
                : result
                  ? result.errors.length
                    ? `${result.errors.length} problem${result.errors.length === 1 ? '' : 's'} in ${result.total - result.valid} row${result.total - result.valid === 1 ? '' : 's'}. Fix the file and check again.`
                    : done
                      ? `Created ${result.created} account${result.created === 1 ? '' : 's'}.`
                      : `All ${result.valid} rows are ready.`
                  : 'Check the rows against existing accounts and classes.'
            }
            actions={
              done ? (
                <Button asChild size="sm">
                  <Link to="/admin/people" search={{ kind }}>
                    See them
                  </Link>
                </Button>
              ) : result && !result.errors.length ? (
                <Button
                  size="sm"
                  disabled={run.isPending}
                  onClick={() => run.mutate({ kind, rows, dryRun: false })}
                >
                  Import {rows.length} {kind === 'STUDENT' ? 'students' : 'teachers'}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={run.isPending || !!missing.length || !rows.length}
                  onClick={() => run.mutate({ kind, rows, dryRun: true })}
                >
                  Check rows
                </Button>
              )
            }
            flush
          >
            <DataTable
              className="max-h-[480px] overflow-y-auto"
              head={
                <>
                  <Th>Row</Th>
                  <Th>Name</Th>
                  <Th>Username</Th>
                  <Th>Email</Th>
                  <Th>Number</Th>
                  <Th>{kind === 'STUDENT' ? 'Class' : 'Department'}</Th>
                  <Th>Check</Th>
                </>
              }
            >
              {rows.slice(0, 500).map((r, i) => {
                const errs = errorsByRow.get(i + 2) ?? [];
                return (
                  <Tr key={i} className={errs.length ? 'bg-danger-soft' : undefined}>
                    <Td>
                      <Mono>{i + 2}</Mono>
                    </Td>
                    <Td>{r.fullName}</Td>
                    <Td>
                      <Mono>{r.username}</Mono>
                    </Td>
                    <Td>{r.email}</Td>
                    <Td>
                      <Mono>{r.number}</Mono>
                    </Td>
                    <Td>{kind === 'STUDENT' ? r.batch : r.department}</Td>
                    <Td className="whitespace-normal">
                      {!result ? (
                        <span className="text-ink-faint">—</span>
                      ) : errs.length ? (
                        <span className="flex items-start gap-1.5 text-danger">
                          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                          {errs.map((e) => `${e.field}: ${e.message}`).join(' · ')}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-success">
                          {done ? (
                            <CircleCheck className="size-4" aria-hidden />
                          ) : (
                            <Dot tone="ok" />
                          )}
                          {done ? 'Created' : 'Ready'}
                        </span>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </DataTable>
          </Panel>
        )}
      </div>
    </>
  );
}
