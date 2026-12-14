import type { FilePurpose, FileRef } from '@ailab/contracts';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { uploadPdf } from '@/lib/files';
import { PdfPicker } from './pdf-picker';

type Upload =
  | { state: 'idle' }
  | { state: 'uploading'; file: File; progress: number }
  | { state: 'done'; file: File; ref: FileRef }
  | { state: 'failed'; file: File; message: string };

/**
 * A PDF chosen and uploaded straight away (so saving the form is instant). `fileId` is the
 * uploaded file once it is safely stored; until then it is null.
 */
export function usePdfUpload(purpose: FilePurpose) {
  const [upload, setUpload] = useState<Upload>({ state: 'idle' });
  const choose = async (f: File | null) => {
    if (!f) return setUpload({ state: 'idle' });
    setUpload({ state: 'uploading', file: f, progress: 0 });
    try {
      const ref = await uploadPdf(f, purpose, (p) =>
        setUpload((u) => (u.state === 'uploading' && u.file === f ? { ...u, progress: p } : u)),
      );
      setUpload((u) =>
        u.state === 'uploading' && u.file === f ? { state: 'done', file: f, ref } : u,
      );
    } catch (e) {
      setUpload({
        state: 'failed',
        file: f,
        message: e instanceof ApiError ? e.message : "Couldn't upload. Try again.",
      });
    }
  };
  return {
    upload,
    choose,
    reset: () => setUpload({ state: 'idle' }),
    fileId: upload.state === 'done' ? upload.ref.id : null,
    busy: upload.state === 'uploading',
  };
}

/** The picker wired to `usePdfUpload`. */
export function PdfUploadField({
  pdf,
  error,
  doneText = 'Uploaded. Students will see this PDF.',
  prompt,
}: {
  pdf: ReturnType<typeof usePdfUpload>;
  error?: string;
  doneText?: string;
  prompt?: string;
}) {
  const u = pdf.upload;
  return (
    <PdfPicker
      file={u.state === 'idle' ? null : u.file}
      onChange={(f) => void pdf.choose(f)}
      progress={u.state === 'uploading' ? u.progress : u.state === 'done' ? 1 : null}
      done={u.state === 'done'}
      status={
        u.state === 'uploading'
          ? `Uploading… ${Math.round(u.progress * 100)}%`
          : u.state === 'done'
            ? doneText
            : undefined
      }
      error={u.state === 'failed' ? u.message : error}
      prompt={prompt}
    />
  );
}
