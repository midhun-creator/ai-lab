import { Injectable, Logger } from '@nestjs/common';
import {
  INTEGRITY_BANDS,
  integrityBand,
  type IntegrityCluster,
  type IntegrityEntryView,
  type IntegrityPairDetail,
  type IntegrityPairItem,
  type IntegrityRunDetail,
  type IntegrityRunSummary,
  type IntegritySide,
  type IntegritySource,
  type IntegrityTask,
  type IntegrityTaskItem,
  type IntegrityVerdictSchema,
  type ReviewStudent,
  type RunIntegritySchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { SettingsService } from '../settings/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { courseRef, staffCourses } from '../teaching/class-data.js';
import {
  clusters,
  compare,
  Interner,
  langOf,
  prepare,
  starterValues,
  type PairResult,
} from './engine.js';

type Run = z.output<typeof RunIntegritySchema>;
type Verdict = z.output<typeof IntegrityVerdictSchema>;

const studentSelect = {
  select: { id: true, fullName: true, studentProfile: { select: { registrationNo: true } } },
} as const;
const courseSelect = { select: { id: true, code: true, title: true, tint: true } } as const;

const studentRef = (u: {
  id: string;
  fullName: string;
  studentProfile: { registrationNo: string } | null;
}): ReviewStudent => ({
  id: u.id,
  fullName: u.fullName,
  registrationNo: u.studentProfile?.registrationNo ?? null,
});

/** A run still RUNNING after this long was cut off (the server restarted); it is shown as failed. */
const STALE_MS = 10 * 60e3;
/** Yield to the event loop after this many comparisons, so requests keep flowing. */
const BATCH = 20;

interface Submitted {
  student: { id: string; fullName: string; studentProfile: { registrationNo: string } | null };
  versionId: string;
  versionNo: number;
  submittedAt: Date;
  code: string;
}

interface TaskInfo {
  source: IntegritySource;
  id: string;
  title: string;
  number: number | null;
  language: string | null;
  starter: string;
  course: { id: string; code: string; title: string; tint: string };
}

const summarySelect = {
  id: true,
  status: true,
  progress: true,
  startedAt: true,
  finishedAt: true,
  pairsCompared: true,
  startedBy: { select: { fullName: true } },
  entries: { select: { skipped: true } },
  pairs: { select: { id: true, aId: true, bId: true, score: true, verdict: true } },
} as const;

type SummaryRow = {
  id: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  progress: number;
  startedAt: Date;
  finishedAt: Date | null;
  pairsCompared: number;
  startedBy: { fullName: string };
  entries: { skipped: string | null }[];
  pairs: { id: string; aId: string; bId: string; score: number; verdict: string }[];
};

const strong = <T extends { score: number }>(pairs: T[]) =>
  pairs.filter((p) => p.score >= INTEGRITY_BANDS.HIGH);

/**
 * Code similarity checks for teachers (docs/data-model.md, "Integrity"). Course staff run a
 * check over every student's latest submission for one experiment or assignment; the work
 * happens in the background and the run records its progress. Runs, their pairs and matched
 * regions are kept as history; verdicts are the only thing that changes afterwards.
 */
@Injectable()
export class IntegrityService {
  private readonly log = new Logger(IntegrityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /* ───────────── access ───────────── */

  /** The course of a task the caller is staff on; 404 otherwise (nothing is revealed). */
  private async task(userId: string, source: IntegritySource, id: string): Promise<TaskInfo> {
    const activity = await this.prisma.activity.findUnique({
      where: { id },
      include: { course: courseSelect, experiment: true, assignment: true },
    });
    const ok =
      activity &&
      (source === 'LAB' ? activity.experiment : activity.assignment) &&
      (await staffCourses(this.prisma, userId)).has(activity.courseId);
    if (!ok) throw AppError.notFound('Task');
    return {
      source,
      id,
      title: activity.title,
      number: activity.experiment?.number ?? null,
      language: activity.experiment?.language ?? null,
      starter: activity.experiment?.starterCode ?? '',
      course: activity.course,
    };
  }

  private async assertStaff(userId: string, courseId: string, what: string) {
    if (!(await staffCourses(this.prisma, userId)).has(courseId)) throw AppError.notFound(what);
  }

  /** Each student's latest submitted version. */
  private async submitted(t: TaskInfo): Promise<Submitted[]> {
    if (t.source === 'LAB') {
      const rows = await this.prisma.labSubmission.findMany({
        where: { experimentId: t.id, currentVersionNo: { gt: 0 } },
        include: { student: studentSelect, versions: { orderBy: { versionNo: 'desc' }, take: 1 } },
      });
      return rows.flatMap((r) => {
        const v = r.versions[0];
        return v
          ? [
              {
                student: r.student,
                versionId: v.id,
                versionNo: v.versionNo,
                submittedAt: v.submittedAt,
                code: v.code,
              },
            ]
          : [];
      });
    }
    const rows = await this.prisma.submission.findMany({
      where: { assignmentId: t.id, currentVersionNo: { gt: 0 } },
      include: { student: studentSelect, versions: { orderBy: { versionNo: 'desc' }, take: 1 } },
    });
    return rows.flatMap((r) => {
      const v = r.versions[0];
      return v
        ? [
            {
              student: r.student,
              versionId: v.id,
              versionNo: v.versionNo,
              submittedAt: v.submittedAt,
              code: v.textBody,
            },
          ]
        : [];
    });
  }

  /* ───────────── summaries ───────────── */

  private summary(r: SummaryRow): IntegrityRunSummary {
    const stale = r.status === 'RUNNING' && Date.now() - r.startedAt.getTime() > STALE_MS;
    const bands = { veryHigh: 0, high: 0, medium: 0 };
    for (const p of r.pairs) {
      const b = integrityBand(p.score);
      if (b === 'VERY_HIGH') bands.veryHigh++;
      else if (b === 'HIGH') bands.high++;
      else bands.medium++;
    }
    const skipped = r.entries.filter((e) => e.skipped).length;
    return {
      id: r.id,
      status: stale ? 'FAILED' : r.status,
      progress: r.progress,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      startedBy: r.startedBy.fullName,
      included: r.entries.length - skipped,
      skipped,
      pairsCompared: r.pairsCompared,
      flagged: bands,
      highest: r.pairs.length ? Math.max(...r.pairs.map((p) => p.score)) : null,
      clusterCount: clusters(strong(r.pairs).map((p) => ({ a: p.aId, b: p.bId }))).length,
      pending: r.pairs.filter((p) => p.verdict === 'PENDING').length,
    };
  }

  /** Every experiment and assignment on the caller's courses, with its latest run. */
  async overview(userId: string): Promise<IntegrityTaskItem[]> {
    const courseIds = [...(await staffCourses(this.prisma, userId)).keys()];
    const activities = await this.prisma.activity.findMany({
      where: { courseId: { in: courseIds }, type: { in: ['EXPERIMENT', 'ASSIGNMENT'] } },
      include: {
        course: courseSelect,
        experiment: {
          select: {
            number: true,
            language: true,
            dueAt: true,
            _count: { select: { labSubmissions: { where: { currentVersionNo: { gt: 0 } } } } },
          },
        },
        assignment: {
          select: {
            dueAt: true,
            _count: { select: { submissions: { where: { currentVersionNo: { gt: 0 } } } } },
          },
        },
      },
    });
    const runs = await this.prisma.integrityRun.findMany({
      where: { activityId: { in: activities.map((a) => a.id) } },
      orderBy: { startedAt: 'desc' },
      distinct: ['activityId'],
      select: { ...summarySelect, activityId: true },
    });
    const latest = new Map(runs.map((r) => [r.activityId, this.summary(r)]));
    return activities
      .flatMap((a): IntegrityTaskItem[] => {
        const base = {
          id: a.id,
          title: a.title,
          course: courseRef(a.course),
          latest: latest.get(a.id) ?? null,
        };
        if (a.experiment)
          return [
            {
              ...base,
              source: 'LAB',
              number: a.experiment.number,
              language: a.experiment.language,
              submissions: a.experiment._count.labSubmissions,
              dueAt: a.experiment.dueAt.toISOString(),
            },
          ];
        if (a.assignment)
          return [
            {
              ...base,
              source: 'ASSIGNMENT',
              number: null,
              language: null,
              submissions: a.assignment._count.submissions,
              dueAt: a.assignment.dueAt.toISOString(),
            },
          ];
        return [];
      })
      .sort((x, y) => y.dueAt.localeCompare(x.dueAt));
  }

  async taskDetail(userId: string, source: IntegritySource, id: string): Promise<IntegrityTask> {
    const t = await this.task(userId, source, id);
    const [subs, runs] = await Promise.all([
      this.submitted(t),
      this.prisma.integrityRun.findMany({
        where: { activityId: id },
        orderBy: { startedAt: 'desc' },
        take: 20,
        select: summarySelect,
      }),
    ]);
    return {
      source,
      id,
      title: t.title,
      number: t.number,
      language: t.language,
      course: courseRef(t.course),
      submissions: subs.length,
      hasStarter: t.starter.trim() !== '',
      runs: runs.map((r) => this.summary(r)),
    };
  }

  /* ───────────── running a check ───────────── */

  async start(p: Principal, body: Run, meta: RequestMeta) {
    await this.settings.assertTeacherFeature(p.institutionId, 'runIntegrity');
    const t = await this.task(p.userId, body.source, body.taskId);
    const running = await this.prisma.integrityRun.findFirst({
      where: {
        activityId: t.id,
        status: 'RUNNING',
        startedAt: { gt: new Date(Date.now() - STALE_MS) },
      },
    });
    if (running) return { id: running.id, status: running.status };

    const subs = await this.submitted(t);
    if (subs.length < 2) {
      throw AppError.validation(
        [
          {
            path: 'taskId',
            code: 'too_few',
            message: 'Needs at least two submissions to compare.',
          },
        ],
        'Needs at least two submissions to compare.',
      );
    }
    const run = await this.prisma.$transaction(async (tx) => {
      const r = await tx.integrityRun.create({
        data: {
          courseId: t.course.id,
          activityId: t.id,
          source: t.source,
          startedById: p.userId,
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'integrity.run.started',
          entityType: 'integrity_run',
          entityId: r.id,
          after: { source: t.source, activityId: t.id, submissions: subs.length },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return r;
    });
    void this.execute(run.id, t, subs);
    return { id: run.id, status: run.status };
  }

  /** Compares every pair in the background, writing progress as it goes. */
  private async execute(runId: string, t: TaskInfo, subs: Submitted[]) {
    try {
      const lang = langOf(t.language, t.source);
      const intern = new Interner();
      const starter = t.starter.trim() ? starterValues(t.starter, lang, intern) : null;
      const docs = subs.map((s) => ({ s, doc: prepare(s.code, lang, intern, starter) }));

      const entries = await this.prisma.$transaction(
        docs.map(({ s, doc }) =>
          this.prisma.integrityEntry.create({
            data: {
              runId,
              studentId: s.student.id,
              versionId: s.versionId,
              tokens: doc.own,
              lines: doc.lines,
              skipped: doc.skipped,
            },
            select: { id: true },
          }),
        ),
      );
      const included = docs
        .map((d, i) => ({ ...d, entryId: entries[i]!.id }))
        .filter((d) => !d.doc.skipped);

      const total = (included.length * (included.length - 1)) / 2;
      const found: { a: string; b: string; r: PairResult }[] = [];
      let done = 0;
      let reported = 0;
      for (let i = 0; i < included.length; i++) {
        for (let j = i + 1; j < included.length; j++) {
          const r = compare(included[i]!.doc, included[j]!.doc, lang);
          if (r && r.score >= INTEGRITY_BANDS.MEDIUM)
            found.push({ a: included[i]!.entryId, b: included[j]!.entryId, r });
          done++;
          if (done % BATCH === 0) {
            await new Promise((res) => setImmediate(res));
            const pct = Math.floor((done / total) * 95);
            if (pct >= reported + 5) {
              reported = pct;
              await this.prisma.integrityRun.update({
                where: { id: runId },
                data: { progress: pct, pairsCompared: done },
              });
            }
          }
        }
      }

      await this.prisma.$transaction(async (tx) => {
        for (const f of found) {
          await tx.integrityPair.create({
            data: {
              runId,
              aId: f.a,
              bId: f.b,
              score: f.r.score,
              coverageA: f.r.coverageA,
              coverageB: f.r.coverageB,
              kind: f.r.kind,
              matchedTokens: f.r.matchedTokens,
              longestRun: f.r.longestRun,
              regions: { createMany: { data: f.r.regions } },
            },
          });
        }
        await tx.integrityRun.update({
          where: { id: runId },
          data: { status: 'DONE', progress: 100, pairsCompared: total, finishedAt: new Date() },
        });
      });
    } catch (e) {
      this.log.error({ err: e, runId }, 'Similarity check failed');
      await this.prisma.integrityRun
        .update({
          where: { id: runId },
          data: {
            status: 'FAILED',
            error: 'The check stopped unexpectedly. Run it again.',
            finishedAt: new Date(),
          },
        })
        .catch(() => undefined);
    }
  }

  /* ───────────── results ───────────── */

  async run(userId: string, id: string): Promise<IntegrityRunDetail> {
    const r = await this.prisma.integrityRun.findUnique({
      where: { id },
      select: {
        ...summarySelect,
        courseId: true,
        source: true,
        error: true,
        activity: { select: { id: true, title: true, course: courseSelect } },
        entries: {
          select: { id: true, skipped: true, tokens: true, lines: true, student: studentSelect },
        },
        pairs: {
          select: {
            id: true,
            aId: true,
            bId: true,
            score: true,
            coverageA: true,
            coverageB: true,
            kind: true,
            matchedTokens: true,
            longestRun: true,
            verdict: true,
            note: true,
            _count: { select: { regions: true } },
          },
          orderBy: [{ score: 'desc' }, { matchedTokens: 'desc' }],
        },
      },
    });
    if (!r) throw AppError.notFound('Check');
    await this.assertStaff(userId, r.courseId, 'Check');

    const people = new Map(r.entries.map((e) => [e.id, studentRef(e.student)]));
    const groups = clusters(
      strong(r.pairs).map((p) => ({ a: p.aId, b: p.bId, id: p.id, score: p.score })),
    )
      .map((g) => ({
        g,
        mean: Math.round(g.pairs.reduce((n, p) => n + p.score, 0) / g.pairs.length),
      }))
      .sort((x, y) => y.g.members.size - x.g.members.size || y.mean - x.mean);
    const clusterOf = new Map<string, number>();
    const clusterList: IntegrityCluster[] = groups.map(({ g, mean }, i) => {
      for (const p of g.pairs) clusterOf.set(p.id, i + 1);
      return {
        no: i + 1,
        students: [...g.members]
          .map((m) => people.get(m)!)
          .sort((a, b) => a.fullName.localeCompare(b.fullName)),
        pairIds: g.pairs.map((p) => p.id),
        mean,
        highest: Math.max(...g.pairs.map((p) => p.score)),
      };
    });

    const entries: IntegrityEntryView[] = r.entries
      .map((e) => ({
        id: e.id,
        student: studentRef(e.student),
        tokens: e.tokens,
        lines: e.lines,
        skipped: (e.skipped as IntegrityEntryView['skipped']) ?? null,
      }))
      .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));

    return {
      ...this.summary(r),
      task: {
        source: r.source,
        id: r.activity.id,
        title: r.activity.title,
        course: courseRef(r.activity.course),
      },
      error: r.error,
      entries,
      clusters: clusterList,
      pairs: r.pairs.map((p): IntegrityPairItem => ({
        id: p.id,
        a: people.get(p.aId)!,
        b: people.get(p.bId)!,
        score: p.score,
        band: integrityBand(p.score),
        coverageA: p.coverageA,
        coverageB: p.coverageB,
        kind: p.kind,
        matchedTokens: p.matchedTokens,
        longestRun: p.longestRun,
        regions: p._count.regions,
        verdict: p.verdict,
        note: p.note,
        cluster: clusterOf.get(p.id) ?? null,
      })),
    };
  }

  private async side(
    source: IntegritySource,
    versionId: string,
    student: ReviewStudent,
  ): Promise<IntegritySide> {
    if (source === 'LAB') {
      const v = await this.prisma.labSubmissionVersion.findUniqueOrThrow({
        where: { id: versionId },
      });
      return {
        student,
        code: v.code,
        versionNo: v.versionNo,
        submittedAt: v.submittedAt.toISOString(),
      };
    }
    const v = await this.prisma.submissionVersion.findUniqueOrThrow({ where: { id: versionId } });
    return {
      student,
      code: v.textBody,
      versionNo: v.versionNo,
      submittedAt: v.submittedAt.toISOString(),
    };
  }

  async pair(userId: string, id: string): Promise<IntegrityPairDetail> {
    const p = await this.prisma.integrityPair.findUnique({
      where: { id },
      include: {
        a: { include: { student: studentSelect } },
        b: { include: { student: studentSelect } },
        regions: { orderBy: [{ aStart: 'asc' }, { bStart: 'asc' }] },
        verdictBy: { select: { fullName: true } },
        run: {
          select: {
            id: true,
            courseId: true,
            source: true,
            pairs: {
              where: { score: { gte: INTEGRITY_BANDS.HIGH } },
              select: { id: true, aId: true, bId: true },
            },
            activity: {
              select: {
                id: true,
                title: true,
                course: courseSelect,
                experiment: { select: { language: true, starterCode: true } },
              },
            },
          },
        },
      },
    });
    if (!p) throw AppError.notFound('Pair');
    await this.assertStaff(userId, p.run.courseId, 'Pair');
    const a = studentRef(p.a.student);
    const b = studentRef(p.b.student);
    const [sideA, sideB] = await Promise.all([
      this.side(p.run.source, p.a.versionId, a),
      this.side(p.run.source, p.b.versionId, b),
    ]);
    const groups = clusters(p.run.pairs.map((x) => ({ a: x.aId, b: x.bId, id: x.id })));
    const cluster = groups.findIndex((g) => g.pairs.some((x) => x.id === p.id));
    return {
      id: p.id,
      runId: p.run.id,
      task: {
        source: p.run.source,
        id: p.run.activity.id,
        title: p.run.activity.title,
        course: courseRef(p.run.activity.course),
      },
      language: p.run.activity.experiment?.language ?? null,
      a,
      b,
      score: p.score,
      band: integrityBand(p.score),
      coverageA: p.coverageA,
      coverageB: p.coverageB,
      kind: p.kind,
      matchedTokens: p.matchedTokens,
      longestRun: p.longestRun,
      regions: p.regions.length,
      verdict: p.verdict,
      note: p.note,
      cluster: cluster >= 0 ? cluster + 1 : null,
      sideA,
      sideB,
      matches: p.regions.map(({ aStart, aEnd, bStart, bEnd, tokens }) => ({
        aStart,
        aEnd,
        bStart,
        bEnd,
        tokens,
      })),
      starter: p.run.activity.experiment?.starterCode ?? '',
      verdictBy: p.verdictBy?.fullName ?? null,
      verdictAt: p.verdictAt?.toISOString() ?? null,
    };
  }

  async setVerdict(p: Principal, id: string, body: Verdict, meta: RequestMeta) {
    const pair = await this.prisma.integrityPair.findUnique({
      where: { id },
      include: { run: { select: { courseId: true, status: true } } },
    });
    if (!pair) throw AppError.notFound('Pair');
    await this.assertStaff(p.userId, pair.run.courseId, 'Pair');
    if (body.verdict === 'CONFIRMED' && !body.note) {
      throw AppError.validation([
        { path: 'note', code: 'required', message: 'Add a note on what was copied.' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.integrityPair.update({
        where: { id },
        data: {
          verdict: body.verdict,
          note: body.note,
          verdictById: body.verdict === 'PENDING' ? null : p.userId,
          verdictAt: body.verdict === 'PENDING' ? null : new Date(),
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'integrity.verdict.set',
          entityType: 'integrity_pair',
          entityId: id,
          before: { verdict: pair.verdict, note: pair.note },
          after: { verdict: body.verdict, note: body.note },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id, verdict: body.verdict };
  }
}
