import type { TeacherResource } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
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
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { surface, text } from '@/design/system';
import { teacherQueries, useCreateResource, useUpdateResource } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export type Kind = 'PAGE' | 'FILE' | 'URL' | 'VIDEO';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'PAGE', label: 'Reading' },
  { value: 'FILE', label: 'PDF notes' },
  { value: 'URL', label: 'Link' },
  { value: 'VIDEO', label: 'Video' },
];

/**
 * Add notes (a reading or PDF) or a link (a web page or video) to one module. `kinds` says which
 * kinds to offer; the first is picked to start with.
 */
export function ResourceDialog({
  courseId,
  sectionId,
  kinds,
  open,
  onOpenChange,
}: {
  courseId: string;
  sectionId: string;
  kinds: Kind[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const notes = kinds.includes('PAGE') || kinds.includes('FILE');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={notes ? 'Add notes' : 'Add a link or video'}
        description={
          notes
            ? 'Published notes notify your students. Students read PDF notes in the app and can download them.'
            : 'Lab resources, references and videos. Published links notify your students.'
        }
        className="max-w-[560px]"
      >
        {open && (
          <ResourceForm
            courseId={courseId}
            sectionId={sectionId}
            kinds={kinds}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Edit a reading in place: its kind stays, everything else can change. */
export function EditResourceDialog({
  id,
  open,
  onOpenChange,
}: {
  id: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const q = useQuery({ ...teacherQueries.resource(id), enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Edit"
        description="Students see the change straight away."
        className="max-w-[560px]"
      >
        {!q.data ? (
          <Skeleton className="h-72 rounded-tile" />
        ) : (
          <ResourceForm key={q.data.id} editing={q.data} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResourceForm({
  courseId,
  sectionId = '',
  kinds = ['PAGE', 'FILE', 'URL', 'VIDEO'],
  editing,
  onDone,
}: {
  courseId?: string;
  sectionId?: string;
  kinds?: Kind[];
  editing?: TeacherResource;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<Kind>((editing?.kind as Kind) ?? kinds[0]!);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [body, setBody] = useState(editing?.body ?? '');
  const [url, setUrl] = useState(editing?.url ?? '');
  const [minutes, setMinutes] = useState(editing?.minutes ? String(editing.minutes) : '');
  const [publish, setPublish] = useState(true);
  const pdf = usePdfUpload('note');
  const create = useCreateResource(courseId ?? '');
  const update = useUpdateResource();
  const pending = create.isPending || update.isPending || pdf.busy;

  const link = kind === 'URL' || kind === 'VIDEO';
  const urlBad = link && !!url && !/^https?:\/\//i.test(url);
  const hasContent =
    kind === 'PAGE'
      ? !!body.trim()
      : kind === 'FILE'
        ? !!pdf.fileId || !!editing?.file
        : !!url.trim() && !urlBad;
  const ready = !!title.trim() && hasContent && !pdf.busy;
  const mins = minutes ? Number(minutes) : null;

  const submit = () => {
    if (!ready) return;
    const fail = (e: unknown) => toast.error(actionError(e));
    if (editing) {
      update.mutate(
        {
          id: editing.id,
          title,
          minutes: mins,
          ...(kind === 'PAGE' ? { body } : {}),
          ...(link ? { url } : {}),
          ...(kind === 'FILE' && pdf.fileId ? { fileId: pdf.fileId } : {}),
        },
        {
          onSuccess: () => {
            toast.success('Saved');
            onDone();
          },
          onError: fail,
        },
      );
      return;
    }
    create.mutate(
      {
        sectionId,
        title,
        kind,
        body: kind === 'PAGE' ? body : '',
        url: link ? url : '',
        fileId: kind === 'FILE' ? pdf.fileId : null,
        minutes: mins,
        publish,
      },
      {
        onSuccess: () => {
          toast.success(publish ? 'Published to students' : 'Saved as a draft');
          onDone();
        },
        onError: fail,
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
      {!editing && kinds.length > 1 && (
        <Segmented
          label="Kind"
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (k !== 'FILE') pdf.reset();
          }}
          options={KINDS.filter((k) => kinds.includes(k.value))}
        />
      )}
      <FormField id="res-title" label="Title">
        <Input
          id="res-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === 'FILE' ? 'e.g. Unit 2 notes: process scheduling' : undefined}
        />
      </FormField>
      {kind === 'PAGE' ? (
        <FormField
          id="res-body"
          label="Text"
          hint="Markdown: # headings, **bold**, lists and code blocks."
        >
          <Textarea
            id="res-body"
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-mono text-md"
          />
        </FormField>
      ) : kind === 'FILE' ? (
        <div className="grid gap-2">
          <span className={text.label}>{editing?.file ? 'PDF' : 'Notes (PDF)'}</span>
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
            prompt={editing?.file ? 'Drop a new PDF to replace it' : undefined}
          />
        </div>
      ) : (
        <FormField
          id="res-url"
          label="Link"
          error={urlBad ? 'Use a link that starts with https://' : undefined}
        >
          <Input
            id="res-url"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
            aria-invalid={urlBad}
          />
        </FormField>
      )}
      <FormField id="res-minutes" label="Minutes to finish (optional)">
        <Input
          id="res-minutes"
          type="number"
          min={1}
          max={600}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="w-32"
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
          <Button type="button" variant="outline" disabled={create.isPending || update.isPending}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!ready || pending}>
          {create.isPending || update.isPending
            ? 'Saving…'
            : editing
              ? 'Save'
              : publish
                ? 'Publish'
                : 'Save draft'}
        </Button>
      </DialogActions>
    </form>
  );
}
