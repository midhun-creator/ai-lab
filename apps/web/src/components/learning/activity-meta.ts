import type { ActivityKind, ResourceKind } from '@ailab/contracts';
import {
  FileDown,
  FileText,
  FlaskConical,
  Globe,
  PenLine,
  PlayCircle,
  ListChecks,
  type LucideIcon,
} from 'lucide-react';
import type { Tint } from '@/design/system';

/** One icon and colour per kind of activity, used in every list. */
export function activityLook(
  kind: ActivityKind,
  resourceKind?: ResourceKind,
): { icon: LucideIcon; tone: Tint; label: string } {
  if (kind === 'EXPERIMENT') return { icon: FlaskConical, tone: 'sage', label: 'Experiment' };
  if (kind === 'ASSIGNMENT') return { icon: PenLine, tone: 'sand', label: 'Assignment' };
  if (kind === 'QUIZ') return { icon: ListChecks, tone: 'clay', label: 'Quiz' };
  if (resourceKind === 'URL') return { icon: Globe, tone: 'blue', label: 'Link' };
  if (resourceKind === 'VIDEO') return { icon: PlayCircle, tone: 'blue', label: 'Video' };
  if (resourceKind === 'FILE') return { icon: FileDown, tone: 'lavender', label: 'PDF' };
  return { icon: FileText, tone: 'lavender', label: 'Reading' };
}
