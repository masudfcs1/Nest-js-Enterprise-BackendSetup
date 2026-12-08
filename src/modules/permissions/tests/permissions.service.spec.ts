import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { PermissionsRepository } from '../permissions.repository';
import { PermissionsService } from '../permissions.service';

describe('PermissionsService', () => {
  let service: PermissionsService;
  let repository: jest.Mocked<PermissionsRepository>;

  const actor: AuthenticatedUser = {
    id: 'admin-id',
    email: 'admin@enterprise.local',
    name: 'Admin',
    roles: [RoleName.SUPER_ADMIN],
    permissions: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsService,
        {
          provide: PermissionsRepository,
          useValue: {
            existsByNameOrResourceAction: jest.fn(),
            create: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            update: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            runInTransaction: jest.fn(async (fn: (tx: never) => Promise<unknown>) =>
              fn({} as never),
            ),
          },
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
    repository = module.get(PermissionsRepository);
  });

  it('throws ConflictException when permission already exists', async () => {
    repository.existsByNameOrResourceAction.mockResolvedValue(true);

    await expect(
      service.createPermission({ name: 'users.read', resource: 'users', action: 'read' }, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when permission is missing', async () => {
    repository.findUnique.mockResolvedValue(null);
    await expect(service.findPermissionById('missing')).rejects.toThrow(NotFoundException);
  });
});
