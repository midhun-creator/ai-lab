import { type KeyboardEvent, type ReactNode, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * A light code editor for lab programs (DESIGN.md §9: the editor stays light).
 * A transparent textarea sits over a highlighted copy of the same text, so typing,
 * selection, undo and screen readers all work natively. Tab indents, Enter keeps the
 * indentation (and adds a level after a colon), Shift+Tab removes one.
 */

const KEYWORDS = new Set(
  'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield'.split(
    ' ',
  ),
);
const BUILTINS = new Set(
  'print input int float str bool list dict set tuple len range sum min max abs map filter sorted enumerate zip open round type isinstance'.split(
    ' ',
  ),
);
const TOKEN =
  /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|f?"(?:\\.|[^"\\\n])*"|f?'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([\s\S])/g;

function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let m: RegExpExecArray | null;
  let i = 0;
  let prevWord = '';
  let plain = '';
  const flush = () => {
    if (plain) out.push(plain);
    plain = '';
  };
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(code))) {
    const k = i++;
    if (m[1]) {
      flush();
      out.push(
        <span key={k} className="italic text-ink-faint">
          {m[1]}
        </span>,
      );
    } else if (m[2]) {
      flush();
      out.push(
        <span key={k} className="text-data-sage-deep">
          {m[2]}
        </span>,
      );
    } else if (m[3]) {
      flush();
      out.push(
        <span key={k} className="text-data-clay-deep">
          {m[3]}
        </span>,
      );
    } else if (m[4]) {
      const w = m[4];
      if (KEYWORDS.has(w)) {
        flush();
        out.push(
          <span key={k} className="font-semibold text-data-lavender-deep">
            {w}
          </span>,
        );
      } else if (prevWord === 'def' || prevWord === 'class') {
        flush();
        out.push(
          <span key={k} className="text-data-blue-deep">
            {w}
          </span>,
        );
      } else if (BUILTINS.has(w)) {
        flush();
        out.push(
          <span key={k} className="text-data-sand-deep">
            {w}
          </span>,
        );
      } else plain += w;
      prevWord = w;
      continue;
    } else plain += m[5];
    if (m[5] && !/\s/.test(m[5])) prevWord = '';
  }
  flush();
  // A trailing newline needs a character after it to keep the layers the same height.
  out.push('\n');
  return out;
}

export function CodeEditor({
  value,
  onChange,
  onSave,
  onRun,
  readOnly,
  label = 'Code editor',
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave?: () => void;
  onRun?: () => void;
  readOnly?: boolean;
  label?: string;
  className?: string;
}) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = value.split('\n').length;
  const highlighted = useMemo(() => highlight(value), [value]);

  const replace = (start: number, end: number, insert: string, caret: number) => {
    const ta = areaRef.current!;
    // execCommand keeps the browser's undo history; fall back to a direct edit.
    ta.setSelectionRange(start, end);
    if (!document.execCommand('insertText', false, insert)) {
      onChange(value.slice(0, start) + insert + value.slice(end));
    }
    requestAnimationFrame(() => ta.setSelectionRange(caret, caret));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    const { selectionStart: s, selectionEnd: en } = ta;
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      onSave?.();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun?.();
      return;
    }
    if (readOnly) return;
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      replace(s, en, '    ', s + 4);
    } else if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const lead = /^ {1,4}/.exec(value.slice(lineStart))?.[0].length ?? 0;
      if (lead) replace(lineStart, lineStart + lead, '', Math.max(lineStart, s - lead));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const line = value.slice(lineStart, s);
      const indent = /^\s*/.exec(line)?.[0] ?? '';
      const extra = /:\s*$/.test(line) ? '    ' : '';
      const insert = `\n${indent}${extra}`;
      replace(s, en, insert, s + insert.length);
    }
  };

  const sync = () => {
    const ta = areaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
  };

  const shared =
    'm-0 whitespace-pre p-4 pl-3 font-mono text-[length:var(--text-md)] leading-6 tab-[4]';
  return (
    <div className={cn('relative flex min-h-0 overflow-hidden bg-surface', className)}>
      <div
        ref={gutterRef}
        aria-hidden
        className="w-12 shrink-0 select-none overflow-hidden border-r border-line-soft bg-shell/40 py-4 pr-2 text-right font-mono text-sm leading-6 text-ink-faint"
      >
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <pre
          ref={preRef}
          aria-hidden
          className={cn(shared, 'pointer-events-none absolute inset-0 overflow-hidden text-ink')}
        >
          {highlighted}
        </pre>
        <textarea
          ref={areaRef}
          aria-label={label}
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onScroll={sync}
          className={cn(
            shared,
            'absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent text-transparent caret-ink outline-none selection:bg-accent-soft',
          )}
        />
      </div>
    </div>
  );
}
