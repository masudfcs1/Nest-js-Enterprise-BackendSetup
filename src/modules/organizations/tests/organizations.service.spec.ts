import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrganizationMemberRole } from '@prisma/client';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { OrganizationRecord, OrganizationsRepository } from '../organizations.repository';
import { OrganizationsService } from '../organizations.service';

describe('OrganizationsService', () => {
  let service: OrganizationsService;
  let repository: jest.Mocked<OrganizationsRepository>;

  const ownerActor: AuthenticatedUser = {
    id: 'owner-1',
    email: 'owner@enterprise.local',
    name: 'Owner',
    roles: [RoleName.USER],
    permissions: [],
  };

  const outsiderActor: AuthenticatedUser = {
    id: 'outsider-1',
    email: 'outsider@enterprise.local',
    name: 'Outsider',
    roles: [RoleName.USER],
    permissions: [],
  };

  const sampleOrg: OrganizationRecord = {
    id: 'org-1',
    name: 'Acme',
    slug: 'acme',
    description: null,
    ownerId: 'owner-1',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    members: [
      {
        role: OrganizationMemberRole.OWNER,
        joinedAt: new Date(),
        user: { id: 'owner-1', name: 'Owner', email: 'owner@enterprise.local' },
      },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: OrganizationsRepository,
          useValue: {
            existsBySlug: jest.fn(),
            createWithOwner: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            userExists: jest.fn(),
            update: jest.fn(),
            upsertMember: jest.fn(),
            removeMember: jest.fn(),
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

    service = module.get<OrganizationsService>(OrganizationsService);
    repository = module.get(OrganizationsRepository);
  });

  it('creates organization and rejects duplicate slug', async () => {
    repository.existsBySlug.mockResolvedValueOnce(false);
    repository.createWithOwner.mockResolvedValueOnce(sampleOrg);

    const created = await service.createOrganization({ name: 'Acme', slug: 'acme' }, ownerActor);
    expect(created.slug).toBe('acme');

    repository.existsBySlug.mockResolvedValueOnce(true);
    await expect(
      service.createOrganization({ name: 'Acme', slug: 'acme' }, ownerActor),
    ).rejects.toThrow(ConflictException);
  });

  it('forbids outsider from reading private organization', async () => {
    repository.findUnique.mockResolvedValue(sampleOrg);
    await expect(service.findOrganizationById('org-1', outsiderActor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('prevents removing organization owner', async () => {
    repository.findUnique.mockResolvedValue(sampleOrg);
    await expect(service.removeMember('org-1', 'owner-1', ownerActor)).rejects.toThrow(
      BadRequestException,
    );
  });
});
