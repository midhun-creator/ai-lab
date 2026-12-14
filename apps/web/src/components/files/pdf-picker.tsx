import { CircleCheck, FileText, FileUp, X } from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { PdfUploadFlow } from './pdf-upload-flow';
import { text } from '@/design/system';
import { checkPdf, formatBytes } from '@/lib/files';
import { cn } from '@/lib/utils';

/**
 * Choose one PDF: click or drop it on the area. Once chosen it shows as a file row with its
 * size and a status line. While it uploads (`progress` 0…1) the row becomes the upload flow:
 * the file rides into the tray as it uploads, drops in when `done`, then settles back into
 * the row with a check.
 * The file is checked here (PDF, size) before the caller sees it.
 */
export function PdfPicker({
  file,
  onChange,
  progress = null,
  status,
  done,
  error,
  disabled,
  prompt = 'Choose a PDF or drop it here',
}: {
  file: { name: string; size: number } | null;
  onChange: (file: File | null) => void;
  progress?: number | null;
  status?: ReactNode;
  /** The file is safely uploaded. */
  done?: boolean;
  error?: string | null;
  disabled?: boolean;
  prompt?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = error ?? problem;
  // Keep the flow on screen briefly after the upload completes, so the drop-in plays out.
  const uploading = progress != null && !done;
  const [landing, setLanding] = useState(false);
  const wasUploading = useRef(false);
  useEffect(() => {
    if (uploading) wasUploading.current = true;
    else if (done && wasUploading.current) {
      wasUploading.current = false;
      setLanding(true);
      const t = window.setTimeout(() => setLanding(false), 1300);
      return () => window.clearTimeout(t);
    }
  }, [uploading, done]);

  const take = (f: File | undefined) => {
    if (!f) return;
    const issue = checkPdf(f);
    setProblem(issue);
    if (!issue) onChange(f);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) take(e.dataTransfer.files[0]);
  };

  return (
    <div className="grid gap-2">
      {file && (uploading || landing) ? (
        <PdfUploadFlow
          file={file}
          state={uploading ? 'uploading' : 'done'}
          progress={progress ?? 0}
          status={typeof status === 'string' ? status : undefined}
          className="animate-pop-in"
        />
      ) : file ? (
        <div className="animate-pop-in flex items-center gap-4 rounded-tile border border-line-soft bg-shell/60 p-4">
          <IconTile icon={done ? CircleCheck : FileText} tone={done ? 'sage' : 'accent'} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className={cn(text.bodyStrong, 'truncate')}>{file.name}</span>
              <span className={cn(text.meta, 'shrink-0 tabular')}>{formatBytes(file.size)}</span>
            </div>
            {status && (
              <p className={cn(text.meta, 'mt-1.5')} aria-live="polite">
                {status}
              </p>
            )}
          </div>
          {!disabled && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Remove file"
              onClick={() => {
                setProblem(null);
                onChange(null);
              }}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      ) : (
        <label
          htmlFor={id}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cn(
            'flex cursor-pointer flex-col items-center gap-3 rounded-tile border border-dashed border-line-strong bg-shell/40 px-6 py-10 text-center transition-[background-color,border-color] duration-[var(--dur-quick)] hover:border-accent hover:bg-accent-soft/40',
            over && 'border-accent bg-accent-soft/60',
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          <IconTile icon={FileUp} size="lg" className={cn(over && 'animate-pop-in')} />
          <span className={text.rowTitle}>{prompt}</span>
          <span className={text.meta}>PDF only · up to 10 MB</span>
        </label>
      )}
      <input
        ref={input}
        id={id}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {shown && (
        <p role="alert" className="text-sm text-danger">
          {shown}
        </p>
      )}
    </div>
  );
}
