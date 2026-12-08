import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditStatus } from '@prisma/client';
import { AuditLogsRepository } from '../audit-logs.repository';
import { AuditLogsService } from '../audit-logs.service';

describe('AuditLogsService', () => {
  let service: AuditLogsService;
  let repository: jest.Mocked<AuditLogsRepository>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditLogsService,
        {
          provide: AuditLogsRepository,
          useValue: {
            create: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AuditLogsService>(AuditLogsService);
    repository = module.get(AuditLogsRepository);
  });

  it('does not throw if audit log persistence fails', async () => {
    repository.create.mockRejectedValue(new Error('db unavailable'));

    await expect(
      service.record({
        action: 'auth.login',
        resource: 'auth',
        status: AuditStatus.SUCCESS,
      }),
    ).resolves.toBeUndefined();
  });

  it('throws NotFoundException when audit log entry is missing', async () => {
    repository.findUnique.mockResolvedValue(null);
    await expect(service.findAuditLogById('missing')).rejects.toThrow(NotFoundException);
  });
});
