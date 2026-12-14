import {
  ERROR_MESSAGES,
  type ErrorCode,
  type FilePurpose,
  type FileRef,
  MAX_PDF_BYTES,
} from '@ailab/contracts';
import { useEffect, useState } from 'react';
import { ApiError, refreshAccessToken, tokens } from './api';

/** "2.4 MB", "830 KB". */
export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Checks a chosen file before uploading; returns the problem in plain words, or null. */
export function checkPdf(file: File): string | null {
  const looksPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!looksPdf) return 'Choose a PDF file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_PDF_BYTES) return `PDFs can be up to ${formatBytes(MAX_PDF_BYTES)}.`;
  return null;
}

function send(
  file: File,
  purpose: FilePurpose,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    // XMLHttpRequest, not fetch: it reports upload progress.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/v1/files?purpose=${purpose}`);
    xhr.setRequestHeader('content-type', 'application/pdf');
    xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    xhr.setRequestHeader('accept', 'application/json');
    const token = tokens.get();
    if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: unknown;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        body = undefined;
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(ApiError.network());
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/**
 * Uploads one PDF to private storage and returns its reference. `onProgress` gets 0…1 as the
 * bytes go up. The server checks the file again (a real PDF, at most 10 MB).
 */
export async function uploadPdf(
  file: File,
  purpose: FilePurpose,
  onProgress: (fraction: number) => void = () => {},
  signal?: AbortSignal,
): Promise<FileRef> {
  let res = await send(file, purpose, onProgress, signal);
  if (res.status === 401 && (await refreshAccessToken())) {
    onProgress(0);
    res = await send(file, purpose, onProgress, signal);
  }
  if (res.status >= 200 && res.status < 300) return res.body as FileRef;
  const p = res.body as { code?: ErrorCode; detail?: string } | undefined;
  const code = (p?.code && p.code in ERROR_MESSAGES ? p.code : 'BAD_REQUEST') as ErrorCode;
  const detail =
    res.status === 413
      ? `PDFs can be up to ${formatBytes(MAX_PDF_BYTES)}.`
      : (p?.detail ?? ERROR_MESSAGES[code]);
  throw new ApiError(res.status, code, detail, [], undefined);
}

/**
 * A stored PDF as a local object URL, for showing it in the page. The file needs the
 * signed-in user's token, so it is fetched like any API call; the URL is released on unmount.
 */
export function usePdfUrl(fileId: string | null) {
  return useFileUrl(fileId ? `/v1/files/${fileId}` : null);
}

/** Any protected file (a PDF, a chat picture) as a local object URL; released on unmount. */
export function useFileUrl(path: string | null) {
  const [state, setState] = useState<{ url: string | null; error: boolean; loading: boolean }>({
    url: null,
    error: false,
    loading: !!path,
  });
  useEffect(() => {
    if (!path) return;
    let url: string | null = null;
    const ctrl = new AbortController();
    setState({ url: null, error: false, loading: true });
    const get = () =>
      fetch(path, {
        headers: tokens.get() ? { authorization: `Bearer ${tokens.get()}` } : {},
        credentials: 'same-origin',
        signal: ctrl.signal,
      });
    (async () => {
      try {
        let res = await get();
        if (res.status === 401 && (await refreshAccessToken())) res = await get();
        if (!res.ok) throw new Error(String(res.status));
        url = URL.createObjectURL(await res.blob());
        setState({ url, error: false, loading: false });
      } catch (e) {
        if ((e as Error).name !== 'AbortError')
          setState({ url: null, error: true, loading: false });
      }
    })();
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return state;
}
