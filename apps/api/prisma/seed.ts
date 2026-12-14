/**
 * Development/demo seed. Idempotent: safe to run repeatedly.
 * Run: pnpm db:seed
 *
 * Demo accounts (development only; every account uses SEED_PASSWORD, default below):
 *   admin            — institution administrator
 *   che.admin        — department administrator, Computer Hardware Engineering
 *   t.anitha         — teacher (CHE)
 *   t.rahul          — teacher (CHE)
 *   s.2401 … s.2412  — students, CHE Diploma batch 2024–27, semester 5
 *   s.suspended      — suspended student (for testing blocked login)
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { PrismaClient, type SystemRole } from '../src/generated/prisma/client.js';
import { seedAcademics } from './seed-academics.js';
import { seedQuestionPapers } from './seed-papers.js';
import { seedMarks } from './seed-marks.js';
import { seedIntegrity } from './seed-integrity.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to seed demo data in production.');
}

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'AiLab-demo-2026';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const STUDENT_NAMES = [
  'Aditya Menon',
  'Fathima Rinsha',
  'Arjun Nair',
  'Sneha Joseph',
  'Muhammed Fayiz',
  'Devika Suresh',
  'Nikhil Varghese',
  'Anjali Krishnan',
  'Rohit Das',
  'Meera Pillai',
  'Sanjay Kumar',
  'Ayesha Nasrin',
];

async function main() {
  const passwordHash = await argon2.hash(SEED_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const institution = await prisma.institution.upsert({
    where: { code: 'GPC' },
    update: {},
    create: { name: 'Government Polytechnic College', code: 'GPC', timezone: 'Asia/Kolkata' },
  });

  const che = await prisma.department.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'CHE' } },
    update: {},
    create: { institutionId: institution.id, name: 'Computer Hardware Engineering', code: 'CHE' },
  });
  await prisma.department.upsert({
    where: { institutionId_code: { institutionId: institution.id, code: 'ELE' } },
    update: {},
    create: { institutionId: institution.id, name: 'Electronics Engineering', code: 'ELE' },
  });

  const program = await prisma.program.upsert({
    where: { departmentId_code: { departmentId: che.id, code: 'DCHE' } },
    update: {},
    create: {
      departmentId: che.id,
      name: 'Diploma in Computer Hardware Engineering',
      code: 'DCHE',
      level: 'DIPLOMA',
      durationSemesters: 6,
    },
  });

  const year = await prisma.academicYear.upsert({
    where: { institutionId_label: { institutionId: institution.id, label: '2026–2027' } },
    update: {},
    create: {
      institutionId: institution.id,
      label: '2026–2027',
      startsOn: new Date('2026-06-01'),
      endsOn: new Date('2027-05-31'),
      status: 'ACTIVE',
    },
  });
  for (const [number, startsOn, endsOn, status] of [
    [5, '2026-06-01', '2026-11-30', 'CLOSED'],
    [6, '2026-12-01', '2027-05-31', 'ACTIVE'],
  ] as const) {
    await prisma.semester.upsert({
      where: { academicYearId_number: { academicYearId: year.id, number } },
      update: {},
      create: {
        academicYearId: year.id,
        number,
        label: `Semester ${number}`,
        startsOn: new Date(startsOn),
        endsOn: new Date(endsOn),
        status,
      },
    });
  }

  const batch = await prisma.batch.upsert({
    where: { programId_label_section: { programId: program.id, label: '2024–2027', section: 'A' } },
    update: {},
    create: { programId: program.id, label: '2024–2027', section: 'A', currentSemester: 6 },
  });

  async function user(args: {
    username: string;
    fullName: string;
    status?: 'ACTIVE' | 'SUSPENDED';
    roles: { role: SystemRole; scope: 'INSTITUTION' | 'DEPARTMENT'; scopeId: string }[];
    staff?: { employeeNo: string; designation: string };
    student?: { registrationNo: string };
  }) {
    const u = await prisma.user.upsert({
      where: { institutionId_username: { institutionId: institution.id, username: args.username } },
      update: {},
      create: {
        institutionId: institution.id,
        username: args.username,
        email: `${args.username}@gpc.example.edu`,
        fullName: args.fullName,
        passwordHash,
        status: args.status ?? 'ACTIVE',
      },
    });
    for (const r of args.roles) {
      await prisma.roleAssignment.upsert({
        where: {
          userId_role_scopeType_scopeId: {
            userId: u.id,
            role: r.role,
            scopeType: r.scope,
            scopeId: r.scopeId,
          },
        },
        update: {},
        create: { userId: u.id, role: r.role, scopeType: r.scope, scopeId: r.scopeId },
      });
    }
    if (args.staff) {
      await prisma.staffProfile.upsert({
        where: { userId: u.id },
        update: {},
        create: {
          userId: u.id,
          institutionId: institution.id,
          departmentId: che.id,
          ...args.staff,
        },
      });
    }
    if (args.student) {
      await prisma.studentProfile.upsert({
        where: { userId: u.id },
        update: {},
        create: {
          userId: u.id,
          institutionId: institution.id,
          batchId: batch.id,
          ...args.student,
        },
      });
    }
    return u;
  }

  const inst = { scope: 'INSTITUTION' as const, scopeId: institution.id };
  await user({
    username: 'admin',
    fullName: 'System Administrator',
    roles: [{ role: 'INSTITUTION_ADMIN', ...inst }],
    staff: { employeeNo: 'EMP-0001', designation: 'Administrator' },
  });
  const lakshmi = await user({
    username: 'che.admin',
    fullName: 'Dr. Lakshmi Varma',
    roles: [
      { role: 'TEACHER', ...inst },
      { role: 'DEPARTMENT_ADMIN', scope: 'DEPARTMENT', scopeId: che.id },
    ],
    staff: { employeeNo: 'EMP-0101', designation: 'Head of Department' },
  });
  const anitha = await user({
    username: 't.anitha',
    fullName: 'Anitha Ramesh',
    roles: [{ role: 'TEACHER', ...inst }],
    staff: { employeeNo: 'EMP-0102', designation: 'Lecturer' },
  });
  const rahul = await user({
    username: 't.rahul',
    fullName: 'Rahul Krishnan',
    roles: [{ role: 'TEACHER', ...inst }],
    staff: { employeeNo: 'EMP-0103', designation: 'Lecturer' },
  });
  const students: string[] = [];
  for (const [i, name] of STUDENT_NAMES.entries()) {
    const n = String(i + 1).padStart(2, '0');
    const s = await user({
      username: `s.24${n}`,
      fullName: name,
      roles: [{ role: 'STUDENT', ...inst }],
      student: { registrationNo: `24CHE${n}` },
    });
    students.push(s.id);
  }
  await user({
    username: 's.suspended',
    fullName: 'Suspended Student',
    status: 'SUSPENDED',
    roles: [{ role: 'STUDENT', ...inst }],
    student: { registrationNo: '24CHE99' },
  });

  const sem6 = await prisma.semester.findUniqueOrThrow({
    where: { academicYearId_number: { academicYearId: year.id, number: 6 } },
  });
  await seedAcademics(prisma, {
    institutionId: institution.id,
    departmentId: che.id,
    semesterId: sem6.id,
    semesterStart: sem6.startsOn,
    teachers: { anitha: anitha.id, rahul: rahul.id, lakshmi: lakshmi.id },
    students,
  });
  await seedQuestionPapers(prisma);
  await seedMarks(prisma);
  await seedIntegrity(prisma);

  const counts = {
    users: await prisma.user.count(),
    departments: await prisma.department.count(),
  };
  console.log(`Seed complete: ${counts.users} users, ${counts.departments} departments.`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
