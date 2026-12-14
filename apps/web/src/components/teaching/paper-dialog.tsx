import type { ExamKind, TeacherPaper } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { FileText, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { EXAM_LOOK } from '@/components/learning/exam-meta';
import { PdfUploadField, usePdfUpload } from '@/components/files/pdf-upload-field';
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
import { IconTile } from '@/components/ui/icon-tile';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { field, surface, text } from '@/design/system';
import { teacherQueries, useCreatePaper, useUpdatePaper } from '@/lib/teacher';
import { cn } from '@/lib/utils';

type Mode = 'PDF' | 'TEXT';

/**
 * Add a past question paper (a scanned PDF or typed questions), or with `editId` change one.
 * Without `open`, it brings its own button.
 */
export function PaperDialog({
  courseId,
  editId,
  open: controlled,
  onOpenChange,
}: {
  courseId: string;
  editId?: string;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const q = useQuery({ ...teacherQueries.paper(editId ?? ''), enabled: !!editId && open });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!editId && (
        <DialogTrigger asChild>
          <Button size="sm">
            <Plus aria-hidden /> Question paper
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        title={editId ? 'Edit question paper' : 'Add a question paper'}
        description="Upload the paper as a PDF, or type the questions (Markdown is fine)."
        className="max-w-[560px]"
      >
        {!open ? null : editId && !q.data ? (
          <Skeleton className="h-80 rounded-tile" />
        ) : (
          <Form
            key={q.data?.id ?? 'new'}
            courseId={courseId}
            editing={q.data}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Form({
  courseId,
  editing,
  onDone,
}: {
  courseId: string;
  editing?: TeacherPaper;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode>(editing && !editing.file ? 'TEXT' : 'PDF');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [kind, setKind] = useState<ExamKind>(editing?.kind ?? 'INTERNAL');
  const [heldOn, setHeldOn] = useState(editing?.heldOn ?? '');
  const [duration, setDuration] = useState(String(editing?.durationMinutes ?? 90));
  const [maxMarks, setMaxMarks] = useState(String(editing?.maxMarks ?? 50));
  const [body, setBody] = useState(editing?.body ?? '');
  const [publish, setPublish] = useState(true);
  const pdf = usePdfUpload('paper');
  const create = useCreatePaper(courseId);
  const update = useUpdatePaper();
  const saving = create.isPending || update.isPending;
  const fileId = mode === 'PDF' ? (pdf.fileId ?? editing?.file?.id ?? null) : null;
  const ready =
    !!title.trim() &&
    !!heldOn &&
    (mode === 'PDF' ? !!fileId : !!body.trim()) &&
    Number(duration) >= 10 &&
    Number(maxMarks) >= 1 &&
    !pdf.busy;

  const submit = () => {
    if (!ready) return;
    const fields = {
      title,
      kind,
      heldOn,
      durationMinutes: Number(duration),
      maxMarks: Number(maxMarks),
      body,
      fileId,
    };
    const onError = (err: unknown) => toast.error(actionError(err));
    if (editing)
      update.mutate(
        { id: editing.id, ...fields },
        {
          onSuccess: () => {
            toast.success('Paper saved');
            onDone();
          },
          onError,
        },
      );
    else
      create.mutate(
        { ...fields, publish },
        {
          onSuccess: () => {
            toast.success(publish ? 'Paper published' : 'Paper saved, hidden');
            onDone();
          },
          onError,
        },
      );
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Segmented
        label="Paper"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'PDF', label: 'Upload a PDF' },
          { value: 'TEXT', label: 'Type the questions' },
        ]}
      />
      <FormField id="paper-title" label="Title">
        <Input
          id="paper-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Internal test 1, 2026"
        />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField id="paper-kind" label="Exam">
          <select
            id="paper-kind"
            className={field}
            value={kind}
            onChange={(e) => setKind(e.target.value as ExamKind)}
          >
            {(Object.keys(EXAM_LOOK) as ExamKind[]).map((k) => (
              <option key={k} value={k}>
                {EXAM_LOOK[k].label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="paper-date" label="Held on">
          <Input
            id="paper-date"
            type="date"
            value={heldOn}
            onChange={(e) => setHeldOn(e.target.value)}
          />
        </FormField>
        <FormField id="paper-duration" label="Minutes">
          <Input
            id="paper-duration"
            type="number"
            min={10}
            max={600}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </FormField>
        <FormField id="paper-marks" label="Marks">
          <Input
            id="paper-marks"
            type="number"
            min={1}
            max={1000}
            value={maxMarks}
            onChange={(e) => setMaxMarks(e.target.value)}
          />
        </FormField>
      </div>
      {mode === 'PDF' && (
        <div className="grid gap-2">
          {editing?.file && pdf.upload.state === 'idle' && (
            <div className={cn(surface.well, 'flex items-center gap-3 px-4 py-3')}>
              <IconTile icon={FileText} size="sm" />
              <span className={cn(text.bodyStrong, 'min-w-0 flex-1 truncate')}>
                {editing.file.filename}
              </span>
              <span className={text.meta}>Upload below to replace it</span>
            </div>
          )}
          <PdfUploadField
            pdf={pdf}
            prompt={
              editing?.file ? 'Drop a new PDF to replace it' : 'Choose the paper or drop it here'
            }
          />
        </div>
      )}
      <FormField
        id="paper-body"
        label={mode === 'PDF' ? 'Note for students (optional)' : 'Questions'}
      >
        <Textarea
          id="paper-body"
          rows={mode === 'PDF' ? 3 : 8}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={cn(mode === 'TEXT' && 'font-mono text-md')}
        />
      </FormField>
      {!editing && (
        <label className="flex items-center justify-between gap-3">
          <span className={text.body}>Publish now</span>
          <Switch checked={publish} onCheckedChange={setPublish} aria-label="Publish now" />
        </label>
      )}
      <DialogActions>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={saving}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!ready || saving}>
          {saving ? 'Saving…' : editing ? 'Save' : 'Add paper'}
        </Button>
      </DialogActions>
    </form>
  );
}
