import { z } from 'zod';
import type { CourseRef } from './learning.js';
import type { ReviewStudent } from './review.js';

/**
 * Code similarity (integrity) checks. A teacher runs one over every student's latest
 * submission for an experiment or assignment; the run lists pairs that share code, how
 * they match (exact, renamed or partial), groups of three or more, and the matched lines.
 * Teacher-only: students never see a run, a score or a verdict. See docs/data-model.md.
 */

export type IntegritySource = 'LAB' | 'ASSIGNMENT';
export type IntegrityRunStatus = 'RUNNING' | 'DONE' | 'FAILED';
export type IntegrityMatchKind = 'EXACT' | 'RENAMED' | 'PARTIAL';
export type IntegrityVerdict = 'PENDING' | 'DISMISSED' | 'CONFIRMED' | 'NEEDS_TALK';
export type IntegrityBand = 'VERY_HIGH' | 'HIGH' | 'MEDIUM';

/** Score bands. Pairs below MEDIUM are not stored; clusters join pairs from HIGH up. */
export const INTEGRITY_BANDS = { VERY_HIGH: 85, HIGH: 65, MEDIUM: 40 } as const;
/** Submissions with fewer of their own tokens (after starter code) are skipped. */
export const INTEGRITY_MIN_TOKENS = 20;

export function integrityBand(score: number): IntegrityBand {
  if (score >= INTEGRITY_BANDS.VERY_HIGH) return 'VERY_HIGH';
  if (score >= INTEGRITY_BANDS.HIGH) return 'HIGH';
  return 'MEDIUM';
}

export const RunIntegritySchema = z.object({
  source: z.enum(['LAB', 'ASSIGNMENT']),
  taskId: z.uuid(),
});
export type RunIntegrityRequest = z.input<typeof RunIntegritySchema>;

export const IntegrityVerdictSchema = z.object({
  verdict: z.enum(['PENDING', 'DISMISSED', 'CONFIRMED', 'NEEDS_TALK']),
  note: z.string().trim().max(2000).default(''),
});
export type IntegrityVerdictRequest = z.input<typeof IntegrityVerdictSchema>;

/** A run's headline numbers, shown in lists and on the task page. */
export interface IntegrityRunSummary {
  id: string;
  status: IntegrityRunStatus;
  progress: number;
  startedAt: string;
  finishedAt: string | null;
  startedBy: string;
  /** Submissions compared (not skipped). */
  included: number;
  skipped: number;
  pairsCompared: number;
  /** Stored pairs by band. */
  flagged: { veryHigh: number; high: number; medium: number };
  highest: number | null;
  clusterCount: number;
  /** Pairs the teacher has not given a verdict on yet. */
  pending: number;
}

/** One checkable task on the overview page. */
export interface IntegrityTaskItem {
  source: IntegritySource;
  id: string;
  title: string;
  /** Experiment number, for lab tasks. */
  number: number | null;
  language: string | null;
  course: CourseRef;
  /** Students with a submitted version. */
  submissions: number;
  dueAt: string;
  latest: IntegrityRunSummary | null;
}

export interface IntegrityEntryView {
  id: string;
  student: ReviewStudent;
  tokens: number;
  lines: number;
  skipped: 'SHORT' | 'EMPTY' | null;
}

export interface IntegrityPairItem {
  id: string;
  a: ReviewStudent;
  b: ReviewStudent;
  score: number;
  band: IntegrityBand;
  coverageA: number;
  coverageB: number;
  kind: IntegrityMatchKind;
  matchedTokens: number;
  longestRun: number;
  regions: number;
  verdict: IntegrityVerdict;
  note: string;
  /** Cluster number (1-based) when the pair belongs to a group of three or more. */
  cluster: number | null;
}

export interface IntegrityCluster {
  no: number;
  students: ReviewStudent[];
  /** Pair ids inside the group. */
  pairIds: string[];
  /** Mean and highest score of its pairs. */
  mean: number;
  highest: number;
}

export interface IntegrityTask {
  source: IntegritySource;
  id: string;
  title: string;
  number: number | null;
  language: string | null;
  course: CourseRef;
  submissions: number;
  hasStarter: boolean;
  runs: IntegrityRunSummary[];
}

export interface IntegrityRunDetail extends IntegrityRunSummary {
  task: { source: IntegritySource; id: string; title: string; course: CourseRef };
  error: string | null;
  entries: IntegrityEntryView[];
  /** Highest score first. Empty while running. */
  pairs: IntegrityPairItem[];
  clusters: IntegrityCluster[];
}

export interface IntegrityRegionView {
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
  tokens: number;
}

export interface IntegritySide {
  student: ReviewStudent;
  code: string;
  submittedAt: string;
  versionNo: number;
}

export interface IntegrityPairDetail extends IntegrityPairItem {
  runId: string;
  task: { source: IntegritySource; id: string; title: string; course: CourseRef };
  language: string | null;
  sideA: IntegritySide;
  sideB: IntegritySide;
  /** Matched stretches, in order on side A. */
  matches: IntegrityRegionView[];
  /** Starter code lines are not counted; shown so the teacher can tell. */
  starter: string;
  verdictBy: string | null;
  verdictAt: string | null;
}
