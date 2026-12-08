import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/common/utils/hash.util';

const shouldRunDbTests = process.env.RUN_DB_INTEGRATION_TESTS === 'true';
const describeIfDb = shouldRunDbTests ? describe : describe.skip;

describeIfDb('PostgreSQL + Prisma Integration', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('persists user + role atomically and rolls back on duplicate email error', async () => {
    const email = `integration-${Date.now()}@enterprise.local`;
    const userRole = await prisma.role.findUnique({ where: { name: 'USER' } });
    expect(userRole).not.toBeNull();

    const created = await prisma.$transaction(async (tx) => {
      return tx.user.create({
        data: {
          name: 'Integration Test User',
          email,
          passwordHash: await hashPassword('StrongPass@123'),
          userRoles: {
            create: { roleId: userRole!.id },
          },
        },
      });
    });

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.organization.create({
          data: {
            name: 'Rollback Org',
            slug: `rollback-org-${Date.now()}`,
            ownerId: created.id,
          },
        });
        await tx.user.create({
          data: {
            name: 'Duplicate',
            email,
            passwordHash: 'hash',
          },
        });
      }),
    ).rejects.toThrow();

    const orgCount = await prisma.organization.count({ where: { ownerId: created.id } });
    expect(orgCount).toBe(0);

    await prisma.user.delete({ where: { id: created.id } });
  });
});
