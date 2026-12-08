import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { PermissionsRepository } from '../../permissions/permissions.repository';
import { RoleRecord, RolesRepository } from '../roles.repository';
import { RolesService } from '../roles.service';

describe('RolesService', () => {
  let service: RolesService;
  let rolesRepository: jest.Mocked<RolesRepository>;
  let permissionsRepository: jest.Mocked<PermissionsRepository>;

  const mockTx = {} as never;
  const actor: AuthenticatedUser = {
    id: 'admin-id',
    email: 'admin@enterprise.local',
    name: 'Admin',
    roles: [RoleName.SUPER_ADMIN],
    permissions: [],
  };

  const sampleRole: RoleRecord = {
    id: 'role-1',
    name: 'AUDITOR',
    description: 'Auditor role',
    isSystem: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    rolePermissions: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        {
          provide: RolesRepository,
          useValue: {
            existsByName: jest.fn(),
            create: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            update: jest.fn(),
            replacePermissions: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: PermissionsRepository,
          useValue: {
            findByIds: jest.fn(),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            runInTransaction: jest.fn(async (fn: (tx: never) => Promise<unknown>) => fn(mockTx)),
          },
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
    rolesRepository = module.get(RolesRepository);
    permissionsRepository = module.get(PermissionsRepository);
  });

  it('prevents deleting system roles', async () => {
    rolesRepository.findUnique.mockResolvedValue({ ...sampleRole, isSystem: true });
    await expect(service.deleteRole('role-1', actor)).rejects.toThrow(ForbiddenException);
  });

  it('prevents renaming system roles', async () => {
    rolesRepository.findUnique.mockResolvedValue({ ...sampleRole, name: 'ADMIN', isSystem: true });
    await expect(service.updateRole('role-1', { name: 'CUSTOM' }, actor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects assigning invalid permission IDs', async () => {
    rolesRepository.findUnique.mockResolvedValue(sampleRole);
    permissionsRepository.findByIds.mockResolvedValue([]);

    await expect(
      service.assignPermissions('role-1', { permissionIds: ['perm-missing'] }, actor),
    ).rejects.toThrow(BadRequestException);
  });
});
