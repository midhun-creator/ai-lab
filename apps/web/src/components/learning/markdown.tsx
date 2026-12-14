import { Fragment, type ReactNode } from 'react';
import { text } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * A small, safe Markdown renderer for course pages: headings, paragraphs, lists, quotes,
 * tables, fenced code, **bold**, *italic*, `code` and [links](https://…). It builds React
 * elements (never raw HTML), so content cannot inject markup or scripts.
 */

function inline(src: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1]) {
      out.push(
        <code key={k} className="rounded-md bg-shell px-1.5 py-0.5 font-mono text-[0.9em]">
          {m[1].slice(1, -1)}
        </code>,
      );
    } else if (m[2]) {
      out.push(
        <strong key={k} className="font-semibold">
          {inline(m[2].slice(2, -2), i)}
        </strong>,
      );
    } else if (m[3]) {
      out.push(<em key={k}>{inline(m[3].slice(1, -1), i)}</em>);
    } else if (m[4]) {
      const label = m[4].slice(1, m[4].indexOf(']'));
      out.push(
        <a
          key={k}
          href={m[5]}
          target="_blank"
          rel="noreferrer noopener"
          className="font-medium text-accent underline underline-offset-4"
        >
          {label}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

export function Markdown({ source, className }: { source: string; className?: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith('```')) body.push(lines[i++]!);
      i++;
      blocks.push(
        <div key={k++} className="overflow-hidden rounded-tile bg-shell/70">
          {lang && <div className={cn(text.overline, 'px-4 pt-3')}>{lang}</div>}
          <pre className="overflow-x-auto p-4 font-mono text-sm leading-6">{body.join('\n')}</pre>
        </div>,
      );
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1]!.length;
      const cls = level === 1 ? text.title : level === 2 ? text.heading : text.rowTitle;
      const Tag = `h${level + 1}` as 'h2' | 'h3' | 'h4';
      blocks.push(
        <Tag key={k++} className={cn(cls, 'pt-2')}>
          {inline(h[2]!)}
        </Tag>,
      );
      i++;
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('>'))
        body.push(lines[i++]!.replace(/^>\s?/, ''));
      blocks.push(
        <blockquote
          key={k++}
          className="rounded-tile border-l-4 border-accent bg-accent-soft/50 px-4 py-3"
        >
          {inline(body.join(' '))}
        </blockquote>,
      );
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith('|')) {
        const cells = lines[i++]!.split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={k++} className="overflow-x-auto rounded-tile border border-line-soft">
          <table className="w-full text-left text-md">
            <thead className="bg-shell/60">
              <tr>
                {head?.map((c, j) => (
                  <th key={j} className="px-4 py-2.5 font-semibold">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-t border-line-soft">
                  {r.map((c, j) => (
                    <td key={j} className="px-4 py-2.5">
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const ul = /^[-*]\s+/;
    const ol = /^\d+\.\s+/;
    if (ul.test(line) || ol.test(line)) {
      const ordered = ol.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? ol : ul).test(lines[i]!)) {
        items.push(lines[i++]!.replace(ordered ? ol : ul, ''));
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={k++} className={cn('space-y-1.5 pl-6', ordered ? 'list-decimal' : 'list-disc')}>
          {items.map((it, j) => (
            <li key={j} className="pl-1 marker:text-ink-muted">
              {inline(it)}
            </li>
          ))}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#|```|>|\||[-*]\s|\d+\.\s)/.test(lines[i]!)
    ) {
      para.push(lines[i++]!);
    }
    blocks.push(<p key={k++}>{inline(para.join(' '))}</p>);
  }
  return (
    <div className={cn('space-y-4 text-base leading-7 text-ink', className)}>
      {blocks.map((b, j) => (
        <Fragment key={j}>{b}</Fragment>
      ))}
    </div>
  );
}
