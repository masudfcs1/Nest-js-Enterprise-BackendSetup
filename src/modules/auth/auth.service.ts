import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuditStatus, TokenType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { RoleName } from '../../common/enums/role.enum';
import {
  AuthenticatedUser,
  JwtPayload,
} from '../../common/interfaces/authenticated-user.interface';
import {
  addDurationToNow,
  addMinutesToNow,
  parseDurationToMs,
} from '../../common/utils/duration.util';
import {
  generateRandomToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../../common/utils/hash.util';
import { AuthConfig } from '../../config/auth.config';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthDispatcherService } from './auth-dispatcher.service';
import { AuthRepository, AuthUserRecord } from './auth.repository';
import { AuthResponseDto, AuthUserSummaryDto, SessionResponseDto } from './dto/auth-response.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto, ResetPasswordDto } from './dto/reset-password.dto';
import { RequestMetadata } from './interfaces/auth-context.interface';

@Injectable()
export class AuthService {
  private readonly authCfg: AuthConfig;

  constructor(
    private readonly authRepository: AuthRepository,
    private readonly authDispatcher: AuthDispatcherService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {
    const cfg = this.configService.get<AuthConfig>('auth');
    if (!cfg) {
      throw new Error('Auth configuration is missing');
    }
    this.authCfg = cfg;
  }

  async register(dto: RegisterDto, meta: RequestMetadata): Promise<AuthResponseDto> {
    const emailExists = await this.authRepository.existsByEmail(dto.email);
    if (emailExists) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await hashPassword(dto.password);
    const verificationPlainToken = generateRandomToken();
    const verificationTokenHash = hashToken(verificationPlainToken);
    const verificationExpiresAt = addMinutesToNow(this.authCfg.emailVerificationMinutes);

    const { user, familyId, refreshTokenId } = await this.prisma.runInTransaction(async (tx) => {
      const defaultRole = await this.authRepository.findRoleByName(RoleName.USER, tx);
      if (!defaultRole) {
        throw new BadRequestException('Default USER role is not seeded');
      }

      const createdUser = await this.authRepository.createUserWithRole(
        {
          name: dto.name,
          email: dto.email,
          passwordHash,
          roleId: defaultRole.id,
        },
        tx,
      );

      await this.authRepository.createAuthToken(
        {
          userId: createdUser.id,
          type: TokenType.EMAIL_VERIFICATION,
          tokenHash: verificationTokenHash,
          expiresAt: verificationExpiresAt,
        },
        tx,
      );

      const newFamilyId = randomUUID();
      const newTokenId = randomUUID();

      await this.auditLogsService.record({
        actorId: createdUser.id,
        action: 'auth.register',
        resource: 'auth',
        resourceId: createdUser.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });

      return { user: createdUser, familyId: newFamilyId, refreshTokenId: newTokenId };
    });

    await this.authDispatcher.sendEmailVerification({
      userId: user.id,
      email: user.email,
      name: user.name,
      token: verificationPlainToken,
      expiresAt: verificationExpiresAt,
    });

    const tokens = await this.issueAndStoreTokenPair(user, familyId, refreshTokenId, meta);
    return {
      user: this.toUserSummary(user),
      tokens,
    };
  }

  async validateUserCredentials(email: string, password: string): Promise<AuthUserRecord> {
    const user = await this.authRepository.findUserByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new ForbiddenException('Account has been deactivated');
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new ForbiddenException(
        'Account is temporarily locked due to multiple failed login attempts',
      );
    }

    const passwordMatches = await verifyPassword(user.passwordHash, password);
    if (!passwordMatches) {
      const attempts = user.failedLoginAttempts + 1;
      const shouldLock = attempts >= this.authCfg.maxLoginAttempts;
      const lockedUntil = shouldLock ? addMinutesToNow(this.authCfg.lockoutMinutes) : null;

      await this.authRepository.recordFailedLoginAttempt(user.id, attempts, lockedUntil);
      await this.auditLogsService.record({
        actorId: user.id,
        action: shouldLock ? 'auth.account_locked' : 'auth.login_failed',
        resource: 'auth',
        resourceId: user.id,
        status: AuditStatus.FAILURE,
        metadata: { attempts },
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    return user;
  }

  async login(user: AuthUserRecord, meta: RequestMetadata): Promise<AuthResponseDto> {
    const familyId = randomUUID();
    const refreshTokenId = randomUUID();
    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.signRefreshToken(user, familyId, refreshTokenId);
    const refreshExpiresAt = addDurationToNow(this.authCfg.jwtRefreshExpiresIn);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.resetLoginAttemptsAndTouchLastLogin(user.id, tx);
      await this.authRepository.createRefreshToken(
        {
          id: refreshTokenId,
          userId: user.id,
          tokenHash: hashToken(refreshToken),
          familyId,
          expiresAt: refreshExpiresAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      await this.auditLogsService.record({
        actorId: user.id,
        action: 'auth.login',
        resource: 'auth',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return {
      user: this.toUserSummary(user),
      tokens: {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: this.authCfg.jwtAccessExpiresIn,
      },
    };
  }

  async refreshTokens(rawRefreshToken: string, meta: RequestMetadata): Promise<AuthResponseDto> {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(rawRefreshToken, {
        secret: this.authCfg.jwtRefreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.familyId) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const storedToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

    if (!storedToken) {
      throw new UnauthorizedException('Refresh token is not recognized');
    }

    if (storedToken.revokedAt || storedToken.replacedByTokenId) {
      await this.prisma.runInTransaction(async (tx) => {
        await this.authRepository.revokeRefreshTokenFamily(storedToken.familyId, tx);
        await this.auditLogsService.record({
          actorId: storedToken.userId,
          action: 'auth.refresh_token_reuse_detected',
          resource: 'auth',
          resourceId: storedToken.familyId,
          status: AuditStatus.FAILURE,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          correlationId: meta.correlationId,
          tx,
        });
      });
      throw new UnauthorizedException('Refresh token reuse detected; session family revoked');
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.authRepository.findUserById(storedToken.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }

    const newRefreshTokenId = randomUUID();
    const newAccessToken = await this.signAccessToken(user);
    const newRefreshToken = await this.signRefreshToken(
      user,
      storedToken.familyId,
      newRefreshTokenId,
    );
    const newExpiresAt = addDurationToNow(this.authCfg.jwtRefreshExpiresIn);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.markRefreshTokenRotated(storedToken.id, newRefreshTokenId, tx);
      await this.authRepository.createRefreshToken(
        {
          id: newRefreshTokenId,
          userId: user.id,
          tokenHash: hashToken(newRefreshToken),
          familyId: storedToken.familyId,
          expiresAt: newExpiresAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
      await this.auditLogsService.record({
        actorId: user.id,
        action: 'auth.token_refresh',
        resource: 'auth',
        resourceId: newRefreshTokenId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return {
      user: this.toUserSummary(user),
      tokens: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        tokenType: 'Bearer',
        expiresIn: this.authCfg.jwtAccessExpiresIn,
      },
    };
  }

  async logout(
    userId: string,
    rawRefreshToken: string,
    meta: RequestMetadata,
  ): Promise<{ loggedOut: true }> {
    const tokenHash = hashToken(rawRefreshToken);
    const storedToken = await this.authRepository.findRefreshTokenByHash(tokenHash);

    if (storedToken && storedToken.userId === userId && !storedToken.revokedAt) {
      await this.prisma.runInTransaction(async (tx) => {
        await this.authRepository.revokeRefreshTokenById(storedToken.id, tx);
        await this.auditLogsService.record({
          actorId: userId,
          action: 'auth.logout',
          resource: 'auth',
          resourceId: storedToken.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          correlationId: meta.correlationId,
          tx,
        });
      });
    }

    return { loggedOut: true };
  }

  async logoutAll(userId: string, meta: RequestMetadata): Promise<{ loggedOutAll: true }> {
    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.revokeAllUserRefreshTokens(userId, tx);
      await this.auditLogsService.record({
        actorId: userId,
        action: 'auth.logout_all',
        resource: 'auth',
        resourceId: userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return { loggedOutAll: true };
  }

  async getActiveSessions(userId: string): Promise<SessionResponseDto[]> {
    const sessions = await this.authRepository.listActiveSessions(userId);
    return sessions.map((session) => ({
      id: session.id,
      familyId: session.familyId,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    }));
  }

  async revokeSession(
    userId: string,
    sessionId: string,
    meta: RequestMetadata,
  ): Promise<{ revoked: true }> {
    const session = await this.authRepository.findSessionByIdForUser(sessionId, userId);
    if (!session) {
      throw new NotFoundException('Session not found');
    }

    if (!session.revokedAt) {
      await this.prisma.runInTransaction(async (tx) => {
        await this.authRepository.revokeRefreshTokenById(session.id, tx);
        await this.auditLogsService.record({
          actorId: userId,
          action: 'auth.session_revoked',
          resource: 'auth',
          resourceId: session.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          correlationId: meta.correlationId,
          tx,
        });
      });
    }

    return { revoked: true };
  }

  async forgotPassword(email: string, meta: RequestMetadata): Promise<{ accepted: true }> {
    const user = await this.authRepository.findUserByEmail(email);
    if (!user || !user.isActive) {
      return { accepted: true };
    }

    const plainToken = generateRandomToken();
    const tokenHash = hashToken(plainToken);
    const expiresAt = addMinutesToNow(this.authCfg.passwordResetMinutes);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.invalidateUnusedAuthTokens(user.id, TokenType.PASSWORD_RESET, tx);
      await this.authRepository.createAuthToken(
        {
          userId: user.id,
          type: TokenType.PASSWORD_RESET,
          tokenHash,
          expiresAt,
        },
        tx,
      );
      await this.auditLogsService.record({
        actorId: user.id,
        action: 'auth.forgot_password',
        resource: 'auth',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    await this.authDispatcher.sendPasswordReset({
      userId: user.id,
      email: user.email,
      name: user.name,
      token: plainToken,
      expiresAt,
    });

    return { accepted: true };
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMetadata): Promise<{ reset: true }> {
    const tokenHash = hashToken(dto.token);
    const authToken = await this.authRepository.findAuthTokenByHash(
      tokenHash,
      TokenType.PASSWORD_RESET,
    );

    if (!authToken || authToken.usedAt || authToken.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const newPasswordHash = await hashPassword(dto.newPassword);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.updatePasswordHash(authToken.userId, newPasswordHash, tx);
      await this.authRepository.markAuthTokenUsed(authToken.id, tx);
      await this.authRepository.revokeAllUserRefreshTokens(authToken.userId, tx);
      await this.auditLogsService.record({
        actorId: authToken.userId,
        action: 'auth.reset_password',
        resource: 'auth',
        resourceId: authToken.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return { reset: true };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    meta: RequestMetadata,
  ): Promise<{ changed: true }> {
    const user = await this.authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const matches = await verifyPassword(user.passwordHash, dto.currentPassword);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    const newPasswordHash = await hashPassword(dto.newPassword);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.updatePasswordHash(user.id, newPasswordHash, tx);
      await this.authRepository.revokeAllUserRefreshTokens(user.id, tx);
      await this.auditLogsService.record({
        actorId: user.id,
        action: 'auth.change_password',
        resource: 'auth',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return { changed: true };
  }

  async verifyEmail(rawToken: string, meta: RequestMetadata): Promise<{ verified: true }> {
    const tokenHash = hashToken(rawToken);
    const authToken = await this.authRepository.findAuthTokenByHash(
      tokenHash,
      TokenType.EMAIL_VERIFICATION,
    );

    if (!authToken || authToken.usedAt || authToken.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.markEmailVerified(authToken.userId, tx);
      await this.authRepository.markAuthTokenUsed(authToken.id, tx);
      await this.auditLogsService.record({
        actorId: authToken.userId,
        action: 'auth.verify_email',
        resource: 'auth',
        resourceId: authToken.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    return { verified: true };
  }

  async resendVerificationEmail(email: string, meta: RequestMetadata): Promise<{ sent: true }> {
    const user = await this.authRepository.findUserByEmail(email);
    if (!user || !user.isActive || user.emailVerifiedAt) {
      return { sent: true };
    }

    const plainToken = generateRandomToken();
    const tokenHash = hashToken(plainToken);
    const expiresAt = addMinutesToNow(this.authCfg.emailVerificationMinutes);

    await this.prisma.runInTransaction(async (tx) => {
      await this.authRepository.invalidateUnusedAuthTokens(
        user.id,
        TokenType.EMAIL_VERIFICATION,
        tx,
      );
      await this.authRepository.createAuthToken(
        {
          userId: user.id,
          type: TokenType.EMAIL_VERIFICATION,
          tokenHash,
          expiresAt,
        },
        tx,
      );
      await this.auditLogsService.record({
        actorId: user.id,
        action: 'auth.resend_verification',
        resource: 'auth',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        tx,
      });
    });

    await this.authDispatcher.sendEmailVerification({
      userId: user.id,
      email: user.email,
      name: user.name,
      token: plainToken,
      expiresAt,
    });

    return { sent: true };
  }

  async getCurrentProfile(currentUser: AuthenticatedUser): Promise<AuthUserSummaryDto> {
    const user = await this.authRepository.findUserById(currentUser.id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.toUserSummary(user);
  }

  private async issueAndStoreTokenPair(
    user: AuthUserRecord,
    familyId: string,
    refreshTokenId: string,
    meta: RequestMetadata,
    tx?: PrismaTxClient,
  ): Promise<{ accessToken: string; refreshToken: string; tokenType: string; expiresIn: string }> {
    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.signRefreshToken(user, familyId, refreshTokenId);
    const refreshExpiresAt = addDurationToNow(this.authCfg.jwtRefreshExpiresIn);

    await this.authRepository.createRefreshToken(
      {
        id: refreshTokenId,
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt: refreshExpiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.authCfg.jwtAccessExpiresIn,
    };
  }

  private async signAccessToken(user: AuthUserRecord): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      type: 'access',
      jti: randomUUID(),
    };

    const expiresInSeconds = Math.floor(parseDurationToMs(this.authCfg.jwtAccessExpiresIn) / 1000);
    return this.jwtService.signAsync(payload, {
      secret: this.authCfg.jwtAccessSecret,
      expiresIn: expiresInSeconds,
    });
  }

  private async signRefreshToken(
    user: AuthUserRecord,
    familyId: string,
    tokenId: string,
  ): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      type: 'refresh',
      familyId,
      jti: tokenId,
    };

    const expiresInSeconds = Math.floor(parseDurationToMs(this.authCfg.jwtRefreshExpiresIn) / 1000);
    return this.jwtService.signAsync(payload, {
      secret: this.authCfg.jwtRefreshSecret,
      expiresIn: expiresInSeconds,
    });
  }

  private toUserSummary(user: AuthUserRecord): AuthUserSummaryDto {
    const roles = user.userRoles.map((ur) => ur.role.name);
    const permissionSet = new Set<string>();
    for (const userRole of user.userRoles) {
      for (const rolePerm of userRole.role.rolePermissions) {
        permissionSet.add(rolePerm.permission.name);
      }
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roles,
      permissions: Array.from(permissionSet),
      emailVerifiedAt: user.emailVerifiedAt,
    };
  }
}
