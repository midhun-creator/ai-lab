import { useEffect, useRef, useState } from 'react';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Saves `value` to the server a moment after the user stops typing, and once more when
 * the page is hidden. Returns the save state and the last saved time for a "Saved" label.
 */
export function useAutosave<T>(
  value: T,
  save: (v: T) => Promise<{ savedAt: string }>,
  { delay = 1200, enabled = true, initialSavedAt = null as string | null } = {},
) {
  const [state, setState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(initialSavedAt);
  const lastSaved = useRef(JSON.stringify(value));
  const latest = useRef(value);
  const saveRef = useRef(save);
  saveRef.current = save;
  latest.current = value;

  const flush = useRef(async () => {
    const snapshot = JSON.stringify(latest.current);
    if (snapshot === lastSaved.current) return;
    setState('saving');
    try {
      const r = await saveRef.current(latest.current);
      lastSaved.current = snapshot;
      setSavedAt(r.savedAt);
      setState('saved');
    } catch {
      setState('error');
    }
  }).current;

  useEffect(() => {
    if (!enabled) return;
    if (JSON.stringify(value) === lastSaved.current) return;
    const t = setTimeout(() => void flush(), delay);
    return () => clearTimeout(t);
  }, [value, delay, enabled, flush]);

  useEffect(() => {
    if (!enabled) return;
    const onHide = () => document.visibilityState === 'hidden' && void flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [enabled, flush]);

  return { state, savedAt, flush, dirty: JSON.stringify(value) !== lastSaved.current };
}
