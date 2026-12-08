import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { TokenType } from '@prisma/client';
import { hashPassword, hashToken } from '../../../common/utils/hash.util';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { AuthDispatcherService } from '../auth-dispatcher.service';
import { AuthRepository, AuthUserRecord } from '../auth.repository';
import { AuthService } from '../auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let authRepository: jest.Mocked<AuthRepository>;
  let jwtService: jest.Mocked<JwtService>;
  let authDispatcher: jest.Mocked<AuthDispatcherService>;
  let auditLogsService: jest.Mocked<AuditLogsService>;

  const mockTx = {} as never;

  const createMockUser = (overrides: Partial<AuthUserRecord> = {}): AuthUserRecord => ({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Alice',
    email: 'alice@enterprise.local',
    passwordHash: 'hashed-password',
    isActive: true,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastLoginAt: null,
    deletedAt: null,
    userRoles: [
      {
        role: {
          id: 'role-user-id',
          name: 'USER',
          rolePermissions: [
            { permission: { name: 'organizations.read' } },
            { permission: { name: 'files.read' } },
          ],
        },
      },
    ],
    ...overrides,
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: AuthRepository,
          useValue: {
            existsByEmail: jest.fn(),
            findRoleByName: jest.fn(),
            createUserWithRole: jest.fn(),
            createAuthToken: jest.fn(),
            createRefreshToken: jest.fn(),
            findUserByEmail: jest.fn(),
            findUserById: jest.fn(),
            recordFailedLoginAttempt: jest.fn(),
            resetLoginAttemptsAndTouchLastLogin: jest.fn(),
            findRefreshTokenByHash: jest.fn(),
            markRefreshTokenRotated: jest.fn(),
            revokeRefreshTokenById: jest.fn(),
            revokeRefreshTokenFamily: jest.fn(),
            revokeAllUserRefreshTokens: jest.fn(),
            listActiveSessions: jest.fn(),
            findSessionByIdForUser: jest.fn(),
            invalidateUnusedAuthTokens: jest.fn(),
            findAuthTokenByHash: jest.fn(),
            markAuthTokenUsed: jest.fn(),
            markEmailVerified: jest.fn(),
            updatePasswordHash: jest.fn(),
          },
        },
        {
          provide: AuthDispatcherService,
          useValue: {
            sendEmailVerification: jest.fn().mockResolvedValue(undefined),
            sendPasswordReset: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue({
              jwtAccessSecret: 'test-access-secret-key-at-least-32-chars',
              jwtAccessExpiresIn: '15m',
              jwtRefreshSecret: 'test-refresh-secret-key-at-least-32-chars',
              jwtRefreshExpiresIn: '7d',
              maxLoginAttempts: 3,
              lockoutMinutes: 15,
              emailVerificationMinutes: 1440,
              passwordResetMinutes: 30,
            }),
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
          useValue: {
            record: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    authRepository = module.get(AuthRepository);
    jwtService = module.get(JwtService);
    authDispatcher = module.get(AuthDispatcherService);
    auditLogsService = module.get(AuditLogsService);
  });

  describe('register', () => {
    it('registers a user, assigns USER role, queues verification, and returns tokens', async () => {
      const user = createMockUser();
      authRepository.existsByEmail.mockResolvedValue(false);
      authRepository.findRoleByName.mockResolvedValue({ id: 'role-user-id', name: 'USER' });
      authRepository.createUserWithRole.mockResolvedValue(user);

      const result = await service.register(
        { name: 'Alice', email: 'alice@enterprise.local', password: 'StrongPassword@123' },
        { ipAddress: '127.0.0.1' },
      );

      expect(result.user.email).toBe('alice@enterprise.local');
      expect(result.user.roles).toEqual(['USER']);
      expect(result.tokens.accessToken).toBe('signed-jwt-token');
      expect(authDispatcher.sendEmailVerification).toHaveBeenCalledTimes(1);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'auth.register', actorId: user.id }),
      );
    });

    it('throws ConflictException when email already exists', async () => {
      authRepository.existsByEmail.mockResolvedValue(true);

      await expect(
        service.register(
          { name: 'Alice', email: 'alice@enterprise.local', password: 'StrongPassword@123' },
          {},
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('validateUserCredentials', () => {
    it('validates correct credentials', async () => {
      const passwordHash = await hashPassword('CorrectPass@123');
      const user = createMockUser({ passwordHash });
      authRepository.findUserByEmail.mockResolvedValue(user);

      const validated = await service.validateUserCredentials(user.email, 'CorrectPass@123');
      expect(validated.id).toBe(user.id);
    });

    it('increments failed attempts and locks account at threshold', async () => {
      const passwordHash = await hashPassword('CorrectPass@123');
      const user = createMockUser({ passwordHash, failedLoginAttempts: 2 });
      authRepository.findUserByEmail.mockResolvedValue(user);

      await expect(service.validateUserCredentials(user.email, 'WrongPass@123')).rejects.toThrow(
        UnauthorizedException,
      );

      expect(authRepository.recordFailedLoginAttempt).toHaveBeenCalledWith(
        user.id,
        3,
        expect.any(Date),
      );
    });

    it('throws ForbiddenException when account is locked', async () => {
      const user = createMockUser({ lockedUntil: new Date(Date.now() + 60_000) });
      authRepository.findUserByEmail.mockResolvedValue(user);

      await expect(service.validateUserCredentials(user.email, 'CorrectPass@123')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('refreshTokens', () => {
    it('rotates a valid refresh token atomically', async () => {
      const user = createMockUser();
      const rawToken = 'valid-refresh-token';
      jwtService.verifyAsync.mockResolvedValue({
        sub: user.id,
        email: user.email,
        type: 'refresh',
        familyId: 'family-1',
      });
      authRepository.findRefreshTokenByHash.mockResolvedValue({
        id: 'token-1',
        userId: user.id,
        tokenHash: hashToken(rawToken),
        familyId: 'family-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        replacedByTokenId: null,
        ipAddress: null,
        userAgent: null,
        createdAt: new Date(),
      });
      authRepository.findUserById.mockResolvedValue(user);

      const response = await service.refreshTokens(rawToken, {});

      expect(authRepository.markRefreshTokenRotated).toHaveBeenCalledWith(
        'token-1',
        expect.any(String),
        mockTx,
      );
      expect(authRepository.createRefreshToken).toHaveBeenCalled();
      expect(response.tokens.refreshToken).toBe('signed-jwt-token');
    });

    it('revokes entire token family when refresh token reuse is detected', async () => {
      const user = createMockUser();
      const rawToken = 'reused-refresh-token';
      jwtService.verifyAsync.mockResolvedValue({
        sub: user.id,
        email: user.email,
        type: 'refresh',
        familyId: 'family-compromised',
      });
      authRepository.findRefreshTokenByHash.mockResolvedValue({
        id: 'token-1',
        userId: user.id,
        tokenHash: hashToken(rawToken),
        familyId: 'family-compromised',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        replacedByTokenId: 'token-2',
        ipAddress: null,
        userAgent: null,
        createdAt: new Date(),
      });

      await expect(service.refreshTokens(rawToken, {})).rejects.toThrow(UnauthorizedException);
      expect(authRepository.revokeRefreshTokenFamily).toHaveBeenCalledWith(
        'family-compromised',
        mockTx,
      );
    });
  });

  describe('resetPassword & verifyEmail', () => {
    it('resets password, marks token used, and revokes all refresh tokens', async () => {
      authRepository.findAuthTokenByHash.mockResolvedValue({
        id: 'auth-token-1',
        userId: 'user-1',
        type: TokenType.PASSWORD_RESET,
        tokenHash: hashToken('reset-token'),
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
        createdAt: new Date(),
      });

      const result = await service.resetPassword(
        { token: 'reset-token', newPassword: 'NewStrongPass@123' },
        {},
      );

      expect(result).toEqual({ reset: true });
      expect(authRepository.updatePasswordHash).toHaveBeenCalled();
      expect(authRepository.markAuthTokenUsed).toHaveBeenCalledWith('auth-token-1', mockTx);
      expect(authRepository.revokeAllUserRefreshTokens).toHaveBeenCalledWith('user-1', mockTx);
    });

    it('rejects expired email verification token', async () => {
      authRepository.findAuthTokenByHash.mockResolvedValue({
        id: 'auth-token-2',
        userId: 'user-1',
        type: TokenType.EMAIL_VERIFICATION,
        tokenHash: hashToken('expired-token'),
        expiresAt: new Date(Date.now() - 1000),
        usedAt: null,
        createdAt: new Date(),
      });

      await expect(service.verifyEmail('expired-token', {})).rejects.toThrow(BadRequestException);
    });
  });
});
