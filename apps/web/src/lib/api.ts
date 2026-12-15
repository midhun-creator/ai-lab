import { ERROR_MESSAGES, ErrorCode, type FieldError, type Problem } from '@ailab/contracts';

/** Error thrown for every non-2xx response, carrying the server's problem details. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fieldErrors: FieldError[] = [],
    readonly traceId?: string,
  ) {
    super(message);
  }

  static network() {
    return new ApiError(
      0,
      ErrorCode.SERVICE_UNAVAILABLE,
      'Cannot reach the server. Check your connection.',
    );
  }
}

/**
 * Token store. The access token lives only in memory (never localStorage);
 * the refresh token is an httpOnly cookie the browser sends to /v1/auth/*.
 */
let accessToken: string | null = null;
let onSessionEnded: (() => void) | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export const tokens = {
  set(token: string | null) {
    accessToken = token;
  },
  get() {
    return accessToken;
  },
  onSessionEnded(cb: () => void) {
    onSessionEnded = cb;
  },
};

async function parse(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const text = await res.text();
  return text ? JSON.parse(text) : undefined;
}

function toApiError(status: number, body: unknown): ApiError {
  const p = body as Partial<Problem> | undefined;
  const code = (p?.code ?? (status >= 500 ? 'INTERNAL' : 'BAD_REQUEST')) as ErrorCode;
  return new ApiError(status, code, p?.detail ?? ERROR_MESSAGES[code], p?.errors ?? [], p?.traceId);
}

/** Refreshes the access token once, even when many requests fail at the same moment. */
export function refreshAccessToken(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/v1/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
        if (res.ok) {
          const body = (await res.json()) as { accessToken: string };
          tokens.set(body.accessToken);
          return true;
        }
        const problem = (await parse(res)) as Partial<Problem> | undefined;
        // Another tab rotated the cookie a moment ago: wait briefly and use the new cookie.
        if (problem?.detail?.includes('elsewhere') && attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return false;
      } catch {
        return false;
      }
    }
    return false;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Skip the automatic refresh-and-retry (used by auth endpoints). */
  noRetry?: boolean;
  /** Let the request finish while the page unloads (exam reports). */
  keepalive?: boolean;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const send = () => {
    const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    return fetch(`/v1${path}`, {
      method: opts.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
      keepalive: opts.keepalive,
    });
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && !opts.noRetry) {
      if (await refreshAccessToken()) {
        res = await send();
      } else {
        tokens.set(null);
        onSessionEnded?.();
      }
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw ApiError.network();
  }

  const body = await parse(res).catch(() => undefined);
  if (!res.ok) throw toApiError(res.status, body);
  return body as T;
}

/**
 * Downloads a file the API builds (an export), with the same sign-in and refresh as `api`,
 * and hands it to the browser as a download. Errors come back as ApiError, like `api`.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  const send = () =>
    fetch(`/v1${path}`, {
      headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
      credentials: 'same-origin',
    });
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && (await refreshAccessToken())) res = await send();
  } catch {
    throw ApiError.network();
  }
  if (!res.ok) throw toApiError(res.status, await parse(res).catch(() => undefined));
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
