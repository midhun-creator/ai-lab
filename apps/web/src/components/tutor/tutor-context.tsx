import type { TutorReply } from '@ailab/contracts';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { OrbMood } from './orb';

export interface TutorMessage {
  id: string;
  role: 'user' | 'tutor';
  text: string;
  reply?: TutorReply;
  at: number;
}

interface TutorState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  messages: TutorMessage[];
  pending: boolean;
  mood: OrbMood;
  setTyping: (typing: boolean) => void;
  /** Ask a question; opens the panel. */
  send: (text: string, experimentId?: string) => void;
  reset: () => void;
  /** The newest reply, for the floating caption. */
  caption: TutorMessage | null;
  dismissCaption: () => void;
}

const Ctx = createContext<TutorState | null>(null);
const KEY = 'ailab-tutor-chat';
let seq = 0;
const nextId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

function load(): TutorMessage[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as TutorMessage[];
  } catch {
    return [];
  }
}

/** One conversation per browser tab, shared by the sidebar and the lab workspace. */
export function TutorProvider({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<TutorMessage[]>(load);
  const [pending, setPending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [flash, setFlash] = useState<'success' | 'error' | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [caption, setCaption] = useState<TutorMessage | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-40)));
  }, [messages]);

  // A new person signing in starts a new conversation.
  useEffect(() => {
    if (state.status === 'anonymous') {
      setMessages([]);
      setOpen(false);
      sessionStorage.removeItem(KEY);
    }
  }, [state.status]);

  // ⌘J / Ctrl+J opens and closes the tutor anywhere; Escape closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  const send = useCallback((raw: string, experimentId?: string) => {
    const text = raw.trim();
    if (!text) return;
    setOpen(true);
    setMessages((m) => [...m, { id: nextId(), role: 'user', text, at: Date.now() }]);
    setPending(true);
    const started = Date.now();
    api<TutorReply>('/student/tutor/ask', {
      method: 'POST',
      body: {
        message: text,
        experimentId,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    })
      .then((reply) => ({ text: reply.text, reply }))
      .catch((err: unknown) => ({
        text:
          err instanceof ApiError && err.status !== 500
            ? err.message
            : 'Something went wrong on my side. Try asking again.',
        reply: undefined,
      }))
      .then(({ text: t, reply }) => {
        // Let the orb "think" for a beat so the answer doesn't feel canned.
        const wait = Math.max(0, 650 - (Date.now() - started));
        timers.current.push(
          window.setTimeout(() => {
            const msg: TutorMessage = {
              id: nextId(),
              role: 'tutor',
              text: t,
              reply,
              at: Date.now(),
            };
            setMessages((m) => [...m, msg]);
            setPending(false);
            // A short success (or coral error) light, then the speaking face.
            setFlash(reply ? 'success' : 'error');
            timers.current.push(
              window.setTimeout(() => setFlash((f) => (f === 'success' ? null : f)), 500),
            );
            timers.current.push(window.setTimeout(() => setFlash(null), 2400));
            setSpeaking(!!reply);
            setCaption(msg);
            timers.current.push(window.setTimeout(() => setSpeaking(false), 2200));
            timers.current.push(
              window.setTimeout(() => setCaption((c) => (c?.id === msg.id ? null : c)), 4200),
            );
          }, wait),
        );
      });
  }, []);

  const value = useMemo<TutorState>(
    () => ({
      open,
      setOpen,
      toggle: () => setOpen((o) => !o),
      messages,
      pending,
      mood: !online
        ? 'offline'
        : pending
          ? 'thinking'
          : (flash ?? (speaking ? 'speaking' : typing ? 'listening' : 'idle')),
      setTyping,
      send,
      reset: () => {
        setMessages([]);
        setCaption(null);
      },
      caption,
      dismissCaption: () => setCaption(null),
    }),
    [open, messages, pending, speaking, typing, send, caption, flash, online],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTutor() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTutor must be used inside <TutorProvider>');
  return ctx;
}
