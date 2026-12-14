import type { TeacherAssignmentItem } from '@ailab/contracts';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { PdfUploadField, usePdfUpload } from '@/components/files/pdf-upload-field';
import { actionError } from '@/components/review/review-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { IconTile } from '@/components/ui/icon-tile';
import { Input, Textarea } from '@/components/ui/input';
import { surface, text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { useUpdateAssignment } from '@/lib/teacher';
import { cn } from '@/lib/utils';

/** An ISO time as a datetime-local input value, in the viewer's time zone. */
export function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Change an assignment the class already has: the wording, deadline, marks, attempts or the
 * question PDF. Moving the deadline notifies the class.
 */
export function EditAssignmentDialog({
  a,
  open,
  onOpenChange,
}: {
  a: TeacherAssignmentItem;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Edit assignment"
        description="Students see changes straight away; a new due date also notifies them."
        className="max-w-[600px]"
      >
        {open && <Form a={a} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Form({ a, onDone }: { a: TeacherAssignmentItem; onDone: () => void }) {
  const update = useUpdateAssignment();
  const pdf = usePdfUpload('question');
  const [title, setTitle] = useState(a.title);
  const [due, setDue] = useState(toLocalInput(a.dueAt));
  const [marks, setMarks] = useState(String(a.maxMarks));
  const [attempts, setAttempts] = useState(String(a.maxAttempts));
  const [instructions, setInstructions] = useState(a.instructions);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hasPdf = !!a.questionFile || !!pdf.fileId;

  const submit = () => {
    const e: Record<string, string> = {};
    if (title.trim().length < 3) e.title = 'Give the assignment a title.';
    const dueAt = new Date(due);
    if (Number.isNaN(dueAt.getTime())) e.dueAt = 'Pick a date and time.';
    const m = Number(marks);
    if (!Number.isInteger(m) || m < 1 || m > 1000) e.maxMarks = 'Whole marks, 1 to 1000.';
    if (!hasPdf && !instructions.trim()) e.instructions = 'Type or paste the questions.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const dueChanged = toLocalInput(a.dueAt) !== due;
    update.mutate(
      {
        id: a.id,
        title,
        maxMarks: m,
        maxAttempts: Number(attempts),
        instructions,
        ...(dueChanged ? { dueAt: dueAt.toISOString() } : {}),
        ...(pdf.fileId ? { fileId: pdf.fileId } : {}),
      },
      {
        onSuccess: () => {
          toast.success(dueChanged ? 'Saved. Students were told about the new date.' : 'Saved');
          onDone();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fieldErrors.length)
            setErrors(Object.fromEntries(err.fieldErrors.map((f) => [f.path, f.message])));
          toast.error(actionError(err));
        },
      },
    );
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <FormField id="ea-title" label="Title" error={errors.title}>
        <Input id="ea-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem_8rem]">
        <FormField id="ea-due" label="Due" error={errors.dueAt}>
          <Input
            id="ea-due"
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </FormField>
        <FormField id="ea-marks" label="Marks" error={errors.maxMarks}>
          <Input
            id="ea-marks"
            type="number"
            min={1}
            max={1000}
            value={marks}
            onChange={(e) => setMarks(e.target.value)}
          />
        </FormField>
        <FormField id="ea-attempts" label="Attempts">
          <Input
            id="ea-attempts"
            type="number"
            min={1}
            max={5}
            value={attempts}
            onChange={(e) => setAttempts(e.target.value)}
          />
        </FormField>
      </div>
      <div className="grid gap-2">
        <span className={text.label}>Question paper (PDF)</span>
        {a.questionFile && pdf.upload.state === 'idle' && (
          <div className={cn(surface.well, 'flex items-center gap-3 px-4 py-3')}>
            <IconTile icon={FileText} size="sm" />
            <span className={cn(text.bodyStrong, 'min-w-0 flex-1 truncate')}>
              {a.questionFile.filename}
            </span>
            <span className={text.meta}>Upload below to replace it</span>
          </div>
        )}
        <PdfUploadField
          pdf={pdf}
          error={errors.fileId}
          prompt={a.questionFile ? 'Drop a new PDF to replace it' : 'Add a PDF (optional)'}
        />
      </div>
      <FormField
        id="ea-instructions"
        label={hasPdf ? 'Note above the PDF (optional)' : 'Questions'}
        error={errors.instructions}
      >
        <Textarea
          id="ea-instructions"
          rows={hasPdf ? 3 : 8}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </FormField>
      <DialogActions>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={update.isPending}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={update.isPending || pdf.busy}>
          {update.isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </DialogActions>
    </form>
  );
}
