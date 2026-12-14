import type { FileRef } from '@ailab/contracts';
import { Download, ExternalLink, FileText, FileWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { text } from '@/design/system';
import { formatBytes, useFileUrl } from '@/lib/files';
import { cn } from '@/lib/utils';

/**
 * A stored PDF shown inside the page (the browser's own PDF viewer), with its name and
 * buttons to open it full-size or download it. Phones that can't show PDFs inline still
 * get the buttons.
 */
export function PdfViewer({
  file,
  title,
  height = 'tall',
  className,
  src,
}: {
  file: FileRef;
  /** Where to fetch it, when it isn't a course file (chat attachments). */
  src?: string;
  /** Accessible name of the embedded document, e.g. "Question paper". */
  title: string;
  height?: 'tall' | 'medium';
  className?: string;
}) {
  const { url, error, loading } = useFileUrl(src ?? `/v1/files/${file.id}`);
  const frame = height === 'tall' ? 'h-[72vh] min-h-[440px]' : 'h-[56vh] min-h-[360px]';
  return (
    <div className={cn('overflow-hidden rounded-tile border border-line-soft', className)}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft bg-shell/60 px-4 py-3">
        <IconTile icon={FileText} size="sm" />
        <span className="min-w-0 flex-1">
          <span className={cn(text.bodyStrong, 'block truncate')}>{file.filename}</span>
          <span className={text.meta}>PDF · {formatBytes(file.sizeBytes)}</span>
        </span>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" aria-disabled={!url || undefined}>
            <a href={url ?? undefined} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden /> Open
            </a>
          </Button>
          <Button asChild variant="outline" size="sm" aria-disabled={!url || undefined}>
            <a href={url ?? undefined} download={file.filename}>
              <Download aria-hidden /> Download
            </a>
          </Button>
        </div>
      </div>
      {loading ? (
        <Skeleton className={cn('rounded-none', frame)} />
      ) : error || !url ? (
        <EmptyState
          compact
          className="rounded-none"
          icon={FileWarning}
          title="Couldn't open this PDF"
          description="Check your connection and reload the page."
        />
      ) : (
        <iframe
          src={`${url}#navpanes=0&view=FitH`}
          title={title}
          className={cn('block w-full', frame)}
        />
      )}
    </div>
  );
}
