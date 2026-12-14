import {
  type ClientExamEventType,
  COUNTED_EVENTS,
  EVENT_LABEL,
  type ExamAttemptView,
  type ExamEventReport,
  type ExamResponse,
  type SubmitReason,
} from '@ailab/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { examApi } from '@/lib/exams';

/*
 * One exam attempt in the browser (exam mode). The server owns time, marks and the violation
 * count; this hook keeps the page in step with it:
 *
 * - Answers save on their own (choices at once, typing after a short pause). A failed save is
 *   kept, shown, and retried; nothing typed is lost to a dropped connection.
 * - The page checks in every 15 s with what it saw since the last time. Counted events go at
 *   once so the warning appears straight away.
 * - It watches what a website can see: Back, leaving or reloading, tab switches, focus loss,
 *   leaving full screen, paste/copy/cut/drop, right-click and blocked shortcuts. It blocks
 *   what it can and reports everything; it can deter and record, not prevent.
 * - A newer tab takes the attempt over; this one then locks.
 */

const HEARTBEAT_MS = 15_000;
const TYPE_PAUSE_MS = 700;
const RETRY_MS = 5_000;

export type SaveState = 'saved' | 'saving' | 'unsaved';
export type Ended = { why: 'submitted'; reason: SubmitReason } | { why: 'elsewhere' } | null;

type Queued = NonNullable<ExamEventReport['events']>[number];

export function lastSessionKey(examId: string) {
  try {
    return sessionStorage.getItem(`exam-last:${examId}`) ?? undefined;
  } catch {
    return undefined;
  }
}
export function rememberLastKey(examId: string, key: string) {
  try {
    sessionStorage.setItem(`exam-last:${examId}`, key);
  } catch {
    /* ignore */
  }
}

/** Keys a student may not use during the exam (copy, paste, print, save, source, dev tools). */
function blockedShortcut(e: KeyboardEvent): string | null {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  const inField = (e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable]');
  if (e.key === 'F12') return 'F12';
  if (mod && e.shiftKey && ['i', 'j', 'c'].includes(k))
    return `${e.metaKey ? '⌘' : 'Ctrl'}+Shift+${k.toUpperCase()}`;
  if (mod && ['c', 'x', 'v', 'p', 's', 'u'].includes(k))
    return `${e.metaKey ? '⌘' : 'Ctrl'}+${k.toUpperCase()}`;
  if (mod && k === 'a' && !inField) return `${e.metaKey ? '⌘' : 'Ctrl'}+A`;
  return null;
}

export function useExamSession(initial: ExamAttemptView, fullscreenOk = true) {
  const [view] = useState(initial);
  const [answers, setAnswers] = useState<Record<string, ExamResponse | null>>(initial.answers);
  const [saves, setSaves] = useState<Record<string, SaveState>>({});
  const [deadline, setDeadline] = useState(Date.parse(initial.deadlineAt));
  const [offset, setOffset] = useState(Date.parse(initial.serverNow) - Date.now());
  const [violations, setViolations] = useState(initial.violationCount);
  const [warning, setWarning] = useState<{ label: string; count: number } | null>(null);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState<Ended>(
    initial.status === 'SUBMITTED' ? { why: 'submitted', reason: 'STUDENT' } : null,
  );
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);

  const key = useRef(initial.sessionKey);
  const queue = useRef<Queued[]>([]);
  const pending = useRef(new Map<string, ExamResponse | null>());
  const timers = useRef(new Map<string, number>());
  const active = useRef(true);
  const flushing = useRef(false);
  const announced = useRef(false);
  active.current = !ended;

  useEffect(() => {
    rememberLastKey(view.examId, key.current);
  }, [view.examId]);

  /** Server said the attempt can't continue here. */
  const handleEnd = useCallback((err: unknown) => {
    if (!(err instanceof ApiError)) return false;
    if (err.status === 409) {
      setEnded({ why: 'elsewhere' });
      return true;
    }
    if (err.code === 'DEADLINE_PASSED') {
      setEnded({ why: 'submitted', reason: err.message.startsWith('Time') ? 'TIME' : 'STUDENT' });
      return true;
    }
    return false;
  }, []);

  /* ───────────── Reports ───────────── */

  const flush = useCallback(
    async (keepalive = false) => {
      if (!active.current || flushing.current) return;
      flushing.current = true;
      const events = queue.current.splice(0, 50);
      try {
        const pulse = await examApi.report(
          view.attemptId,
          { sessionKey: key.current, events },
          keepalive,
        );
        setOffline(false);
        setDeadline(Date.parse(pulse.deadlineAt));
        setOffset(Date.parse(pulse.serverNow) - Date.now());
        setViolations(pulse.violationCount);
        if (pulse.status === 'SUBMITTED')
          setEnded({ why: 'submitted', reason: pulse.submitReason ?? 'STUDENT' });
        else if (pulse.counted > 0) {
          const last = [...events].reverse().find((e) => COUNTED_EVENTS.has(e.type));
          setWarning({
            label: last ? EVENT_LABEL[last.type] : 'Violation recorded',
            count: pulse.violationCount,
          });
        }
      } catch (err) {
        if (!handleEnd(err)) {
          queue.current.unshift(...events);
          if (err instanceof ApiError && err.status === 0) setOffline(true);
        }
      } finally {
        flushing.current = false;
      }
    },
    [view.attemptId, handleEnd],
  );

  const report = useCallback(
    (type: ClientExamEventType, detail: Queued['detail'] = {}) => {
      if (!active.current) return;
      queue.current.push({ type, clientAt: new Date().toISOString(), detail });
      if (COUNTED_EVENTS.has(type)) window.setTimeout(() => void flush(), 250);
    },
    [flush],
  );

  useEffect(() => {
    if (ended) return;
    const id = window.setInterval(() => void flush(), HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [ended, flush]);

  /* ───────────── Answers ───────────── */

  const send = useCallback(
    async (questionId: string) => {
      if (!pending.current.has(questionId) || !active.current) return;
      const response = pending.current.get(questionId)!;
      pending.current.delete(questionId);
      setSaves((s) => ({ ...s, [questionId]: 'saving' }));
      try {
        await examApi.save(view.attemptId, questionId, key.current, response);
        setOffline(false);
        setSaves((s) => ({
          ...s,
          [questionId]: pending.current.has(questionId) ? 'unsaved' : 'saved',
        }));
      } catch (err) {
        if (handleEnd(err)) return;
        if (!pending.current.has(questionId)) pending.current.set(questionId, response);
        setSaves((s) => ({ ...s, [questionId]: 'unsaved' }));
        if (err instanceof ApiError && err.status === 0) setOffline(true);
      }
    },
    [view.attemptId, handleEnd],
  );

  const answer = useCallback(
    (questionId: string, response: ExamResponse | null, typing = false) => {
      if (!active.current) return;
      setAnswers((a) => ({ ...a, [questionId]: response }));
      setSaves((s) => ({ ...s, [questionId]: 'unsaved' }));
      pending.current.set(questionId, response);
      window.clearTimeout(timers.current.get(questionId));
      if (typing)
        timers.current.set(
          questionId,
          window.setTimeout(() => void send(questionId), TYPE_PAUSE_MS),
        );
      else void send(questionId);
    },
    [send],
  );

  /** Send anything not yet saved now (before submitting, on retry). */
  const saveAll = useCallback(async () => {
    for (const t of timers.current.values()) window.clearTimeout(t);
    await Promise.all([...pending.current.keys()].map((q) => send(q)));
  }, [send]);

  useEffect(() => {
    if (ended) return;
    const retry = () => {
      if (pending.current.size) void saveAll();
      if (queue.current.length) void flush();
    };
    const id = window.setInterval(retry, RETRY_MS);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', retry);
    };
  }, [ended, saveAll, flush]);

  const submit = useCallback(async () => {
    await saveAll();
    await flush();
    if (!active.current) return;
    try {
      await examApi.submit(view.attemptId, key.current);
      setEnded({ why: 'submitted', reason: 'STUDENT' });
    } catch (err) {
      if (!handleEnd(err)) throw err;
    }
  }, [saveAll, flush, view.attemptId, handleEnd]);

  /* ───────────── Proctoring ───────────── */

  useEffect(() => {
    if (ended) return;
    let hiddenAt = 0;
    let blurAt = 0;

    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        report('tab_hidden');
        void flush(true);
      } else if (hiddenAt) {
        hiddenAt = 0;
        blurAt = 0;
      }
    };
    const onBlur = () => {
      if (!document.hidden) blurAt = Date.now();
    };
    const onFocus = () => {
      if (blurAt && !hiddenAt) report('focus_lost', { seconds: (Date.now() - blurAt) / 1000 });
      blurAt = 0;
    };
    const onFullscreen = () => {
      const on = !!document.fullscreenElement;
      setFullscreen(on);
      if (!on) report('fullscreen_exit');
    };
    const clip = (type: 'copy' | 'cut' | 'paste' | 'drop') => (e: Event) => {
      e.preventDefault();
      const data = (e as ClipboardEvent).clipboardData ?? (e as DragEvent).dataTransfer;
      const length =
        type === 'paste' || type === 'drop' ? (data?.getData('text')?.length ?? 0) : undefined;
      report(type, length != null ? { length } : {});
    };
    const onCopy = clip('copy');
    const onCut = clip('cut');
    const onPaste = clip('paste');
    const onDrop = clip('drop');
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      report('context_menu');
    };
    const onKey = (e: KeyboardEvent) => {
      const k = blockedShortcut(e);
      if (!k) return;
      e.preventDefault();
      // Paste and copy shortcuts are reported by their clipboard events; don't log them twice.
      if (!/\+(C|X|V)$/.test(k)) report('shortcut', { key: k });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') report('shortcut', { key: 'PrintScreen' });
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      report('leave_attempt');
      void flush(true);
      e.preventDefault();
    };
    // Back: keep a spare history entry so Back lands here, put it back, and report it.
    history.pushState({ exam: true }, '', location.href);
    const onPop = () => {
      history.pushState({ exam: true }, '', location.href);
      report('back_navigation');
    };

    const screen = window.screen as Screen & { isExtended?: boolean };
    // Once per page, not again when this effect re-runs.
    if (!announced.current) {
      announced.current = true;
      if (screen.isExtended) report('multi_screen');
      if (!fullscreenOk) report('no_fullscreen');
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCut, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('dragover', onDragOver, true);
    document.addEventListener('contextmenu', onContext, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCut, true);
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('dragover', onDragOver, true);
      document.removeEventListener('contextmenu', onContext, true);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPop);
    };
  }, [ended, report, flush, fullscreenOk]);

  // Leaving full screen when the exam ends is expected; do it for the student.
  useEffect(() => {
    if (ended && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, [ended]);

  const now = useCallback(() => Date.now() + offset, [offset]);
  return {
    view,
    answers,
    saves,
    deadline,
    now,
    violations,
    warning,
    dismissWarning: () => setWarning(null),
    offline,
    ended,
    fullscreen,
    answer,
    submit,
    unsaved: () => pending.current.size,
  };
}

/**
 * Ask for full screen. Some browsers (embedded views, iPhone Safari) refuse or never answer,
 * so give up after a moment instead of leaving the student waiting.
 */
export async function enterFullscreen(): Promise<boolean> {
  if (document.fullscreenElement) return true;
  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return false;
  const asked = document.documentElement
    .requestFullscreen({ navigationUI: 'hide' })
    .then(() => true)
    .catch(() => false);
  const gaveUp = new Promise<boolean>((r) => window.setTimeout(() => r(false), 1500));
  return (await Promise.race([asked, gaveUp])) || !!document.fullscreenElement;
}
