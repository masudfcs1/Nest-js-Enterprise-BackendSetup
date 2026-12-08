import { Injectable } from '@nestjs/common';
import { Prisma, TokenType } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';

const AUTH_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  passwordHash: true,
  isActive: true,
  emailVerifiedAt: true,
  failedLoginAttempts: true,
  lockedUntil: true,
  lastLoginAt: true,
  deletedAt: true,
  userRoles: {
    select: {
      role: {
        select: {
          id: true,
          name: true,
          rolePermissions: {
            select: {
              permission: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type AuthUserRecord = Prisma.UserGetPayload<{ select: typeof AUTH_USER_SELECT }>;

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export interface AuthTokenRecord {
  id: string;
  userId: string;
  type: TokenType;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async findUserByEmail(email: string, tx?: PrismaTxClient): Promise<AuthUserRecord | null> {
    return this.getClient(tx).user.findFirst({
      where: { email: email.toLowerCase(), deletedAt: null },
      select: AUTH_USER_SELECT,
    });
  }

  async findUserById(id: string, tx?: PrismaTxClient): Promise<AuthUserRecord | null> {
    return this.getClient(tx).user.findFirst({
      where: { id, deletedAt: null },
      select: AUTH_USER_SELECT,
    });
  }

  async existsByEmail(email: string): Promise<boolean> {
    const count = await this.prisma.user.count({
      where: { email: email.toLowerCase() },
    });
    return count > 0;
  }

  async findRoleByName(
    name: string,
    tx?: PrismaTxClient,
  ): Promise<{ id: string; name: string } | null> {
    return this.getClient(tx).role.findUnique({
      where: { name },
      select: { id: true, name: true },
    });
  }

  async createUserWithRole(
    input: {
      name: string;
      email: string;
      passwordHash: string;
      roleId: string;
    },
    tx: PrismaTxClient,
  ): Promise<AuthUserRecord> {
    return tx.user.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        profile: { create: {} },
        userRoles: {
          create: {
            roleId: input.roleId,
          },
        },
      },
      select: AUTH_USER_SELECT,
    });
  }

  async recordFailedLoginAttempt(
    userId: string,
    failedLoginAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts, lockedUntil },
    });
  }

  async resetLoginAttemptsAndTouchLastLogin(userId: string, tx?: PrismaTxClient): Promise<void> {
    await this.getClient(tx).user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });
  }

  async createRefreshToken(
    input: {
      id?: string;
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
      ipAddress?: string;
      userAgent?: string;
    },
    tx?: PrismaTxClient,
  ): Promise<RefreshTokenRecord> {
    return this.getClient(tx).refreshToken.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        userId: input.userId,
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        expiresAt: input.expiresAt,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  async findRefreshTokenByHash(
    tokenHash: string,
    tx?: PrismaTxClient,
  ): Promise<RefreshTokenRecord | null> {
    return this.getClient(tx).refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  async markRefreshTokenRotated(
    tokenId: string,
    replacedByTokenId: string,
    tx: PrismaTxClient,
  ): Promise<void> {
    await tx.refreshToken.update({
      where: { id: tokenId },
      data: {
        revokedAt: new Date(),
        replacedByTokenId,
      },
    });
  }

  async revokeRefreshTokenById(tokenId: string, tx?: PrismaTxClient): Promise<void> {
    await this.getClient(tx).refreshToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
  }

  async revokeRefreshTokenFamily(familyId: string, tx?: PrismaTxClient): Promise<void> {
    await this.getClient(tx).refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserRefreshTokens(userId: string, tx?: PrismaTxClient): Promise<void> {
    await this.getClient(tx).refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async listActiveSessions(userId: string): Promise<RefreshTokenRecord[]> {
    return this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findSessionByIdForUser(id: string, userId: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findFirst({
      where: { id, userId },
    });
  }

  async invalidateUnusedAuthTokens(
    userId: string,
    type: TokenType,
    tx: PrismaTxClient,
  ): Promise<void> {
    await tx.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });
  }

  async createAuthToken(
    input: {
      userId: string;
      type: TokenType;
      tokenHash: string;
      expiresAt: Date;
    },
    tx: PrismaTxClient,
  ): Promise<AuthTokenRecord> {
    return tx.authToken.create({
      data: input,
    });
  }

  async findAuthTokenByHash(
    tokenHash: string,
    type: TokenType,
    tx?: PrismaTxClient,
  ): Promise<AuthTokenRecord | null> {
    return this.getClient(tx).authToken.findFirst({
      where: {
        tokenHash,
        type,
      },
    });
  }

  async markAuthTokenUsed(id: string, tx: PrismaTxClient): Promise<void> {
    await tx.authToken.update({
      where: { id },
      data: { usedAt: new Date() },
    });
  }

  async markEmailVerified(userId: string, tx: PrismaTxClient): Promise<void> {
    await tx.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    tx: PrismaTxClient,
  ): Promise<void> {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }
}
