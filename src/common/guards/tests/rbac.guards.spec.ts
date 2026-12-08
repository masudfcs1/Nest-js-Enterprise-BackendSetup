import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionName } from '../../enums/permission.enum';
import { RoleName } from '../../enums/role.enum';
import { PermissionsGuard } from '../permissions.guard';
import { RolesGuard } from '../roles.guard';

function createMockContext(user?: {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
}): ExecutionContext {
  return {
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RBAC Guards', () => {
  describe('RolesGuard', () => {
    it('allows access when user has one of required roles', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([RoleName.ADMIN]),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      const ctx = createMockContext({
        id: '1',
        email: 'a@b.com',
        name: 'A',
        roles: [RoleName.ADMIN],
        permissions: [],
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('throws ForbiddenException when user lacks required role', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([RoleName.ADMIN]),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      const ctx = createMockContext({
        id: '1',
        email: 'a@b.com',
        name: 'A',
        roles: [RoleName.USER],
        permissions: [],
      });

      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });

  describe('PermissionsGuard', () => {
    it('allows SUPER_ADMIN regardless of explicit permissions list', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([PermissionName.USERS_DELETE]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);

      const ctx = createMockContext({
        id: '1',
        email: 'root@b.com',
        name: 'Root',
        roles: [RoleName.SUPER_ADMIN],
        permissions: [],
      });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('rejects user missing required permissions', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([PermissionName.USERS_DELETE]),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);

      const ctx = createMockContext({
        id: '1',
        email: 'user@b.com',
        name: 'User',
        roles: [RoleName.USER],
        permissions: [PermissionName.USERS_READ],
      });

      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });
});
