import type { ActivityKind, ResourceKind } from '@ailab/contracts';
import { BookOpen, FlaskConical, Link2, PenLine, type LucideIcon } from 'lucide-react';
import type { Tint } from '@/design/system';

/**
 * The four kinds of thing a module holds. Teachers add and manage them in these sections, and
 * students find them in the same sections, with the same names, icons and colours.
 */
export type SectionKey = 'notes' | 'experiments' | 'assignments' | 'links';

export const MODULE_SECTIONS: {
  key: SectionKey;
  label: string;
  /** "Add …" on the teacher side. */
  one: string;
  /** What the section is for, as the teacher sees it. */
  blurb: string;
  /** What the section is for, as a student sees it. */
  studentBlurb: string;
  icon: LucideIcon;
  tone: Tint;
}[] = [
  {
    key: 'notes',
    label: 'Notes',
    one: 'notes',
    blurb: 'Typed readings and PDF notes students read in the app.',
    studentBlurb: 'Readings and PDF notes to work through.',
    icon: BookOpen,
    tone: 'lavender',
  },
  {
    key: 'experiments',
    label: 'Experiments',
    one: 'an experiment',
    blurb: 'Lab programs with test cases, a viva and a due date.',
    studentBlurb: 'Lab programs you write, test and submit.',
    icon: FlaskConical,
    tone: 'sage',
  },
  {
    key: 'assignments',
    label: 'Assignments',
    one: 'an assignment',
    blurb: 'Written or PDF work that you review and mark.',
    studentBlurb: 'Work you hand in for your teacher to mark.',
    icon: PenLine,
    tone: 'sand',
  },
  {
    key: 'links',
    label: 'Links & media',
    one: 'a link or video',
    blurb: 'Lab resources, references and videos elsewhere on the web.',
    studentBlurb: 'Lab resources, references and videos.',
    icon: Link2,
    tone: 'blue',
  },
];

/** Which section an item belongs in. */
export function sectionFor(kind: ActivityKind, resourceKind?: ResourceKind | null): SectionKey {
  if (kind === 'EXPERIMENT') return 'experiments';
  if (kind === 'ASSIGNMENT' || kind === 'QUIZ') return 'assignments';
  return resourceKind === 'URL' || resourceKind === 'VIDEO' ? 'links' : 'notes';
}

export const MODULE_VIEWS = ['overview', 'notes', 'experiments', 'assignments', 'links'] as const;
export type ModuleView = (typeof MODULE_VIEWS)[number];

/** `?view=` for a module page: a section, or nothing for the overview. */
export function moduleViewSearch(s: Record<string, unknown>): { view?: SectionKey } {
  return MODULE_VIEWS.includes(s.view as ModuleView) && s.view !== 'overview'
    ? { view: s.view as SectionKey }
    : {};
}
