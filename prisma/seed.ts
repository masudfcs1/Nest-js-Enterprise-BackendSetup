import { PrismaClient, OrganizationMemberRole } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

interface PermissionSeed {
  name: string;
  resource: string;
  action: string;
  description: string;
}

const PERMISSIONS: PermissionSeed[] = [
  { name: 'users.create', resource: 'users', action: 'create', description: 'Create new users' },
  { name: 'users.read', resource: 'users', action: 'read', description: 'Read user accounts' },
  {
    name: 'users.update',
    resource: 'users',
    action: 'update',
    description: 'Update user accounts',
  },
  {
    name: 'users.delete',
    resource: 'users',
    action: 'delete',
    description: 'Delete user accounts',
  },
  {
    name: 'roles.manage',
    resource: 'roles',
    action: 'manage',
    description: 'Create, update, delete, and assign roles',
  },
  {
    name: 'permissions.manage',
    resource: 'permissions',
    action: 'manage',
    description: 'Manage RBAC permissions',
  },
  {
    name: 'organizations.create',
    resource: 'organizations',
    action: 'create',
    description: 'Create organizations',
  },
  {
    name: 'organizations.read',
    resource: 'organizations',
    action: 'read',
    description: 'Read organizations',
  },
  {
    name: 'organizations.update',
    resource: 'organizations',
    action: 'update',
    description: 'Update organizations and memberships',
  },
  {
    name: 'organizations.delete',
    resource: 'organizations',
    action: 'delete',
    description: 'Delete organizations',
  },
  {
    name: 'notifications.read',
    resource: 'notifications',
    action: 'read',
    description: 'Read own notifications',
  },
  {
    name: 'notifications.manage',
    resource: 'notifications',
    action: 'manage',
    description: 'Send and manage notifications',
  },
  { name: 'files.upload', resource: 'files', action: 'upload', description: 'Upload files' },
  { name: 'files.read', resource: 'files', action: 'read', description: 'Read and download files' },
  { name: 'files.delete', resource: 'files', action: 'delete', description: 'Delete files' },
  {
    name: 'audit-logs.read',
    resource: 'audit-logs',
    action: 'read',
    description: 'View system audit logs',
  },
];

const ROLE_DEFINITIONS: Record<string, { description: string; permissions: string[] }> = {
  SUPER_ADMIN: {
    description: 'Full platform control across all tenants and system settings',
    permissions: PERMISSIONS.map((p) => p.name),
  },
  ADMIN: {
    description: 'Administrative access to users, organizations, files, and audit logs',
    permissions: [
      'users.create',
      'users.read',
      'users.update',
      'users.delete',
      'roles.manage',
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
    ],
  },
  MANAGER: {
    description: 'Team and organization management capabilities',
    permissions: [
      'users.read',
      'organizations.create',
      'organizations.read',
      'organizations.update',
      'notifications.read',
      'notifications.manage',
      'files.upload',
      'files.read',
      'files.delete',
    ],
  },
  USER: {
    description: 'Standard authenticated user access',
    permissions: [
      'organizations.create',
      'organizations.read',
      'notifications.read',
      'files.upload',
      'files.read',
    ],
  },
};

async function main(): Promise<void> {
  const permissionRecords = new Map<string, string>();

  for (const perm of PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { name: perm.name },
      update: {
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
      },
      create: perm,
    });
    permissionRecords.set(record.name, record.id);
  }

  const roleRecords = new Map<string, string>();

  for (const [roleName, def] of Object.entries(ROLE_DEFINITIONS)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {
        description: def.description,
        isSystem: true,
      },
      create: {
        name: roleName,
        description: def.description,
        isSystem: true,
      },
    });
    roleRecords.set(role.name, role.id);

    for (const permName of def.permissions) {
      const permissionId = permissionRecords.get(permName);
      if (!permissionId) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId,
          },
        },
        update: {},
        create: {
          roleId: role.id,
          permissionId,
        },
      });
    }
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@enterprise.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123456!';
  const adminPasswordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });

  const superAdminRoleId = roleRecords.get('SUPER_ADMIN');
  if (!superAdminRoleId) {
    throw new Error('SUPER_ADMIN role was not seeded');
  }

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      name: 'System Super Admin',
      isActive: true,
    },
    create: {
      name: 'System Super Admin',
      email: adminEmail,
      passwordHash: adminPasswordHash,
      isActive: true,
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          bio: 'Initial platform administrator account',
          timezone: 'UTC',
        },
      },
    },
  });

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: adminUser.id,
        roleId: superAdminRoleId,
      },
    },
    update: {},
    create: {
      userId: adminUser.id,
      roleId: superAdminRoleId,
    },
  });

  const defaultOrg = await prisma.organization.upsert({
    where: { slug: 'enterprise-hq' },
    update: {
      name: 'Enterprise HQ',
    },
    create: {
      name: 'Enterprise HQ',
      slug: 'enterprise-hq',
      description: 'Default enterprise workspace',
      ownerId: adminUser.id,
    },
  });

  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: defaultOrg.id,
        userId: adminUser.id,
      },
    },
    update: {
      role: OrganizationMemberRole.OWNER,
    },
    create: {
      organizationId: defaultOrg.id,
      userId: adminUser.id,
      role: OrganizationMemberRole.OWNER,
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error('Database seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
