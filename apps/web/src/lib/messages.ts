import {
  type ConversationDetail,
  type CreateGroupRequest,
  ERROR_MESSAGES,
  type ErrorCode,
  type Inbox,
  MAX_MESSAGE_FILE_BYTES,
  MESSAGE_FILE_TYPES,
  type MessageAttachment,
  type MessageDirectory,
  type MessageItem,
  type MessagePage,
  type MessageStreamEvent,
  type Person,
  type UpdateConversationRequest,
} from '@ailab/contracts';
import {
  type InfiniteData,
  infiniteQueryOptions,
  queryOptions,
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { api, ApiError, refreshAccessToken, tokens } from './api';
import { formatBytes } from './files';

/*
 * Messages on the web: one data layer for students and teachers. The inbox and each thread
 * live in the query cache; a live stream (GET /v1/messages/stream) pushes changes into it.
 * When the stream is down, queries poll instead, so nothing depends on it to be correct.
 */

/* ───────────── Live connection state ───────────── */

type Live = 'connecting' | 'live' | 'offline';
let live: Live = 'connecting';
const liveSubs = new Set<() => void>();
function setLive(v: Live) {
  if (v === live) return;
  live = v;
  liveSubs.forEach((f) => f());
}
export function useLiveState() {
  return useSyncExternalStore(
    (f) => (liveSubs.add(f), () => liveSubs.delete(f)),
    () => live,
  );
}
const poll = (ms: number) => () => (live === 'live' ? false : ms);

/* ───────────── Who is typing ───────────── */

const typing = new Map<string, Map<string, { name: string; until: number }>>();
const typingSubs = new Set<() => void>();
let typingVersion = 0;
function bumpTyping() {
  typingVersion++;
  typingSubs.forEach((f) => f());
}
function noteTyping(conversationId: string, user: { id: string; name: string }) {
  const m = typing.get(conversationId) ?? new Map();
  m.set(user.id, { name: user.name, until: Date.now() + 4500 });
  typing.set(conversationId, m);
  bumpTyping();
  setTimeout(bumpTyping, 4600);
}
function stopTyping(conversationId: string, userId: string) {
  if (typing.get(conversationId)?.delete(userId)) bumpTyping();
}
/** Names of people typing in a conversation right now. */
export function useTyping(conversationId: string | undefined): string[] {
  useSyncExternalStore(
    (f) => (typingSubs.add(f), () => typingSubs.delete(f)),
    () => typingVersion,
  );
  if (!conversationId) return [];
  const now = Date.now();
  return [...(typing.get(conversationId)?.values() ?? [])]
    .filter((t) => t.until > now)
    .map((t) => t.name);
}

/* ───────────── Queries ───────────── */

export const messageKeys = {
  inbox: ['messages', 'inbox'] as const,
  directory: ['messages', 'directory'] as const,
  detail: (id: string) => ['messages', 'detail', id] as const,
  thread: (id: string) => ['messages', 'thread', id] as const,
};

export const messageQueries = {
  inbox: () =>
    queryOptions({
      queryKey: messageKeys.inbox,
      queryFn: () => api<Inbox>('/messages'),
      refetchInterval: poll(15_000),
    }),
  directory: () =>
    queryOptions({
      queryKey: messageKeys.directory,
      queryFn: () => api<MessageDirectory>('/messages/directory'),
      staleTime: 60_000,
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: messageKeys.detail(id),
      queryFn: () => api<ConversationDetail>(`/messages/conversations/${id}`),
      refetchInterval: poll(30_000),
    }),
  thread: (id: string) =>
    infiniteQueryOptions({
      queryKey: messageKeys.thread(id),
      queryFn: ({ pageParam }) =>
        api<MessagePage>(
          `/messages/conversations/${id}/messages${pageParam ? `?before=${pageParam}` : ''}`,
        ),
      initialPageParam: '' as string,
      // Pages go newest first; the next page is older than the first message of the last one.
      getNextPageParam: (last) => (last.hasMore ? last.messages[0]?.id : undefined),
      refetchInterval: poll(5_000),
    }),
};

type Thread = InfiniteData<MessagePage, string>;

/** Puts a message into a thread's cache: replaces it if present, appends it if new. */
function upsertMessage(qc: QueryClient, m: MessageItem, replaceId?: string) {
  qc.setQueryData<Thread>(messageKeys.thread(m.conversationId), (t) => {
    if (!t) return t;
    let found = false;
    const pages = t.pages.map((p) => ({
      ...p,
      messages: p.messages.map((x) => {
        if (x.id === m.id || (replaceId && x.id === replaceId)) {
          found = true;
          return m;
        }
        return x;
      }),
    }));
    // A copy can come back twice (the send reply and the stream): keep one.
    if (found) {
      pages[0] = {
        ...pages[0]!,
        messages: pages[0]!.messages.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i),
      };
      return { ...t, pages };
    }
    if (!pages.length) return t;
    pages[0] = { ...pages[0]!, messages: [...pages[0]!.messages, m] };
    return { ...t, pages };
  });
}

/** Moves a conversation's preview and unread count as a message arrives. */
function bumpInbox(qc: QueryClient, m: MessageItem, me: string, viewing: boolean) {
  let known = false;
  qc.setQueryData<Inbox>(messageKeys.inbox, (i) => {
    if (!i) return i;
    const conversations = i.conversations.map((c) => {
      if (c.id !== m.conversationId) return c;
      known = true;
      const fromOther = !m.system && m.sender?.id !== me;
      const unread = fromOther && !viewing ? c.unread + 1 : c.unread;
      return {
        ...c,
        unread,
        activeAt: m.createdAt,
        lastMessage: {
          id: m.id,
          preview: m.deleted ? 'Message removed' : m.body || attachmentsLabel(m.attachments),
          senderId: m.sender?.id ?? null,
          senderName: m.sender?.name ?? null,
          at: m.createdAt,
          system: m.system,
        },
      };
    });
    conversations.sort((a, b) => b.activeAt.localeCompare(a.activeAt));
    const unread = conversations.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0);
    return { conversations, unread };
  });
  if (!known) void qc.invalidateQueries({ queryKey: messageKeys.inbox });
}

export function attachmentsLabel(a: MessageAttachment[]) {
  if (!a.length) return '';
  if (a.every((x) => x.kind === 'image')) return a.length === 1 ? 'Photo' : `${a.length} photos`;
  return a.length === 1 ? a[0]!.filename : `${a.length} files`;
}

/* ───────────── The live stream ───────────── */

/** The conversation on screen, so arriving messages there don't count as unread. */
let viewingId: string | null = null;
export function setViewing(id: string | null) {
  viewingId = id;
}

/**
 * Keeps one live connection while signed in. Mounted once in the app shell.
 * Reconnects with backoff; while it's down the queries above poll.
 */
export function useMessageStream(me: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!me) return;
    let stopped = false;
    let ctrl: AbortController | null = null;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handle = (e: MessageStreamEvent) => {
      switch (e.type) {
        case 'ready':
          attempt = 0;
          setLive('live');
          // Catch up on anything missed while disconnected.
          void qc.invalidateQueries({ queryKey: ['messages'] });
          break;
        case 'message':
          upsertMessage(qc, e.message);
          if (e.message.sender) stopTyping(e.message.conversationId, e.message.sender.id);
          bumpInbox(qc, e.message, me, viewingId === e.message.conversationId && !document.hidden);
          if (e.message.system)
            void qc.invalidateQueries({ queryKey: messageKeys.detail(e.message.conversationId) });
          if (e.message.attachments.length)
            void qc.invalidateQueries({ queryKey: messageKeys.detail(e.message.conversationId) });
          break;
        case 'message_updated':
          upsertMessage(qc, e.message);
          break;
        case 'read':
          qc.setQueryData<ConversationDetail>(messageKeys.detail(e.conversationId), (d) =>
            d
              ? {
                  ...d,
                  members: d.members.map((m) =>
                    m.person.id === e.userId ? { ...m, lastReadAt: e.at } : m,
                  ),
                }
              : d,
          );
          if (e.userId === me)
            qc.setQueryData<Inbox>(messageKeys.inbox, (i) =>
              i ? markReadLocally(i, e.conversationId) : i,
            );
          break;
        case 'typing':
          noteTyping(e.conversationId, e.user);
          break;
        case 'conversation':
          void qc.invalidateQueries({ queryKey: messageKeys.inbox });
          void qc.invalidateQueries({ queryKey: messageKeys.detail(e.conversationId) });
          void qc.invalidateQueries({ queryKey: messageKeys.directory });
          break;
        case 'removed':
          void qc.invalidateQueries({ queryKey: messageKeys.inbox });
          qc.removeQueries({ queryKey: messageKeys.thread(e.conversationId) });
          qc.removeQueries({ queryKey: messageKeys.detail(e.conversationId) });
          break;
      }
    };

    const connect = async () => {
      if (stopped) return;
      const c = new AbortController();
      ctrl = c;
      setLive('connecting');
      try {
        const open = () =>
          fetch('/v1/messages/stream', {
            headers: {
              accept: 'text/event-stream',
              ...(tokens.get() ? { authorization: `Bearer ${tokens.get()}` } : {}),
            },
            credentials: 'same-origin',
            signal: c.signal,
          });
        let res = await open();
        if (res.status === 401 && (await refreshAccessToken())) res = await open();
        if (!res.ok || !res.body) throw new Error(String(res.status));
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        // The server writes at least every 25 s. Silence for longer means the connection
        // died without closing (a proxy kept it open): drop it and reconnect.
        let watchdog = setTimeout(() => c.abort(), 60_000);
        for (;;) {
          const { value, done } = await reader.read();
          clearTimeout(watchdog);
          if (done) break;
          watchdog = setTimeout(() => c.abort(), 60_000);
          buf += value;
          let cut: number;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            const data = chunk
              .split('\n')
              .filter((l) => l.startsWith('data: '))
              .map((l) => l.slice(6))
              .join('\n');
            if (data) {
              try {
                handle(JSON.parse(data) as MessageStreamEvent);
              } catch {
                /* skip a bad event */
              }
            }
          }
        }
      } catch {
        /* fall through to reconnect */
      }
      if (stopped) return;
      setLive('offline');
      attempt++;
      timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)));
    };
    void connect();
    const wake = () => {
      if (live === 'offline' && !document.hidden) {
        if (timer) clearTimeout(timer);
        attempt = 0;
        void connect();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      stopped = true;
      ctrl?.abort();
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      setLive('connecting');
    };
  }, [me, qc]);
}

function markReadLocally(i: Inbox, id: string): Inbox {
  const conversations = i.conversations.map((c) => (c.id === id ? { ...c, unread: 0 } : c));
  return { conversations, unread: conversations.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0) };
}

/* ───────────── Actions ───────────── */

export function useMarkConversationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/messages/conversations/${id}/read`, { method: 'POST' }),
    onMutate: (id) => {
      qc.setQueryData<Inbox>(messageKeys.inbox, (i) => (i ? markReadLocally(i, id) : i));
    },
  });
}

let lastTyping = 0;
export function sendTyping(id: string) {
  if (Date.now() - lastTyping < 2500) return;
  lastTyping = Date.now();
  void api(`/messages/conversations/${id}/typing`, { method: 'POST' }).catch(() => {});
}

export interface Outgoing {
  body: string;
  replyTo: MessageItem | null;
  attachments: MessageAttachment[];
}

/**
 * Sends with an optimistic copy: the message appears at once as "sending", then turns into the
 * real one. A failure leaves it in place, marked, to retry.
 */
export function useSendMessage(conversationId: string, me: Person | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ out, clientId }: { out: Outgoing; clientId: string }) =>
      api<MessageItem>(`/messages/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: {
          body: out.body,
          replyToId: out.replyTo?.id ?? null,
          attachmentIds: out.attachments.map((a) => a.id),
          clientId,
        },
      }),
    onMutate: ({ out, clientId }) => {
      const temp: MessageItem = {
        id: `temp-${clientId}`,
        conversationId,
        sender: me,
        body: out.body,
        system: false,
        createdAt: new Date().toISOString(),
        editedAt: null,
        deleted: false,
        replyTo: out.replyTo
          ? {
              id: out.replyTo.id,
              senderName: out.replyTo.sender?.name ?? null,
              preview: out.replyTo.body || attachmentsLabel(out.replyTo.attachments),
              deleted: false,
            }
          : null,
        attachments: out.attachments,
        reactions: [],
      };
      upsertMessage(qc, temp);
      setPending(temp.id, 'sending');
    },
    onSuccess: (m, { clientId }) => {
      setPending(`temp-${clientId}`, null);
      upsertMessage(qc, m, `temp-${clientId}`);
      if (me) bumpInbox(qc, m, me.id, true);
    },
    onError: (_e, { clientId }) => setPending(`temp-${clientId}`, 'failed'),
  });
}

/* Sending state of optimistic copies. */
const pending = new Map<string, 'sending' | 'failed'>();
const pendingSubs = new Set<() => void>();
let pendingVersion = 0;
function setPending(id: string, v: 'sending' | 'failed' | null) {
  if (v) pending.set(id, v);
  else pending.delete(id);
  pendingVersion++;
  pendingSubs.forEach((f) => f());
}
export function usePending() {
  useSyncExternalStore(
    (f) => (pendingSubs.add(f), () => pendingSubs.delete(f)),
    () => pendingVersion,
  );
  return pending;
}
export function dropMessage(qc: QueryClient, conversationId: string, id: string) {
  setPending(id, null);
  qc.setQueryData<Thread>(messageKeys.thread(conversationId), (t) =>
    t
      ? {
          ...t,
          pages: t.pages.map((p) => ({ ...p, messages: p.messages.filter((m) => m.id !== id) })),
        }
      : t,
  );
}

export function useEditMessage() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      api(`/messages/${id}`, { method: 'PATCH', body: { body } }),
  });
}
export function useRemoveMessage() {
  return useMutation({
    mutationFn: (id: string) => api(`/messages/${id}`, { method: 'DELETE' }),
  });
}
export function useReact() {
  return useMutation({
    mutationFn: ({ id, emoji }: { id: string; emoji: string }) =>
      api(`/messages/${id}/reactions`, { method: 'POST', body: { emoji } }),
  });
}

function useInvalidating<T, R>(fn: (v: T) => Promise<R>, ids?: (v: T) => string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_r, v) => {
      void qc.invalidateQueries({ queryKey: messageKeys.inbox });
      void qc.invalidateQueries({ queryKey: messageKeys.directory });
      const id = ids?.(v);
      if (id) void qc.invalidateQueries({ queryKey: messageKeys.detail(id) });
    },
  });
}

export const useStartDirect = () =>
  useInvalidating((userId: string) =>
    api<{ id: string }>('/messages/direct', { method: 'POST', body: { userId } }),
  );
export const useCreateGroup = () =>
  useInvalidating((body: CreateGroupRequest) =>
    api<{ id: string }>('/messages/groups', { method: 'POST', body }),
  );
export const useJoinGroup = () =>
  useInvalidating((id: string) =>
    api<{ id: string }>(`/messages/conversations/${id}/join`, { method: 'POST' }),
  );
export const useLeaveGroup = () =>
  useInvalidating((id: string) => api(`/messages/conversations/${id}/leave`, { method: 'POST' }));
export const useUpdateConversation = () =>
  useInvalidating(
    ({ id, body }: { id: string; body: UpdateConversationRequest }) =>
      api<ConversationDetail>(`/messages/conversations/${id}`, { method: 'PATCH', body }),
    (v) => v.id,
  );
export const usePrefs = () =>
  useInvalidating(
    ({ id, body }: { id: string; body: { pinned?: boolean; muted?: boolean; hidden?: boolean } }) =>
      api(`/messages/conversations/${id}/prefs`, { method: 'PUT', body }),
    (v) => v.id,
  );
export const useAddMembers = () =>
  useInvalidating(
    ({ id, userIds }: { id: string; userIds: string[] }) =>
      api(`/messages/conversations/${id}/members`, { method: 'POST', body: { userIds } }),
    (v) => v.id,
  );
export const useRemoveMember = () =>
  useInvalidating(
    ({ id, userId }: { id: string; userId: string }) =>
      api(`/messages/conversations/${id}/members/${userId}`, { method: 'DELETE' }),
    (v) => v.id,
  );
export const useSetRole = () =>
  useInvalidating(
    ({ id, userId, role }: { id: string; userId: string; role: 'ADMIN' | 'MEMBER' }) =>
      api(`/messages/conversations/${id}/members/${userId}/role`, {
        method: 'PUT',
        body: { role },
      }),
    (v) => v.id,
  );
export const useStudentDms = () =>
  useInvalidating(
    ({ courseId, allowed }: { courseId: string; allowed: boolean; conversationId: string }) =>
      api(`/messages/courses/${courseId}/student-direct-messages`, {
        method: 'PUT',
        body: { allowed },
      }),
    (v) => v.conversationId,
  );

/* ───────────── Attachments ───────────── */

export const messageFileUrl = (id: string) => `/v1/messages/files/${id}`;

export function checkAttachment(file: File): string | null {
  if (!(MESSAGE_FILE_TYPES as readonly string[]).includes(file.type))
    return 'Attach a PDF or a picture (PNG, JPEG, WebP, GIF).';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_MESSAGE_FILE_BYTES)
    return `Attachments can be up to ${formatBytes(MAX_MESSAGE_FILE_BYTES)}.`;
  return null;
}

function sendFile(file: File, onProgress: (f: number) => void, signal?: AbortSignal) {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/v1/messages/files');
    xhr.setRequestHeader('content-type', file.type);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
    xhr.setRequestHeader('accept', 'application/json');
    const t = tokens.get();
    if (t) xhr.setRequestHeader('authorization', `Bearer ${t}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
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

export async function uploadAttachment(
  file: File,
  onProgress: (f: number) => void = () => {},
  signal?: AbortSignal,
): Promise<MessageAttachment> {
  let res = await sendFile(file, onProgress, signal);
  if (res.status === 401 && (await refreshAccessToken()))
    res = await sendFile(file, onProgress, signal);
  if (res.status >= 200 && res.status < 300) return res.body as MessageAttachment;
  const p = res.body as { code?: ErrorCode; detail?: string } | undefined;
  const code = (p?.code && p.code in ERROR_MESSAGES ? p.code : 'BAD_REQUEST') as ErrorCode;
  throw new ApiError(
    res.status,
    code,
    res.status === 413 ? 'Attachments can be up to 10 MB.' : (p?.detail ?? ERROR_MESSAGES[code]),
  );
}
