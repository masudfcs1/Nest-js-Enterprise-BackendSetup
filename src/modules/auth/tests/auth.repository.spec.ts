import { Test, TestingModule } from '@nestjs/testing';
import { TokenType } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuthRepository } from '../auth.repository';

describe('AuthRepository', () => {
  let repository: AuthRepository;
  let prisma: {
    user: { findFirst: jest.Mock; count: jest.Mock; update: jest.Mock };
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; updateMany: jest.Mock };
    authToken: { findFirst: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findFirst: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      authToken: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthRepository,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    repository = module.get<AuthRepository>(AuthRepository);
  });

  it('normalizes email to lowercase in findUserByEmail', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await repository.findUserByEmail('Alice@Enterprise.Local');
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: 'alice@enterprise.local', deletedAt: null },
      }),
    );
  });

  it('revokes refresh token family', async () => {
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });
    await repository.revokeRefreshTokenFamily('family-123');
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'family-123', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('queries authToken by hash and type', async () => {
    prisma.authToken.findFirst.mockResolvedValue(null);
    await repository.findAuthTokenByHash('hash-1', TokenType.EMAIL_VERIFICATION);
    expect(prisma.authToken.findFirst).toHaveBeenCalledWith({
      where: { tokenHash: 'hash-1', type: TokenType.EMAIL_VERIFICATION },
    });
  });
});
