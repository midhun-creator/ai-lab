import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compare, Interner, prepare, starterValues, tokenize } from '../src/integrity/engine.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Code similarity checks. Six students hand in lab code: an original, an exact copy with new
 * comments and spacing, a renamed copy, a partial copy, an independent solution and one that
 * is only the starter code. Starter code from the teacher must never count as copying.
 */

const STARTER = `# Read the numbers, sort them, print the result and the average.
data = list(map(int, input().split()))
result = solve(data)
print(*result)
print(average(result))
`;

const ORIGINAL = `${STARTER}
def solve(values):
    n = len(values)
    for i in range(n):
        swapped = False
        for j in range(0, n - i - 1):
            if values[j] > values[j + 1]:
                values[j], values[j + 1] = values[j + 1], values[j]
                swapped = True
        if not swapped:
            break
    return values

def average(values):
    total = 0
    for v in values:
        total += v
    return total / len(values)
`;

/** Same code, comments and spacing changed. */
const EXACT = `${STARTER}
# my own bubble sort
def solve(values):
    n = len( values )
    for i in range(n):   # outer pass
        swapped = False

        for j in range(0, n - i - 1):
            if values[j] > values[j + 1]:
                values[j], values[j + 1] = values[j + 1], values[j]
                swapped = True
        if not swapped:
            break
    return values

def average(values):
    """Mean of the list."""
    total = 0
    for v in values:
        total += v
    return total / len(values)
`;

/** Every name and literal changed, structure kept. */
const RENAMED = `${STARTER}
def solve(arr):
    size = len(arr)
    for a in range(size):
        changed = True
        for b in range(1, size - a - 2):
            if arr[b] > arr[b + 2]:
                arr[b], arr[b + 2] = arr[b + 2], arr[b]
                changed = False
        if not changed:
            break
    return arr

def average(nums):
    acc = 10
    for x in nums:
        acc += x
    return acc / len(nums)
`;

/** The sort is copied (renamed); the rest is the student's own. */
const PARTIAL = `${STARTER}
def solve(items):
    count = len(items)
    for p in range(count):
        moved = False
        for q in range(0, count - p - 1):
            if items[q] > items[q + 1]:
                items[q], items[q + 1] = items[q + 1], items[q]
                moved = True
        if not moved:
            break
    return items

def average(items):
    if not items:
        return 0.0
    lo, hi = min(items), max(items)
    spread = hi - lo
    print("spread", spread)
    return sum(items) / len(items) if spread >= 0 else 0
`;

/** Written independently. */
const OWN = `${STARTER}
def solve(arr):
    while True:
        done = True
        k = 1
        while k < len(arr):
            if arr[k - 1] > arr[k]:
                tmp = arr[k]
                arr[k] = arr[k - 1]
                arr[k - 1] = tmp
                done = False
            k += 1
        if done:
            return arr

average = lambda xs: sum(xs) / max(1, len(xs))
`;

/** The starter with one tiny change: too little of their own to compare. */
const SHORT = `${STARTER}
def solve(v):
    return sorted(v)
`;

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
let expId: string;
let lonelyExpId: string;
let assignmentId: string;

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: day(-200),
      endsOn: day(160),
    },
  });
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 6,
      label: 'Semester 6',
      startsOn: day(-60),
      endsOn: day(60),
    },
  });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const assistant = await fx.makeUser({ role: 'TEACHER' });
  const outsider = await fx.makeUser({ role: 'TEACHER' });
  const names = ['original', 'exact', 'renamed', 'partial', 'own', 'short'] as const;
  const students = await Promise.all(names.map(() => fx.makeUser({ role: 'STUDENT' })));
  names.forEach((n, i) => (ids[n] = students[i]!.id));
  for (const s of students) {
    await prisma.studentProfile.create({
      data: {
        userId: s.id,
        registrationNo: randomUUID().slice(0, 8),
        institutionId: fx.institution.id,
      },
    });
  }
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'PY2',
      title: 'Python lab',
      status: 'PUBLISHED',
      enrolments: { create: students.map((s) => ({ userId: s.id })) },
      staff: {
        create: [{ userId: teacher.id }, { userId: assistant.id, role: 'ASSISTANT' }],
      },
    },
  });
  const section = await prisma.courseSection.create({
    data: { courseId: course.id, title: 'Sorting', position: 1, status: 'PUBLISHED' },
  });
  const experiment = (position: number, number: number) =>
    prisma.activity.create({
      data: {
        courseId: course.id,
        sectionId: section.id,
        type: 'EXPERIMENT',
        title: `Bubble sort ${number}`,
        position,
        status: 'PUBLISHED',
        experiment: {
          create: {
            number,
            aim: 'Sort a list',
            theory: '',
            algorithm: '',
            expectedOutput: '',
            starterCode: STARTER,
            dueAt: day(7),
            maxMarks: 10,
          },
        },
      },
    });
  expId = (await experiment(1, 1)).id;
  lonelyExpId = (await experiment(2, 2)).id;

  const codes = {
    original: ORIGINAL,
    exact: EXACT,
    renamed: RENAMED,
    partial: PARTIAL,
    own: OWN,
    short: SHORT,
  };
  for (const n of names) {
    await prisma.labSubmission.create({
      data: {
        experimentId: expId,
        studentId: ids[n]!,
        status: 'SUBMITTED',
        currentVersionNo: 1,
        versions: { create: { versionNo: 1, code: codes[n] } },
      },
    });
  }
  await prisma.labSubmission.create({
    data: {
      experimentId: lonelyExpId,
      studentId: ids.original!,
      status: 'SUBMITTED',
      currentVersionNo: 1,
      versions: { create: { versionNo: 1, code: ORIGINAL } },
    },
  });

  const essay =
    'Normalisation removes redundancy from a relational schema. First normal form requires atomic values in every column. Second normal form removes partial dependencies on a composite key. Third normal form removes transitive dependencies so that every non key attribute depends on the key, the whole key and nothing but the key.';
  const a = await prisma.activity.create({
    data: {
      courseId: course.id,
      sectionId: section.id,
      type: 'ASSIGNMENT',
      title: 'Normal forms',
      position: 3,
      status: 'PUBLISHED',
      assignment: {
        create: {
          instructions: 'Explain normal forms.',
          opensAt: day(-5),
          dueAt: day(2),
          cutoffAt: day(2),
          maxMarks: 10,
        },
      },
    },
  });
  assignmentId = a.id;
  const bodies = [
    essay,
    essay.toUpperCase(),
    'I did not finish this one yet, sorry about that, I will hand it in later with the rest of the work and the diagrams for every normal form we covered in class this week.',
  ];
  for (const [i, n] of (['original', 'exact', 'own'] as const).entries()) {
    await prisma.submission.create({
      data: {
        assignmentId,
        studentId: ids[n]!,
        status: 'SUBMITTED',
        currentVersionNo: 1,
        lastSubmittedAt: new Date(),
        versions: { create: { versionNo: 1, textBody: bodies[i]! } },
      },
    });
  }

  for (const [k, u] of Object.entries({ teacher, assistant, outsider, student: students[0]! })) {
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: u.username, password: TEST_PASSWORD });
    tokens[k] = res.body.accessToken;
  }
});
afterAll(async () => {
  await app?.close();
});

const as = (who: string) => ({
  get: (path: string) =>
    http().get(`/v1/teacher/integrity${path}`).set('authorization', `Bearer ${tokens[who]}`),
  post: (path: string) =>
    http().post(`/v1/teacher/integrity${path}`).set('authorization', `Bearer ${tokens[who]}`),
  put: (path: string) =>
    http().put(`/v1/teacher/integrity${path}`).set('authorization', `Bearer ${tokens[who]}`),
});

async function finished(runId: string) {
  for (let i = 0; i < 100; i++) {
    const r = await as('teacher').get(`/runs/${runId}`).expect(200);
    if (r.body.status !== 'RUNNING') return r.body;
    await new Promise((res) => setTimeout(res, 50));
  }
  throw new Error('run did not finish');
}

const between = <T extends { a: { id: string }; b: { id: string } }>(
  pairs: T[],
  x: string,
  y: string,
) =>
  pairs.find(
    (p) => (p.a.id === ids[x] && p.b.id === ids[y]) || (p.a.id === ids[y] && p.b.id === ids[x]),
  );

describe('similarity engine', () => {
  it('drops comments, docstrings and spacing from the token stream', () => {
    const t = tokenize('x = 1  # one\n"""doc"""\ny = "s"\n', 'python');
    expect(t.map((x) => x.raw)).toEqual(['x', '=', '1', 'y', '=', '"s"']);
    expect(t.map((x) => x.norm)).toEqual(['V', '=', 'N', 'V', '=', 'S']);
    expect(t.map((x) => x.line)).toEqual([1, 1, 1, 3, 3, 3]);
    const c = tokenize('int a = 2; // two\n/* block */ printf("%d", a);', 'clike');
    expect(c.map((x) => x.norm)).toEqual([
      'int',
      'V',
      '=',
      'N',
      ';',
      'printf',
      '(',
      'S',
      ',',
      'V',
      ')',
      ';',
    ]);
  });

  it('masks starter code so shared boilerplate scores nothing', () => {
    const intern = new Interner();
    const starter = starterValues(STARTER, 'python', intern);
    const a = prepare(STARTER, 'python', intern, starter);
    expect(a.own).toBe(0);
    expect(a.skipped).toBe('SHORT');
    const own = prepare(OWN, 'python', intern, starter);
    const orig = prepare(ORIGINAL, 'python', intern, starter);
    const r = compare(own, orig, 'python');
    expect(r?.score ?? 0).toBeLessThan(40);
  });

  it('treats a copy with its functions reordered as renamed', () => {
    const intern = new Interner();
    const starter = starterValues(STARTER, 'python', intern);
    const [sort, avg] = ORIGINAL.slice(STARTER.length).split('\ndef average');
    const reordered = `${STARTER}\ndef average${avg}\n${sort}`;
    const r = compare(
      prepare(ORIGINAL, 'python', intern, starter),
      prepare(reordered, 'python', intern, starter),
      'python',
    );
    expect(r?.kind).toBe('RENAMED');
    expect(r!.score).toBeGreaterThanOrEqual(95);
  });
});

describe('integrity checks', () => {
  let runId: string;
  let run: {
    status: string;
    pairs: {
      id: string;
      kind: string;
      score: number;
      a: { id: string };
      b: { id: string };
      cluster: number | null;
      band: string;
    }[];
    clusters: { students: { id: string }[] }[];
    entries: { student: { id: string }; skipped: string | null }[];
    included: number;
    skipped: number;
  };

  it('keeps students and outsiders out', async () => {
    const body = { source: 'LAB', taskId: expId };
    expect((await as('student').post('/runs').send(body)).status).toBe(403);
    expect((await as('student').get('')).status).toBe(403);
    expect((await as('outsider').post('/runs').send(body)).status).toBe(404);
    expect((await as('outsider').get(`/tasks/lab/${expId}`)).status).toBe(404);
    expect((await http().post('/v1/teacher/integrity/runs').send(body)).status).toBe(401);
    expect((await as('teacher').post('/runs').send({ source: 'LAB', taskId: 'nope' })).status).toBe(
      422,
    );
  });

  it('needs at least two submissions', async () => {
    const r = await as('teacher').post('/runs').send({ source: 'LAB', taskId: lonelyExpId });
    expect(r.status).toBe(422);
  });

  it('runs a check in the background and audits it', async () => {
    const r = await as('teacher').post('/runs').send({ source: 'LAB', taskId: expId }).expect(202);
    runId = r.body.id;
    run = await finished(runId);
    expect(run.status).toBe('DONE');
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'integrity.run.started', entityId: runId },
    });
    expect(audit?.after).toMatchObject({ source: 'LAB', submissions: 6 });
  });

  it('skips submissions that are only starter code', () => {
    const short = run.entries.find((e) => e.student.id === ids.short);
    expect(short?.skipped).toBe('SHORT');
    expect(run.skipped).toBe(1);
    expect(run.included).toBe(5);
    expect(run.pairs.some((p) => p.a.id === ids.short || p.b.id === ids.short)).toBe(false);
  });

  it('finds an exact copy despite new comments and spacing', () => {
    const p = between(run.pairs, 'original', 'exact');
    expect(p).toMatchObject({ kind: 'EXACT', score: 100, band: 'VERY_HIGH' });
  });

  it('finds a renamed copy', () => {
    const p = between(run.pairs, 'original', 'renamed');
    expect(p).toMatchObject({ kind: 'RENAMED', score: 100 });
  });

  it('finds a partial copy with a middling score', () => {
    const p = between(run.pairs, 'original', 'partial');
    expect(p?.kind).toBe('PARTIAL');
    expect(p!.score).toBeGreaterThanOrEqual(40);
    expect(p!.score).toBeLessThan(100);
  });

  it('does not flag independent work that shares the starter code', () => {
    expect(between(run.pairs, 'original', 'own')).toBeUndefined();
    expect(between(run.pairs, 'exact', 'own')).toBeUndefined();
  });

  it('groups three or more students into a cluster', () => {
    expect(run.clusters.length).toBeGreaterThanOrEqual(1);
    const members = run.clusters[0]!.students.map((s) => s.id);
    expect(members).toEqual(expect.arrayContaining([ids.original, ids.exact, ids.renamed]));
    expect(between(run.pairs, 'original', 'exact')!.cluster).toBe(1);
  });

  it('lists pairs highest first and returns matched line ranges', async () => {
    const scores = run.pairs.map((p) => p.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    const p = between(run.pairs, 'original', 'partial')!;
    const d = await as('teacher').get(`/pairs/${p.id}`).expect(200);
    expect(d.body.sideA.code).toContain('def solve');
    expect(d.body.matches.length).toBeGreaterThan(0);
    for (const m of d.body.matches) {
      expect(m.aStart).toBeGreaterThan(5); // never inside the starter lines
      expect(m.aEnd).toBeGreaterThanOrEqual(m.aStart);
      expect(m.bEnd).toBeGreaterThanOrEqual(m.bStart);
    }
    expect((await as('outsider').get(`/pairs/${p.id}`)).status).toBe(404);
    expect((await as('outsider').get(`/runs/${runId}`)).status).toBe(404);
  });

  it('records verdicts with a note, audited', async () => {
    const p = between(run.pairs, 'original', 'exact')!;
    await as('teacher').put(`/pairs/${p.id}/verdict`).send({ verdict: 'CONFIRMED' }).expect(422);
    await as('teacher').put(`/pairs/${p.id}/verdict`).send({ verdict: 'MAYBE' }).expect(422);
    await as('assistant')
      .put(`/pairs/${p.id}/verdict`)
      .send({ verdict: 'NEEDS_TALK', note: 'Same bubble sort, line for line.' })
      .expect(200);
    const d = await as('teacher').get(`/pairs/${p.id}`).expect(200);
    expect(d.body).toMatchObject({
      verdict: 'NEEDS_TALK',
      note: 'Same bubble sort, line for line.',
    });
    expect(
      (await as('outsider').put(`/pairs/${p.id}/verdict`).send({ verdict: 'DISMISSED' })).status,
    ).toBe(404);
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'integrity.verdict.set', entityId: p.id },
    });
    expect(audit?.after).toMatchObject({ verdict: 'NEEDS_TALK' });
  });

  it('shows the latest run on the overview and task page', async () => {
    const o = await as('teacher').get('').expect(200);
    const item = o.body.find((t: { id: string }) => t.id === expId);
    expect(item).toMatchObject({ source: 'LAB', submissions: 6 });
    expect(item.latest).toMatchObject({ id: runId, status: 'DONE', pending: run.pairs.length - 1 });
    const t = await as('assistant').get(`/tasks/lab/${expId}`).expect(200);
    expect(t.body).toMatchObject({ hasStarter: true, submissions: 6 });
    expect(t.body.runs[0].id).toBe(runId);
  });

  it('checks assignment text too, without renaming words', async () => {
    const r = await as('teacher')
      .post('/runs')
      .send({ source: 'ASSIGNMENT', taskId: assignmentId })
      .expect(202);
    const done = await finished(r.body.id);
    expect(done.pairs).toHaveLength(1);
    expect(between(done.pairs, 'original', 'exact')).toMatchObject({ kind: 'EXACT', score: 100 });
  });
});
