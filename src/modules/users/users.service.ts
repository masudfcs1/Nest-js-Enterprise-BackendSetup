import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PermissionName } from '../../common/enums/permission.enum';
import { RoleName } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { hashPassword } from '../../common/utils/hash.util';
import { PrismaService } from '../../database/prisma/prisma.service';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { RolesRepository } from '../roles/roles.repository';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AssignUserRolesDto, UpdateUserStatusDto } from './dto/user-admin-actions.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UserPublicRecord, UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly rolesRepository: RolesRepository,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createUser(dto: CreateUserDto, actor: AuthenticatedUser): Promise<UserResponseDto> {
    const emailTaken = await this.usersRepository.existsByEmail(dto.email);
    if (emailTaken) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await hashPassword(dto.password);

    const created = await this.prisma.runInTransaction(async (tx) => {
      let targetRoleIds: string[];

      if (dto.roleIds && dto.roleIds.length > 0) {
        const foundRoles = await this.rolesRepository.findByIds(dto.roleIds, tx);
        if (foundRoles.length !== dto.roleIds.length) {
          throw new BadRequestException('One or more role IDs are invalid');
        }
        targetRoleIds = dto.roleIds;
      } else {
        const defaultRole = await this.rolesRepository.findByName(RoleName.USER, tx);
        if (!defaultRole) {
          throw new BadRequestException('Default USER role is not configured');
        }
        targetRoleIds = [defaultRole.id];
      }

      const user = await this.usersRepository.create(
        {
          name: dto.name,
          email: dto.email,
          passwordHash,
          roleIds: targetRoleIds,
          assignedBy: actor.id,
          phone: dto.phone,
          timezone: dto.timezone,
          bio: dto.bio,
        },
        tx,
      );

      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'user.create',
        resource: 'users',
        resourceId: user.id,
        metadata: { email: user.email, roleIds: targetRoleIds },
        tx,
      });

      return user;
    });

    return this.toResponseDto(created);
  }

  async findAllUsers(query: UserQueryDto): Promise<PaginatedResponse<UserResponseDto>> {
    const { items, total } = await this.usersRepository.findMany(query);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findUserById(id: string, actor: AuthenticatedUser): Promise<UserResponseDto> {
    this.ensureCanAccessUser(id, actor, PermissionName.USERS_READ);

    const user = await this.usersRepository.findUnique(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toResponseDto(user);
  }

  async updateUser(
    id: string,
    dto: UpdateUserDto,
    actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    this.ensureCanAccessUser(id, actor, PermissionName.USERS_UPDATE);

    const existing = await this.usersRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const user = await this.usersRepository.update(id, dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'user.update',
        resource: 'users',
        resourceId: user.id,
        tx,
      });
      return user;
    });

    return this.toResponseDto(updated);
  }

  async updateUserStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    if (id === actor.id && !dto.isActive) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const existing = await this.usersRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const user = await this.usersRepository.updateStatus(id, dto.isActive, tx);
      if (!dto.isActive) {
        await this.usersRepository.revokeAllRefreshTokens(id, tx);
      }

      await this.auditLogsService.record({
        actorId: actor.id,
        action: dto.isActive ? 'user.activate' : 'user.deactivate',
        resource: 'users',
        resourceId: user.id,
        tx,
      });

      return user;
    });

    return this.toResponseDto(updated);
  }

  async assignUserRoles(
    id: string,
    dto: AssignUserRolesDto,
    actor: AuthenticatedUser,
  ): Promise<UserResponseDto> {
    const existing = await this.usersRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const foundRoles = await this.rolesRepository.findByIds(dto.roleIds, tx);
      if (foundRoles.length !== dto.roleIds.length) {
        throw new BadRequestException('One or more role IDs are invalid');
      }

      const assigningSuperAdmin = foundRoles.some(
        (role) => role.name === String(RoleName.SUPER_ADMIN),
      );
      if (assigningSuperAdmin && !actor.roles.includes(RoleName.SUPER_ADMIN)) {
        throw new ForbiddenException('Only SUPER_ADMIN can assign the SUPER_ADMIN role');
      }

      const user = await this.usersRepository.assignRoles(id, dto.roleIds, actor.id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'user.assign_roles',
        resource: 'users',
        resourceId: id,
        metadata: { roleIds: dto.roleIds },
        tx,
      });

      return user;
    });

    return this.toResponseDto(updated);
  }

  async deleteUser(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    if (id === actor.id) {
      throw new BadRequestException('You cannot delete your own account');
    }

    const existing = await this.usersRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.usersRepository.delete(id, tx);
      await this.usersRepository.revokeAllRefreshTokens(id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'user.delete',
        resource: 'users',
        resourceId: id,
        tx,
      });
    });

    return { id };
  }

  private ensureCanAccessUser(
    targetUserId: string,
    actor: AuthenticatedUser,
    requiredPermission: PermissionName,
  ): void {
    const isSelf = actor.id === targetUserId;
    const isSuperAdmin = actor.roles.includes(RoleName.SUPER_ADMIN);
    const hasPermission = actor.permissions.includes(requiredPermission);

    if (!isSelf && !isSuperAdmin && !hasPermission) {
      throw new ForbiddenException('You do not have permission to access this user');
    }
  }

  private toResponseDto(record: UserPublicRecord): UserResponseDto {
    return {
      id: record.id,
      name: record.name,
      email: record.email,
      isActive: record.isActive,
      emailVerifiedAt: record.emailVerifiedAt,
      lastLoginAt: record.lastLoginAt,
      roles: record.userRoles.map((ur) => ur.role.name),
      profile: record.profile,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
