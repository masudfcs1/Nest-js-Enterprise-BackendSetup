import { Injectable } from '@nestjs/common';
import { OrganizationMemberRole, Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { OrganizationQueryDto } from './dto/organization-query.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

const ORGANIZATION_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  ownerId: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  members: {
    select: {
      role: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.OrganizationSelect;

export type OrganizationRecord = Prisma.OrganizationGetPayload<{
  select: typeof ORGANIZATION_SELECT;
}>;

const ALLOWED_SORT_FIELDS = ['name', 'slug', 'createdAt', 'updatedAt'] as const;

@Injectable()
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async createWithOwner(
    dto: CreateOrganizationDto,
    ownerId: string,
    tx: PrismaTxClient,
  ): Promise<OrganizationRecord> {
    return tx.organization.create({
      data: {
        name: dto.name,
        slug: dto.slug.toLowerCase(),
        description: dto.description,
        ownerId,
        members: {
          create: {
            userId: ownerId,
            role: OrganizationMemberRole.OWNER,
          },
        },
      },
      select: ORGANIZATION_SELECT,
    });
  }

  async findMany(
    query: OrganizationQueryDto,
    scopedUserId?: string,
  ): Promise<{ items: OrganizationRecord[]; total: number }> {
    const where: Prisma.OrganizationWhereInput = {
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(scopedUserId
        ? {
            OR: [{ ownerId: scopedUserId }, { members: { some: { userId: scopedUserId } } }],
          }
        : {}),
      ...(query.search
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: query.search, mode: 'insensitive' } },
                  { slug: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.organization.findMany({
        where,
        select: ORGANIZATION_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string, tx?: PrismaTxClient): Promise<OrganizationRecord | null> {
    return this.getClient(tx).organization.findFirst({
      where: { id, deletedAt: null },
      select: ORGANIZATION_SELECT,
    });
  }

  async existsBySlug(slug: string, excludeId?: string): Promise<boolean> {
    const count = await this.prisma.organization.count({
      where: {
        slug: slug.toLowerCase(),
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return count > 0;
  }

  async userExists(userId: string, tx?: PrismaTxClient): Promise<boolean> {
    const count = await this.getClient(tx).user.count({
      where: { id: userId, deletedAt: null, isActive: true },
    });
    return count > 0;
  }

  async update(
    id: string,
    dto: UpdateOrganizationDto,
    tx?: PrismaTxClient,
  ): Promise<OrganizationRecord> {
    return this.getClient(tx).organization.update({
      where: { id },
      data: dto,
      select: ORGANIZATION_SELECT,
    });
  }

  async upsertMember(
    organizationId: string,
    userId: string,
    role: OrganizationMemberRole,
    tx: PrismaTxClient,
  ): Promise<OrganizationRecord> {
    await tx.organizationMember.upsert({
      where: {
        organizationId_userId: { organizationId, userId },
      },
      update: { role },
      create: { organizationId, userId, role },
    });

    const org = await tx.organization.findUnique({
      where: { id: organizationId },
      select: ORGANIZATION_SELECT,
    });

    if (!org) {
      throw new Error(`Organization ${organizationId} not found`);
    }

    return org;
  }

  async removeMember(
    organizationId: string,
    userId: string,
    tx: PrismaTxClient,
  ): Promise<OrganizationRecord> {
    await tx.organizationMember.delete({
      where: {
        organizationId_userId: { organizationId, userId },
      },
    });

    const org = await tx.organization.findUnique({
      where: { id: organizationId },
      select: ORGANIZATION_SELECT,
    });

    if (!org) {
      throw new Error(`Organization ${organizationId} not found`);
    }

    return org;
  }

  async delete(id: string, tx?: PrismaTxClient): Promise<OrganizationRecord> {
    return this.getClient(tx).organization.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
      select: ORGANIZATION_SELECT,
    });
  }
}
