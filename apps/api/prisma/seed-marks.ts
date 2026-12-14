/**
 * Course types and demo internal-assessment marks. Python Programming Lab is a practical course;
 * the rest are theory. Marks run only while the marks table is empty, so this can be added to a
 * database that was seeded before marks existed. Values are fixed per student, not random.
 */
import { ASSESSMENT_SCHEMES, MARK_STEP } from '@ailab/contracts';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const PRACTICAL = ['CHE601'];

/** Marks entered so far this semester; the rest are still to come. */
const ENTERED: Record<'THEORY' | 'PRACTICAL', string[]> = {
  THEORY: ['test1', 'test2', 'assignment1'],
  PRACTICAL: ['labExam1', 'labExam2', 'openEnded', 'labWork'],
};

/** A stable mark between 55% and 100% of max, in half marks. */
function mark(seed: string, max: number) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const share = 0.55 + (((h >>> 0) % 1000) / 1000) * 0.45;
  return Math.round((max * share) / MARK_STEP) * MARK_STEP;
}

export async function seedMarks(prisma: PrismaClient) {
  await prisma.course.updateMany({
    where: { code: { in: PRACTICAL } },
    data: { assessment: 'PRACTICAL' },
  });
  if (await prisma.assessmentMark.count()) return;

  const courses = await prisma.course.findMany({
    where: { status: 'PUBLISHED' },
    include: {
      staff: { take: 1 },
      enrolments: {
        where: { status: 'ACTIVE' },
        include: { user: { include: { studentProfile: true } } },
      },
    },
  });
  for (const course of courses) {
    const teacher = course.staff[0]?.userId;
    if (!teacher) continue;
    const scheme = ASSESSMENT_SCHEMES[course.assessment];
    const data = course.enrolments.flatMap((e) =>
      ENTERED[course.assessment].map((component) => ({
        courseId: course.id,
        studentId: e.userId,
        component,
        marks: mark(
          `${course.code}:${e.user.studentProfile?.registrationNo}:${component}`,
          scheme.components.find((c) => c.key === component)!.max,
        ),
        updatedById: teacher,
      })),
    );
    await prisma.assessmentMark.createMany({ data });
  }
}
