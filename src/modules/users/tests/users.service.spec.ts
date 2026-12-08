import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PermissionName } from '../../../common/enums/permission.enum';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { SortOrder } from '../../../shared/pagination/pagination-query.dto';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { RolesRepository } from '../../roles/roles.repository';
import { UserPublicRecord, UsersRepository } from '../users.repository';
import { UsersService } from '../users.service';

describe('UsersService', () => {
  let service: UsersService;
  let usersRepository: jest.Mocked<UsersRepository>;
  let rolesRepository: jest.Mocked<RolesRepository>;
  let prisma: { runInTransaction: jest.Mock };

  const mockTx = {} as never;

  const adminActor: AuthenticatedUser = {
    id: 'admin-id',
    email: 'admin@enterprise.local',
    name: 'Admin',
    roles: [RoleName.ADMIN],
    permissions: [
      PermissionName.USERS_CREATE,
      PermissionName.USERS_READ,
      PermissionName.USERS_UPDATE,
      PermissionName.USERS_DELETE,
      PermissionName.ROLES_MANAGE,
    ],
  };

  const standardActor: AuthenticatedUser = {
    id: 'user-1',
    email: 'user1@enterprise.local',
    name: 'User One',
    roles: [RoleName.USER],
    permissions: [PermissionName.ORGANIZATIONS_READ],
  };

  const sampleUserRecord: UserPublicRecord = {
    id: 'user-1',
    name: 'User One',
    email: 'user1@enterprise.local',
    isActive: true,
    emailVerifiedAt: null,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profile: {
      phone: null,
      timezone: 'UTC',
      bio: null,
      avatarUrl: null,
    },
    userRoles: [{ role: { id: 'role-user', name: 'USER' } }],
  };

  beforeEach(async () => {
    prisma = {
      runInTransaction: jest.fn(async (fn: (tx: never) => Promise<unknown>) => fn(mockTx)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: UsersRepository,
          useValue: {
            create: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            existsByEmail: jest.fn(),
            update: jest.fn(),
            updateStatus: jest.fn(),
            assignRoles: jest.fn(),
            delete: jest.fn(),
            revokeAllRefreshTokens: jest.fn(),
          },
        },
        {
          provide: RolesRepository,
          useValue: {
            findByIds: jest.fn(),
            findByName: jest.fn(),
          },
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
        {
          provide: AuditLogsService,
          useValue: {
            record: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    usersRepository = module.get(UsersRepository);
    rolesRepository = module.get(RolesRepository);
  });

  it('creates user with default USER role inside transaction', async () => {
    usersRepository.existsByEmail.mockResolvedValue(false);
    rolesRepository.findByName.mockResolvedValue({
      id: 'role-user',
      name: 'USER',
      description: null,
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      rolePermissions: [],
    });
    usersRepository.create.mockResolvedValue(sampleUserRecord);

    const created = await service.createUser(
      {
        name: 'User One',
        email: 'user1@enterprise.local',
        password: 'StrongPassword@123',
      },
      adminActor,
    );

    expect(created.email).toBe('user1@enterprise.local');
    expect(created.roles).toEqual(['USER']);
    expect(prisma.runInTransaction).toHaveBeenCalled();
  });

  it('throws ConflictException on duplicate email', async () => {
    usersRepository.existsByEmail.mockResolvedValue(true);

    await expect(
      service.createUser(
        { name: 'Dup', email: 'dup@enterprise.local', password: 'StrongPassword@123' },
        adminActor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('returns paginated users', async () => {
    usersRepository.findMany.mockResolvedValue({ items: [sampleUserRecord], total: 1 });

    const res = await service.findAllUsers({
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: SortOrder.DESC,
    });

    expect(res.items).toHaveLength(1);
    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('allows user to read own profile and forbids reading another user without permission', async () => {
    usersRepository.findUnique.mockResolvedValue(sampleUserRecord);

    const own = await service.findUserById('user-1', standardActor);
    expect(own.id).toBe('user-1');

    await expect(service.findUserById('user-2', standardActor)).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when user does not exist', async () => {
    usersRepository.findUnique.mockResolvedValue(null);
    await expect(service.findUserById('missing-id', adminActor)).rejects.toThrow(NotFoundException);
  });

  it('revokes refresh tokens when deactivating a user', async () => {
    usersRepository.findUnique.mockResolvedValue(sampleUserRecord);
    usersRepository.updateStatus.mockResolvedValue({ ...sampleUserRecord, isActive: false });

    const updated = await service.updateUserStatus('user-1', { isActive: false }, adminActor);
    expect(updated.isActive).toBe(false);
    expect(usersRepository.revokeAllRefreshTokens).toHaveBeenCalledWith('user-1', mockTx);
  });

  it('prevents non-SUPER_ADMIN from assigning SUPER_ADMIN role', async () => {
    usersRepository.findUnique.mockResolvedValue(sampleUserRecord);
    rolesRepository.findByIds.mockResolvedValue([
      {
        id: 'super-admin-role-id',
        name: RoleName.SUPER_ADMIN,
        description: null,
        isSystem: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        rolePermissions: [],
      },
    ]);

    await expect(
      service.assignUserRoles('user-1', { roleIds: ['super-admin-role-id'] }, adminActor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents deleting own account', async () => {
    await expect(service.deleteUser(adminActor.id, adminActor)).rejects.toThrow(
      BadRequestException,
    );
  });
});
