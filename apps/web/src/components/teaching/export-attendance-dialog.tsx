import type { AttendanceExportSummary } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Info } from 'lucide-react';
import { useState } from 'react';
import { actionError } from '@/components/review/review-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { surface, text } from '@/design/system';
import { api, ApiError, downloadFile } from '@/lib/api';
import { cn } from '@/lib/utils';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Download saved attendance as an Excel workbook: this session (when opened from a roll
 * sheet) or a date range. Before downloading it says what is in it and what is left out,
 * so unsaved registers never go out as blanks.
 */
export function ExportAttendanceDialog({
  courseId,
  sessionId,
  sessionSaved = true,
  unsavedChanges = false,
}: {
  courseId: string;
  /** The roll sheet's session; without it only a range can be chosen. */
  sessionId?: string;
  sessionSaved?: boolean;
  /** Marks changed on screen but not saved yet. */
  unsavedChanges?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'session' | 'range'>(sessionId ? 'session' : 'range');
  const today = new Date();
  const [from, setFrom] = useState(day(new Date(today.getTime() - 29 * 864e5)));
  const [to, setTo] = useState(day(today));
  const [busy, setBusy] = useState(false);

  const params =
    mode === 'session' && sessionId
      ? `sessionId=${sessionId}`
      : `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const rangeError =
    mode === 'range' && (!from || !to)
      ? 'Choose both days.'
      : mode === 'range' && to < from
        ? 'The last day must be on or after the first.'
        : null;
  const summary = useQuery({
    queryKey: ['teacher', 'class', courseId, 'attendance-export', params],
    queryFn: () =>
      api<AttendanceExportSummary>(
        `/teacher/classes/${courseId}/attendance/export/summary?${params}`,
      ),
    enabled: open && !rangeError,
  });
  const s = summary.data;

  async function download() {
    setBusy(true);
    try {
      const name = await downloadFile(
        `/teacher/classes/${courseId}/attendance/export?${params}`,
        s?.filename ?? 'attendance.xlsx',
      );
      toast.success('Attendance exported', { description: name });
      setOpen(false);
    } catch (e) {
      toast.error(actionError(e, "Couldn't export. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <FileSpreadsheet aria-hidden /> Export to Excel
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Export attendance"
        description="An Excel workbook of saved registers: one row per student, one column per session, with totals."
      >
        <div className="grid gap-4">
          {sessionId && (
            <Segmented
              label="What to export"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'session', label: 'This session' },
                { value: 'range', label: 'Date range' },
              ]}
            />
          )}
          {mode === 'range' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="export-from" label="From">
                <Input
                  id="export-from"
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </FormField>
              <FormField id="export-to" label="To" error={rangeError ?? undefined}>
                <Input
                  id="export-to"
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => setTo(e.target.value)}
                  aria-invalid={!!rangeError}
                />
              </FormField>
            </div>
          )}
          {mode === 'session' && unsavedChanges && sessionSaved && (
            <Note tone="warning">
              You have changes on this sheet that aren't saved. The export holds the saved register;
              save first to include them.
            </Note>
          )}
          {!rangeError && (
            <div className={cn(surface.well, 'px-4 py-3')} aria-live="polite">
              {summary.isPending ? (
                <Skeleton className="h-5 w-56" />
              ) : summary.isError ? (
                <p className="text-sm text-danger">
                  {summary.error instanceof ApiError
                    ? summary.error.message
                    : "Couldn't check what's saved."}
                </p>
              ) : s && s.saved === 0 ? (
                <p className={text.body}>
                  {mode === 'session'
                    ? "This session's attendance hasn't been saved yet. Take and save the register first."
                    : s.unsaved
                      ? `No saved attendance in this range. ${s.unsaved} session${s.unsaved === 1 ? ' has' : 's have'} not been taken yet.`
                      : 'No sessions in this range.'}
                </p>
              ) : s ? (
                <div className="grid gap-1">
                  <p className={text.bodyStrong}>
                    {s.saved} saved session{s.saved === 1 ? '' : 's'} · {s.students} student
                    {s.students === 1 ? '' : 's'}
                  </p>
                  {s.unsaved > 0 && (
                    <p className={text.meta}>
                      {s.unsaved} session{s.unsaved === 1 ? '' : 's'} not taken yet{' '}
                      {s.unsaved === 1 ? 'is' : 'are'} left out.
                    </p>
                  )}
                  <p className={cn(text.meta, 'truncate')}>{s.filename}</p>
                </div>
              ) : null}
            </div>
          )}
        </div>
        <DialogActions>
          <DialogClose asChild>
            <Button variant="outline" disabled={busy}>
              Cancel
            </Button>
          </DialogClose>
          <Button onClick={download} disabled={busy || !!rangeError || !s || s.saved === 0}>
            {busy ? 'Preparing…' : 'Download .xlsx'}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

function Note({ tone, children }: { tone: 'warning'; children: React.ReactNode }) {
  return (
    <p
      className={cn(
        'flex gap-2 rounded-tile px-3 py-2.5 text-sm',
        tone === 'warning' && 'bg-warning-soft text-warning',
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
