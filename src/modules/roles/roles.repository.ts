import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { RoleQueryDto } from './dto/role-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

const ROLE_SELECT = {
  id: true,
  name: true,
  description: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
  rolePermissions: {
    select: {
      permission: {
        select: {
          id: true,
          name: true,
          resource: true,
          action: true,
          description: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  },
} satisfies Prisma.RoleSelect;

export type RoleRecord = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;

const ALLOWED_SORT_FIELDS = ['name', 'createdAt', 'updatedAt'] as const;

@Injectable()
export class RolesRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(
    data: { name: string; description?: string; permissionIds?: string[] },
    tx?: PrismaTxClient,
  ): Promise<RoleRecord> {
    const client = this.getClient(tx);
    return client.role.create({
      data: {
        name: data.name,
        description: data.description,
        ...(data.permissionIds && data.permissionIds.length > 0
          ? {
              rolePermissions: {
                createMany: {
                  data: data.permissionIds.map((permissionId) => ({ permissionId })),
                },
              },
            }
          : {}),
      },
      select: ROLE_SELECT,
    });
  }

  async findMany(query: RoleQueryDto): Promise<{ items: RoleRecord[]; total: number }> {
    const where: Prisma.RoleWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { description: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.role.findMany({
        where,
        select: ROLE_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.role.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string, tx?: PrismaTxClient): Promise<RoleRecord | null> {
    return this.getClient(tx).role.findUnique({
      where: { id },
      select: ROLE_SELECT,
    });
  }

  async findByName(name: string, tx?: PrismaTxClient): Promise<RoleRecord | null> {
    return this.getClient(tx).role.findUnique({
      where: { name },
      select: ROLE_SELECT,
    });
  }

  async findByIds(ids: string[], tx?: PrismaTxClient): Promise<RoleRecord[]> {
    return this.getClient(tx).role.findMany({
      where: { id: { in: ids } },
      select: ROLE_SELECT,
    });
  }

  async existsByName(name: string, excludeId?: string): Promise<boolean> {
    const count = await this.prisma.role.count({
      where: {
        name,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return count > 0;
  }

  async update(id: string, dto: UpdateRoleDto, tx?: PrismaTxClient): Promise<RoleRecord> {
    return this.getClient(tx).role.update({
      where: { id },
      data: dto,
      select: ROLE_SELECT,
    });
  }

  async replacePermissions(
    roleId: string,
    permissionIds: string[],
    tx: PrismaTxClient,
  ): Promise<RoleRecord> {
    await tx.rolePermission.deleteMany({ where: { roleId } });

    if (permissionIds.length > 0) {
      await tx.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
      });
    }

    const updated = await tx.role.findUnique({
      where: { id: roleId },
      select: ROLE_SELECT,
    });

    if (!updated) {
      throw new Error(`Role ${roleId} not found after permission update`);
    }

    return updated;
  }

  async delete(id: string, tx?: PrismaTxClient): Promise<RoleRecord> {
    return this.getClient(tx).role.delete({
      where: { id },
      select: ROLE_SELECT,
    });
  }
}
