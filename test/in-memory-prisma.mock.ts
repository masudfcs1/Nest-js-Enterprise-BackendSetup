import { AuditStatus, OrganizationMemberRole, TokenType } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as argon2 from 'argon2';

interface InMemoryRole {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryPermission {
  id: string;
  name: string;
  resource: string;
  action: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  isActive: boolean;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

interface InMemoryProfile {
  id: string;
  userId: string;
  phone: string | null;
  timezone: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryUserRole {
  id: string;
  userId: string;
  roleId: string;
  assignedBy: string | null;
  assignedAt: Date;
}

interface InMemoryRolePermission {
  id: string;
  roleId: string;
  permissionId: string;
  assignedAt: Date;
}

interface InMemoryRefreshToken {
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

interface InMemoryAuthToken {
  id: string;
  userId: string;
  type: TokenType;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface InMemoryOrganization {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

interface InMemoryOrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  joinedAt: Date;
}

interface InMemoryAuditLog {
  id: string;
  actorId: string | null;
  organizationId: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  status: AuditStatus;
  ipAddress: string | null;
  userAgent: string | null;
  correlationId: string | null;
  metadata: unknown;
  createdAt: Date;
}

interface InMemoryNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  readAt: Date | null;
  metadata: unknown;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryFileRecord {
  id: string;
  uploadedById: string;
  organizationId: string | null;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export class InMemoryPrismaService {
  roles: InMemoryRole[] = [];
  permissions: InMemoryPermission[] = [];
  rolePermissions: InMemoryRolePermission[] = [];
  users: InMemoryUser[] = [];
  profiles: InMemoryProfile[] = [];
  userRoles: InMemoryUserRole[] = [];
  refreshTokens: InMemoryRefreshToken[] = [];
  authTokens: InMemoryAuthToken[] = [];
  organizations: InMemoryOrganization[] = [];
  organizationMembers: InMemoryOrganizationMember[] = [];
  notifications: InMemoryNotification[] = [];
  fileRecords: InMemoryFileRecord[] = [];
  auditLogs: InMemoryAuditLog[] = [];

  async seedDefaults(): Promise<{ adminId: string; adminEmail: string; adminPassword: string }> {
    const now = new Date();
    const permNames = [
      'users.create',
      'users.read',
      'users.update',
      'users.delete',
      'roles.manage',
      'permissions.manage',
      'organizations.create',
      'organizations.read',
      'organizations.update',
      'organizations.delete',
      'notifications.read',
      'notifications.manage',
      'files.upload',
      'files.read',
      'files.delete',
      'audit-logs.read',
    ];

    for (const name of permNames) {
      const [resource, action] = name.split('.');
      this.permissions.push({
        id: randomUUID(),
        name,
        resource,
        action,
        description: name,
        createdAt: now,
        updatedAt: now,
      });
    }

    const userRole: InMemoryRole = {
      id: randomUUID(),
      name: 'USER',
      description: 'Standard user',
      isSystem: true,
      createdAt: now,
      updatedAt: now,
    };
    const superAdminRole: InMemoryRole = {
      id: randomUUID(),
      name: 'SUPER_ADMIN',
      description: 'Super admin',
      isSystem: true,
      createdAt: now,
      updatedAt: now,
    };
    this.roles.push(userRole, superAdminRole);

    for (const perm of this.permissions) {
      this.rolePermissions.push({
        id: randomUUID(),
        roleId: superAdminRole.id,
        permissionId: perm.id,
        assignedAt: now,
      });
      if (
        ['organizations.create', 'organizations.read', 'notifications.read'].includes(perm.name)
      ) {
        this.rolePermissions.push({
          id: randomUUID(),
          roleId: userRole.id,
          permissionId: perm.id,
          assignedAt: now,
        });
      }
    }

    const adminEmail = 'admin@enterprise.local';
    const adminPassword = 'Admin@123456!';
    const adminId = randomUUID();
    this.users.push({
      id: adminId,
      name: 'Super Admin',
      email: adminEmail,
      passwordHash: await argon2.hash(adminPassword, { type: argon2.argon2id }),
      isActive: true,
      emailVerifiedAt: now,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    this.profiles.push({
      id: randomUUID(),
      userId: adminId,
      phone: null,
      timezone: 'UTC',
      bio: null,
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
    });
    this.userRoles.push({
      id: randomUUID(),
      userId: adminId,
      roleId: superAdminRole.id,
      assignedBy: null,
      assignedAt: now,
    });

    return { adminId, adminEmail, adminPassword };
  }

  async $connect(): Promise<void> {
    return Promise.resolve();
  }

  async $disconnect(): Promise<void> {
    return Promise.resolve();
  }

  async $runCommandRaw(): Promise<never> {
    return Promise.reject(new Error('Use the mongodb provider'));
  }

  async $queryRawUnsafe(_query: string): Promise<unknown> {
    return Promise.resolve([{ '?column?': 1 }]);
  }

  async ping(): Promise<boolean> {
    return Promise.resolve(true);
  }

  async runInTransaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async $transaction<T>(input: ((tx: this) => Promise<T>) | Promise<unknown>[]): Promise<T> {
    if (typeof input === 'function') {
      return input(this);
    }
    return Promise.all(input) as unknown as T;
  }

  private hydrateUser(u: InMemoryUser): Record<string, unknown> {
    const profile = this.profiles.find((p) => p.userId === u.id) ?? null;
    const roles = this.userRoles
      .filter((ur) => ur.userId === u.id)
      .map((ur) => {
        const role = this.roles.find((r) => r.id === ur.roleId)!;
        const rps = this.rolePermissions
          .filter((rp) => rp.roleId === role.id)
          .map((rp) => ({
            permission: this.permissions.find((p) => p.id === rp.permissionId)!,
          }));
        return {
          role: {
            ...role,
            rolePermissions: rps,
          },
        };
      });

    return {
      ...u,
      profile,
      userRoles: roles,
    };
  }

  private hydrateOrg(org: InMemoryOrganization): Record<string, unknown> {
    const members = this.organizationMembers
      .filter((m) => m.organizationId === org.id)
      .map((m) => {
        const user = this.users.find((u) => u.id === m.userId)!;
        return {
          role: m.role,
          joinedAt: m.joinedAt,
          user: { id: user.id, name: user.name, email: user.email },
        };
      });
    return { ...org, members };
  }

  user = {
    findFirst: ({ where }: { where: Record<string, unknown> }): Promise<unknown> => {
      const found = this.users.find((u) => {
        if (where.deletedAt === null && u.deletedAt !== null) return false;
        if (typeof where.email === 'string' && u.email !== where.email) return false;
        if (typeof where.id === 'string' && u.id !== where.id) return false;
        return true;
      });
      return Promise.resolve(found ? this.hydrateUser(found) : null);
    },
    findUnique: ({ where }: { where: { id: string } }): Promise<unknown> => {
      const found = this.users.find((u) => u.id === where.id);
      return Promise.resolve(found ? this.hydrateUser(found) : null);
    },
    findMany: ({
      where,
      skip = 0,
      take = 10,
    }: {
      where?: { deletedAt?: null };
      skip?: number;
      take?: number;
    }): Promise<unknown[]> => {
      const filtered = this.users.filter((u) =>
        where?.deletedAt === null ? u.deletedAt === null : true,
      );
      return Promise.resolve(filtered.slice(skip, skip + take).map((u) => this.hydrateUser(u)));
    },
    count: ({ where }: { where?: Record<string, unknown> }): Promise<number> => {
      const filtered = this.users.filter((u) => {
        if (where?.deletedAt === null && u.deletedAt !== null) return false;
        if (typeof where?.email === 'string' && u.email !== where.email) return false;
        if (typeof where?.id === 'string' && u.id !== where.id) return false;
        return true;
      });
      return Promise.resolve(filtered.length);
    },
    create: ({
      data,
    }: {
      data: {
        name: string;
        email: string;
        passwordHash: string;
        profile?: { create?: Partial<InMemoryProfile> };
        userRoles?: {
          create?: { roleId: string };
          createMany?: { data: { roleId: string; assignedBy?: string }[] };
        };
      };
    }): Promise<unknown> => {
      const now = new Date();
      const user: InMemoryUser = {
        id: randomUUID(),
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        isActive: true,
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      this.users.push(user);

      this.profiles.push({
        id: randomUUID(),
        userId: user.id,
        phone: data.profile?.create?.phone ?? null,
        timezone: data.profile?.create?.timezone ?? null,
        bio: data.profile?.create?.bio ?? null,
        avatarUrl: null,
        createdAt: now,
        updatedAt: now,
      });

      if (data.userRoles?.create) {
        this.userRoles.push({
          id: randomUUID(),
          userId: user.id,
          roleId: data.userRoles.create.roleId,
          assignedBy: null,
          assignedAt: now,
        });
      }
      if (data.userRoles?.createMany?.data) {
        for (const item of data.userRoles.createMany.data) {
          this.userRoles.push({
            id: randomUUID(),
            userId: user.id,
            roleId: item.roleId,
            assignedBy: item.assignedBy ?? null,
            assignedAt: now,
          });
        }
      }

      return Promise.resolve(this.hydrateUser(user));
    },
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Record<string, unknown>;
    }): Promise<unknown> => {
      const user = this.users.find((u) => u.id === where.id)!;
      if (typeof data.name === 'string') user.name = data.name;
      if (typeof data.isActive === 'boolean') user.isActive = data.isActive;
      if (data.deletedAt instanceof Date) user.deletedAt = data.deletedAt;
      if (typeof data.failedLoginAttempts === 'number') {
        user.failedLoginAttempts = data.failedLoginAttempts;
      }
      if (data.lockedUntil !== undefined) {
        user.lockedUntil = data.lockedUntil as Date | null;
      }
      if (data.lastLoginAt instanceof Date) user.lastLoginAt = data.lastLoginAt;
      if (typeof data.passwordHash === 'string') user.passwordHash = data.passwordHash;
      if (data.emailVerifiedAt instanceof Date) user.emailVerifiedAt = data.emailVerifiedAt;
      user.updatedAt = new Date();
      return Promise.resolve(this.hydrateUser(user));
    },
  };

  role = {
    findUnique: ({ where }: { where: { id?: string; name?: string } }): Promise<unknown> => {
      const found = this.roles.find(
        (r) => (where.id && r.id === where.id) || (where.name && r.name === where.name),
      );
      return Promise.resolve(found ? { ...found, rolePermissions: [] } : null);
    },
    findMany: ({ where }: { where?: { id?: { in: string[] } } }): Promise<unknown[]> => {
      const ids = where?.id?.in;
      const list = ids ? this.roles.filter((r) => ids.includes(r.id)) : this.roles;
      return Promise.resolve(list.map((r) => ({ ...r, rolePermissions: [] })));
    },
  };

  refreshToken = {
    create: ({ data }: { data: Partial<InMemoryRefreshToken> }): Promise<InMemoryRefreshToken> => {
      const record: InMemoryRefreshToken = {
        id: data.id ?? randomUUID(),
        userId: data.userId!,
        tokenHash: data.tokenHash!,
        familyId: data.familyId!,
        expiresAt: data.expiresAt!,
        revokedAt: null,
        replacedByTokenId: null,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ?? null,
        createdAt: new Date(),
      };
      this.refreshTokens.push(record);
      return Promise.resolve(record);
    },
    findUnique: ({
      where,
    }: {
      where: { tokenHash: string };
    }): Promise<InMemoryRefreshToken | null> => {
      return Promise.resolve(
        this.refreshTokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      );
    },
    findMany: ({
      where,
    }: {
      where: { userId: string; revokedAt: null };
    }): Promise<InMemoryRefreshToken[]> => {
      return Promise.resolve(
        this.refreshTokens.filter((t) => t.userId === where.userId && t.revokedAt === null),
      );
    },
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<InMemoryRefreshToken>;
    }): Promise<InMemoryRefreshToken> => {
      const token = this.refreshTokens.find((t) => t.id === where.id)!;
      Object.assign(token, data);
      return Promise.resolve(token);
    },
    updateMany: ({
      where,
      data,
    }: {
      where: { userId?: string; familyId?: string; revokedAt?: null };
      data: Partial<InMemoryRefreshToken>;
    }): Promise<{ count: number }> => {
      let count = 0;
      for (const token of this.refreshTokens) {
        if (where.userId && token.userId !== where.userId) continue;
        if (where.familyId && token.familyId !== where.familyId) continue;
        if (where.revokedAt === null && token.revokedAt !== null) continue;
        Object.assign(token, data);
        count++;
      }
      return Promise.resolve({ count });
    },
  };

  authToken = {
    create: ({ data }: { data: Partial<InMemoryAuthToken> }): Promise<InMemoryAuthToken> => {
      const record: InMemoryAuthToken = {
        id: randomUUID(),
        userId: data.userId!,
        type: data.type!,
        tokenHash: data.tokenHash!,
        expiresAt: data.expiresAt!,
        usedAt: null,
        createdAt: new Date(),
      };
      this.authTokens.push(record);
      return Promise.resolve(record);
    },
    updateMany: (): Promise<{ count: number }> => Promise.resolve({ count: 0 }),
  };

  organization = {
    create: ({
      data,
    }: {
      data: {
        name: string;
        slug: string;
        description?: string;
        ownerId: string;
        members: { create: { userId: string; role: OrganizationMemberRole } };
      };
    }): Promise<unknown> => {
      const now = new Date();
      const org: InMemoryOrganization = {
        id: randomUUID(),
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        ownerId: data.ownerId,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      this.organizations.push(org);
      this.organizationMembers.push({
        id: randomUUID(),
        organizationId: org.id,
        userId: data.members.create.userId,
        role: data.members.create.role,
        joinedAt: now,
      });
      return Promise.resolve(this.hydrateOrg(org));
    },
    findFirst: ({ where }: { where: { id: string } }): Promise<unknown> => {
      const found = this.organizations.find((o) => o.id === where.id && o.deletedAt === null);
      return Promise.resolve(found ? this.hydrateOrg(found) : null);
    },
    count: ({ where }: { where: { slug?: string } }): Promise<number> => {
      const count = this.organizations.filter((o) =>
        where.slug ? o.slug === where.slug : true,
      ).length;
      return Promise.resolve(count);
    },
  };

  permission = {
    create: ({
      data,
    }: {
      data: { name: string; resource: string; action: string; description?: string };
    }): Promise<InMemoryPermission> => {
      const now = new Date();
      const record: InMemoryPermission = {
        id: randomUUID(),
        name: data.name,
        resource: data.resource,
        action: data.action,
        description: data.description ?? null,
        createdAt: now,
        updatedAt: now,
      };
      this.permissions.push(record);
      return Promise.resolve(record);
    },
    findMany: ({
      skip = 0,
      take = 10,
    }: {
      skip?: number;
      take?: number;
    }): Promise<InMemoryPermission[]> => Promise.resolve(this.permissions.slice(skip, skip + take)),
    count: (): Promise<number> => Promise.resolve(this.permissions.length),
    findUnique: ({ where }: { where: { id: string } }): Promise<InMemoryPermission | null> =>
      Promise.resolve(this.permissions.find((p) => p.id === where.id) ?? null),
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<InMemoryPermission>;
    }): Promise<InMemoryPermission> => {
      const perm = this.permissions.find((p) => p.id === where.id)!;
      Object.assign(perm, data, { updatedAt: new Date() });
      return Promise.resolve(perm);
    },
    delete: ({ where }: { where: { id: string } }): Promise<InMemoryPermission> => {
      const idx = this.permissions.findIndex((p) => p.id === where.id);
      const [removed] = this.permissions.splice(idx, 1);
      return Promise.resolve(removed);
    },
  };

  notification = {
    create: ({
      data,
    }: {
      data: { userId: string; title: string; message: string; type: string; metadata?: unknown };
    }): Promise<InMemoryNotification> => {
      const now = new Date();
      const record: InMemoryNotification = {
        id: randomUUID(),
        userId: data.userId,
        title: data.title,
        message: data.message,
        type: data.type,
        isRead: false,
        readAt: null,
        metadata: data.metadata ?? null,
        createdAt: now,
        updatedAt: now,
      };
      this.notifications.push(record);
      return Promise.resolve(record);
    },
    findMany: ({
      where,
      skip = 0,
      take = 10,
    }: {
      where: { userId: string };
      skip?: number;
      take?: number;
    }): Promise<InMemoryNotification[]> =>
      Promise.resolve(
        this.notifications.filter((n) => n.userId === where.userId).slice(skip, skip + take),
      ),
    count: ({ where }: { where: { userId: string } }): Promise<number> =>
      Promise.resolve(this.notifications.filter((n) => n.userId === where.userId).length),
    findUnique: ({ where }: { where: { id: string } }): Promise<InMemoryNotification | null> =>
      Promise.resolve(this.notifications.find((n) => n.id === where.id) ?? null),
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<InMemoryNotification>;
    }): Promise<InMemoryNotification> => {
      const notif = this.notifications.find((n) => n.id === where.id)!;
      Object.assign(notif, data, { updatedAt: new Date() });
      return Promise.resolve(notif);
    },
    updateMany: ({
      where,
      data,
    }: {
      where: { userId: string; isRead: boolean };
      data: Partial<InMemoryNotification>;
    }): Promise<{ count: number }> => {
      let count = 0;
      for (const n of this.notifications) {
        if (n.userId === where.userId && n.isRead === where.isRead) {
          Object.assign(n, data, { updatedAt: new Date() });
          count++;
        }
      }
      return Promise.resolve({ count });
    },
    delete: ({ where }: { where: { id: string } }): Promise<InMemoryNotification> => {
      const idx = this.notifications.findIndex((n) => n.id === where.id);
      const [removed] = this.notifications.splice(idx, 1);
      return Promise.resolve(removed);
    },
  };

  fileRecord = {
    create: ({
      data,
    }: {
      data: Omit<InMemoryFileRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
    }): Promise<InMemoryFileRecord> => {
      const now = new Date();
      const record: InMemoryFileRecord = {
        id: randomUUID(),
        ...data,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      this.fileRecords.push(record);
      return Promise.resolve(record);
    },
    findMany: ({
      skip = 0,
      take = 10,
    }: {
      skip?: number;
      take?: number;
    }): Promise<InMemoryFileRecord[]> =>
      Promise.resolve(
        this.fileRecords.filter((f) => f.deletedAt === null).slice(skip, skip + take),
      ),
    count: (): Promise<number> =>
      Promise.resolve(this.fileRecords.filter((f) => f.deletedAt === null).length),
    findFirst: ({ where }: { where: { id: string } }): Promise<InMemoryFileRecord | null> =>
      Promise.resolve(
        this.fileRecords.find((f) => f.id === where.id && f.deletedAt === null) ?? null,
      ),
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<InMemoryFileRecord>;
    }): Promise<InMemoryFileRecord> => {
      const file = this.fileRecords.find((f) => f.id === where.id)!;
      Object.assign(file, data, { updatedAt: new Date() });
      return Promise.resolve(file);
    },
  };

  auditLog = {
    create: ({ data }: { data: Partial<InMemoryAuditLog> }): Promise<InMemoryAuditLog> => {
      const record: InMemoryAuditLog = {
        id: randomUUID(),
        actorId: data.actorId ?? null,
        organizationId: data.organizationId ?? null,
        action: data.action!,
        resource: data.resource!,
        resourceId: data.resourceId ?? null,
        status: data.status ?? AuditStatus.SUCCESS,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ?? null,
        correlationId: data.correlationId ?? null,
        metadata: data.metadata ?? null,
        createdAt: new Date(),
      };
      this.auditLogs.push(record);
      return Promise.resolve(record);
    },
    findMany: ({ skip = 0, take = 10 }: { skip?: number; take?: number }): Promise<unknown[]> =>
      Promise.resolve(
        this.auditLogs.slice(skip, skip + take).map((a) => ({
          ...a,
          actor: this.users.find((u) => u.id === a.actorId) ?? null,
        })),
      ),
    count: (): Promise<number> => Promise.resolve(this.auditLogs.length),
    findUnique: ({ where }: { where: { id: string } }): Promise<unknown> => {
      const found = this.auditLogs.find((a) => a.id === where.id);
      return Promise.resolve(found ? { ...found, actor: null } : null);
    },
  };
}
