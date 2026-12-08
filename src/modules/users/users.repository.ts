import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';

export const USER_PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: {
      phone: true,
      timezone: true,
      bio: true,
      avatarUrl: true,
    },
  },
  userRoles: {
    select: {
      role: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type UserPublicRecord = Prisma.UserGetPayload<{ select: typeof USER_PUBLIC_SELECT }>;

export interface CreateUserPersistenceInput {
  name: string;
  email: string;
  passwordHash: string;
  roleIds: string[];
  assignedBy?: string;
  phone?: string;
  timezone?: string;
  bio?: string;
}

const ALLOWED_SORT_FIELDS = ['name', 'email', 'createdAt', 'updatedAt'] as const;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(input: CreateUserPersistenceInput, tx?: PrismaTxClient): Promise<UserPublicRecord> {
    const client = this.getClient(tx);
    return client.user.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        profile: {
          create: {
            phone: input.phone,
            timezone: input.timezone,
            bio: input.bio,
          },
        },
        userRoles: {
          createMany: {
            data: input.roleIds.map((roleId) => ({
              roleId,
              assignedBy: input.assignedBy,
            })),
          },
        },
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async findMany(query: UserQueryDto): Promise<{ items: UserPublicRecord[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.role
        ? {
            userRoles: {
              some: {
                role: { name: query.role },
              },
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string, tx?: PrismaTxClient): Promise<UserPublicRecord | null> {
    return this.getClient(tx).user.findFirst({
      where: { id, deletedAt: null },
      select: USER_PUBLIC_SELECT,
    });
  }

  async existsByEmail(email: string, excludeId?: string): Promise<boolean> {
    const count = await this.prisma.user.count({
      where: {
        email: email.toLowerCase(),
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return count > 0;
  }

  async update(id: string, dto: UpdateUserDto, tx?: PrismaTxClient): Promise<UserPublicRecord> {
    const client = this.getClient(tx);
    const hasProfileUpdates =
      dto.phone !== undefined ||
      dto.timezone !== undefined ||
      dto.bio !== undefined ||
      dto.avatarUrl !== undefined;

    return client.user.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(hasProfileUpdates
          ? {
              profile: {
                upsert: {
                  create: {
                    phone: dto.phone,
                    timezone: dto.timezone,
                    bio: dto.bio,
                    avatarUrl: dto.avatarUrl,
                  },
                  update: {
                    ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
                    ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
                    ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
                    ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
                  },
                },
              },
            }
          : {}),
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async updateStatus(
    id: string,
    isActive: boolean,
    tx?: PrismaTxClient,
  ): Promise<UserPublicRecord> {
    return this.getClient(tx).user.update({
      where: { id },
      data: { isActive },
      select: USER_PUBLIC_SELECT,
    });
  }

  async assignRoles(
    userId: string,
    roleIds: string[],
    assignedBy: string,
    tx: PrismaTxClient,
  ): Promise<UserPublicRecord> {
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({
      data: roleIds.map((roleId) => ({
        userId,
        roleId,
        assignedBy,
      })),
    });

    const updated = await tx.user.findUnique({
      where: { id: userId },
      select: USER_PUBLIC_SELECT,
    });

    if (!updated) {
      throw new Error(`User ${userId} not found after role assignment`);
    }

    return updated;
  }

  async delete(id: string, tx?: PrismaTxClient): Promise<UserPublicRecord> {
    return this.getClient(tx).user.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async revokeAllRefreshTokens(userId: string, tx: PrismaTxClient): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
