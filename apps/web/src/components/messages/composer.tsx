import {
  MAX_MESSAGE_ATTACHMENTS,
  MAX_MESSAGE_LENGTH,
  type MessageAttachment,
  type MessageItem,
} from '@ailab/contracts';
import { FileText, Lock, Paperclip, SendHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { toast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { surface, text } from '@/design/system';
import { formatBytes, useFileUrl } from '@/lib/files';
import {
  attachmentsLabel,
  checkAttachment,
  messageFileUrl,
  type Outgoing,
  sendTyping,
  uploadAttachment,
} from '@/lib/messages';
import { cn } from '@/lib/utils';

interface Upload {
  key: string;
  name: string;
  size: number;
  image: boolean;
  progress: number;
  done: MessageAttachment | null;
  ctrl: AbortController;
}

const drafts = new Map<string, string>();

/**
 * The composer: a solid writing card that grows with the text. Enter sends, Shift+Enter makes
 * a new line. Files (PDFs and pictures) upload as soon as they're picked or dropped, with
 * progress, so sending is instant. Each conversation keeps its own unsent draft.
 */
export function Composer({
  conversationId,
  placeholder,
  canPost,
  blockedReason,
  replyTo,
  onCancelReply,
  onSend,
}: {
  conversationId: string;
  placeholder: string;
  canPost: boolean;
  blockedReason: string;
  replyTo: MessageItem | null;
  onCancelReply: () => void;
  onSend: (out: Outgoing) => void;
}) {
  const [body, setBody] = useState(() => drafts.get(conversationId) ?? '');
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    drafts.set(conversationId, body);
  }, [conversationId, body]);
  useEffect(() => {
    if (replyTo) area.current?.focus();
  }, [replyTo]);
  // Grow with the text, up to about eight lines.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [body]);

  if (!canPost)
    return (
      <div
        className={cn(
          surface.wellRow,
          'flex items-center justify-center gap-2 px-4 py-3.5 text-md text-ink-muted',
        )}
      >
        <Lock className="size-4" aria-hidden /> {blockedReason}
      </div>
    );

  const add = (files: FileList | File[]) => {
    const list = [...files];
    if (uploads.length + list.length > MAX_MESSAGE_ATTACHMENTS) {
      toast.error(`Up to ${MAX_MESSAGE_ATTACHMENTS} files per message.`);
      return;
    }
    for (const file of list) {
      const problem = checkAttachment(file);
      if (problem) {
        toast.error(problem, { description: file.name });
        continue;
      }
      const u: Upload = {
        key: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        image: file.type.startsWith('image/'),
        progress: 0,
        done: null,
        ctrl: new AbortController(),
      };
      setUploads((x) => [...x, u]);
      uploadAttachment(
        file,
        (f) => setUploads((x) => x.map((y) => (y.key === u.key ? { ...y, progress: f } : y))),
        u.ctrl.signal,
      )
        .then((done) =>
          setUploads((x) => x.map((y) => (y.key === u.key ? { ...y, done, progress: 1 } : y))),
        )
        .catch((e: Error) => {
          setUploads((x) => x.filter((y) => y.key !== u.key));
          if (e.name !== 'AbortError') toast.error(e.message, { description: file.name });
        });
    }
  };

  const busy = uploads.some((u) => !u.done);
  const ready = (body.trim().length > 0 || uploads.length > 0) && !busy;
  const send = () => {
    if (!ready) return;
    onSend({ body: body.trim(), replyTo, attachments: uploads.map((u) => u.done!) });
    setBody('');
    setUploads([]);
    drafts.delete(conversationId);
    area.current?.focus();
  };

  return (
    <div
      className={cn(
        surface.cardSolid,
        'relative grid gap-2 p-2 transition-[box-shadow] duration-[var(--dur-micro)] focus-within:ring-[3px] focus-within:ring-accent-soft',
        dragging && 'ring-[3px] ring-accent',
      )}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) add(e.dataTransfer.files);
      }}
    >
      {replyTo && (
        <div className="animate-swap flex items-center gap-3 rounded-lg border-l-2 border-accent bg-shell/70 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Replying to {replyTo.sender?.name ?? 'message'}</p>
            <p className={cn(text.meta, 'truncate')}>
              {replyTo.body || attachmentsLabel(replyTo.attachments)}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Cancel reply" onClick={onCancelReply}>
            <X aria-hidden />
          </Button>
        </div>
      )}

      {uploads.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-1 pt-1" aria-label="Attachments">
          {uploads.map((u) => (
            <UploadTile
              key={u.key}
              u={u}
              onRemove={() => {
                u.ctrl.abort();
                setUploads((x) => x.filter((y) => y.key !== u.key));
              }}
            />
          ))}
        </ul>
      )}

      <div className="flex items-end gap-1.5">
        <input
          ref={picker}
          type="file"
          multiple
          accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = '';
          }}
        />
        <Tooltip label="Attach a PDF or picture">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Attach files"
            onClick={() => picker.current?.click()}
          >
            <Paperclip aria-hidden />
          </Button>
        </Tooltip>
        <textarea
          ref={area}
          value={body}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={1}
          placeholder={placeholder}
          aria-label="Message"
          onChange={(e) => {
            setBody(e.target.value);
            if (e.target.value.trim()) sendTyping(conversationId);
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (files.length) {
              e.preventDefault();
              add(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
            if (e.key === 'Escape' && replyTo) onCancelReply();
          }}
          className="max-h-[220px] min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-base leading-relaxed text-ink outline-none placeholder:text-ink-faint"
        />
        <Button
          size="icon"
          onClick={send}
          disabled={!ready}
          aria-label="Send"
          className={cn(
            'transition-transform duration-[var(--dur-micro)]',
            ready && 'animate-pop-in',
          )}
        >
          <SendHorizontal aria-hidden />
        </Button>
      </div>
      <p
        className={cn(
          text.meta,
          'hidden overflow-hidden whitespace-nowrap px-2 pb-0.5 text-xs sm:flex sm:items-center sm:gap-1.5',
        )}
      >
        <Kbd>Enter</Kbd> to send · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> for a new line · drop or paste
        files
        {body.length > MAX_MESSAGE_LENGTH - 400 && (
          <span className="ml-auto tabular">{MAX_MESSAGE_LENGTH - body.length} left</span>
        )}
      </p>
    </div>
  );
}

function UploadTile({ u, onRemove }: { u: Upload; onRemove: () => void }) {
  const preview = useFileUrl(u.image && u.done ? messageFileUrl(u.done.id) : null);
  return (
    <li className="animate-pop-in relative flex h-16 items-center gap-2.5 overflow-hidden rounded-lg border border-line-soft bg-shell/60 pr-9">
      {u.image ? (
        <span className="grid size-16 shrink-0 place-items-center bg-shell">
          {preview.url ? (
            <img src={preview.url} alt="" className="size-full object-cover" />
          ) : (
            <Paperclip className="size-4 text-ink-faint" />
          )}
        </span>
      ) : (
        <span className="ml-2.5 grid size-10 shrink-0 place-items-center rounded-lg bg-danger-soft text-danger">
          <FileText className="size-5" />
        </span>
      )}
      <span className={cn('min-w-0 max-w-[160px]', u.image && 'sr-only')}>
        <span className="block truncate text-sm font-semibold">{u.name}</span>
        <span className="text-xs text-ink-muted">
          {u.done ? formatBytes(u.size) : `${Math.round(u.progress * 100)}%`}
        </span>
      </span>
      {!u.done && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-shell">
          <span
            className="block h-full bg-accent transition-[width] duration-[var(--dur-micro)]"
            style={{ width: `${u.progress * 100}%` }}
          />
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${u.name}`}
        className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-surface text-ink-muted ring-1 ring-line-soft hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}
