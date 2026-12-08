import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { PermissionQueryDto } from './dto/permission-query.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';

const PERMISSION_SELECT = {
  id: true,
  name: true,
  resource: true,
  action: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PermissionSelect;

export type PermissionRecord = Prisma.PermissionGetPayload<{ select: typeof PERMISSION_SELECT }>;

const ALLOWED_SORT_FIELDS = ['name', 'resource', 'action', 'createdAt'] as const;

@Injectable()
export class PermissionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(dto: CreatePermissionDto, tx?: PrismaTxClient): Promise<PermissionRecord> {
    return this.getClient(tx).permission.create({
      data: {
        name: dto.name,
        resource: dto.resource,
        action: dto.action,
        description: dto.description,
      },
      select: PERMISSION_SELECT,
    });
  }

  async findMany(query: PermissionQueryDto): Promise<{ items: PermissionRecord[]; total: number }> {
    const where: Prisma.PermissionWhereInput = {
      ...(query.resource ? { resource: query.resource } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { resource: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.permission.findMany({
        where,
        select: PERMISSION_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.permission.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string): Promise<PermissionRecord | null> {
    return this.prisma.permission.findUnique({
      where: { id },
      select: PERMISSION_SELECT,
    });
  }

  async findByIds(ids: string[], tx?: PrismaTxClient): Promise<PermissionRecord[]> {
    return this.getClient(tx).permission.findMany({
      where: { id: { in: ids } },
      select: PERMISSION_SELECT,
    });
  }

  async existsByNameOrResourceAction(
    name: string,
    resource: string,
    action: string,
    excludeId?: string,
  ): Promise<boolean> {
    const count = await this.prisma.permission.count({
      where: {
        AND: [
          ...(excludeId ? [{ id: { not: excludeId } }] : []),
          {
            OR: [{ name }, { resource, action }],
          },
        ],
      },
    });
    return count > 0;
  }

  async update(
    id: string,
    dto: UpdatePermissionDto,
    tx?: PrismaTxClient,
  ): Promise<PermissionRecord> {
    return this.getClient(tx).permission.update({
      where: { id },
      data: dto,
      select: PERMISSION_SELECT,
    });
  }

  async delete(id: string, tx?: PrismaTxClient): Promise<PermissionRecord> {
    return this.getClient(tx).permission.delete({
      where: { id },
      select: PERMISSION_SELECT,
    });
  }
}
