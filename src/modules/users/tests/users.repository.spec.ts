import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { SortOrder } from '../../../shared/pagination/pagination-query.dto';
import { UsersRepository } from '../users.repository';

describe('UsersRepository', () => {
  let repository: UsersRepository;
  let prisma: {
    $transaction: jest.Mock;
    user: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      user: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersRepository,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    repository = module.get<UsersRepository>(UsersRepository);
  });

  it('creates user with lowercase email and profile', async () => {
    prisma.user.create.mockResolvedValue({ id: 'u1' });
    await repository.create({
      name: 'Jane',
      email: 'JANE@ENTERPRISE.LOCAL',
      passwordHash: 'hash',
      roleIds: ['role-1'],
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'jane@enterprise.local',
        }),
      }),
    );
  });

  it('paginates non-deleted users in findMany', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }]);
    prisma.user.count.mockResolvedValue(1);

    const result = await repository.findMany({
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: SortOrder.DESC,
    });

    expect(result).toEqual({ items: [{ id: 'u1' }], total: 1 });
  });

  it('checks existsByEmail case-insensitively', async () => {
    prisma.user.count.mockResolvedValue(1);
    const exists = await repository.existsByEmail('User@Enterprise.Local');
    expect(exists).toBe(true);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { email: 'user@enterprise.local' },
    });
  });

  it('soft-deletes user on delete()', async () => {
    prisma.user.update.mockResolvedValue({ id: 'u1', isActive: false });
    await repository.delete('u1');
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u1' },
        data: expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }),
      }),
    );
  });
});
