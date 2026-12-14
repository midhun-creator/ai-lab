import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import type { SystemRole, UserStatus } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

export const TEST_PASSWORD = 'Correct-horse-42';
let hashCache: string | undefined;

/** Builds isolated fixtures: each call uses unique codes, so test files never collide. */
export async function makeInstitution(prisma: PrismaService) {
  const tag = randomUUID().slice(0, 8);
  const institution = await prisma.institution.create({
    data: { name: `Test College ${tag}`, code: `T${tag}` },
  });
  const department = await prisma.department.create({
    data: { institutionId: institution.id, name: 'Computer Engineering', code: 'CE' },
  });
  hashCache ??= await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id });

  async function makeUser(
    opts: {
      role?: SystemRole;
      status?: UserStatus;
      departmentAdminOf?: string;
      username?: string;
    } = {},
  ) {
    const username = opts.username ?? `u_${randomUUID().slice(0, 8)}`;
    const user = await prisma.user.create({
      data: {
        institutionId: institution.id,
        username,
        email: `${username}@test.example.edu`,
        fullName: `User ${username}`,
        passwordHash: hashCache!,
        status: opts.status ?? 'ACTIVE',
      },
    });
    if (opts.role) {
      await prisma.roleAssignment.create({
        data: {
          userId: user.id,
          role: opts.role,
          scopeType: 'INSTITUTION',
          scopeId: institution.id,
        },
      });
    }
    if (opts.departmentAdminOf) {
      await prisma.roleAssignment.create({
        data: {
          userId: user.id,
          role: 'DEPARTMENT_ADMIN',
          scopeType: 'DEPARTMENT',
          scopeId: opts.departmentAdminOf,
        },
      });
    }
    return user;
  }

  return { institution, department, makeUser };
}
