import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PermissionsRepository } from '../permissions/permissions.repository';
import { AssignRolePermissionsDto } from './dto/assign-role-permissions.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { RoleQueryDto } from './dto/role-query.dto';
import { RoleResponseDto } from './dto/role-response.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleRecord, RolesRepository } from './roles.repository';

@Injectable()
export class RolesService {
  constructor(
    private readonly rolesRepository: RolesRepository,
    private readonly permissionsRepository: PermissionsRepository,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createRole(dto: CreateRoleDto, actor: AuthenticatedUser): Promise<RoleResponseDto> {
    const exists = await this.rolesRepository.existsByName(dto.name);
    if (exists) {
      throw new ConflictException('Role with this name already exists');
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      if (dto.permissionIds && dto.permissionIds.length > 0) {
        const foundPermissions = await this.permissionsRepository.findByIds(dto.permissionIds, tx);
        if (foundPermissions.length !== dto.permissionIds.length) {
          throw new BadRequestException('One or more permission IDs are invalid');
        }
      }

      const role = await this.rolesRepository.create(dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'role.create',
        resource: 'roles',
        resourceId: role.id,
        metadata: { name: role.name },
        tx,
      });
      return role;
    });

    return this.toResponseDto(created);
  }

  async findAllRoles(query: RoleQueryDto): Promise<PaginatedResponse<RoleResponseDto>> {
    const { items, total } = await this.rolesRepository.findMany(query);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findRoleById(id: string): Promise<RoleResponseDto> {
    const role = await this.rolesRepository.findUnique(id);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    return this.toResponseDto(role);
  }

  async updateRole(
    id: string,
    dto: UpdateRoleDto,
    actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    const existing = await this.rolesRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('Role not found');
    }

    if (existing.isSystem && dto.name && dto.name !== existing.name) {
      throw new ForbiddenException('System role names cannot be modified');
    }

    if (dto.name && dto.name !== existing.name) {
      const conflict = await this.rolesRepository.existsByName(dto.name, id);
      if (conflict) {
        throw new ConflictException('Role with this name already exists');
      }
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const role = await this.rolesRepository.update(id, dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'role.update',
        resource: 'roles',
        resourceId: role.id,
        metadata: { name: role.name },
        tx,
      });
      return role;
    });

    return this.toResponseDto(updated);
  }

  async assignPermissions(
    roleId: string,
    dto: AssignRolePermissionsDto,
    actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    const existing = await this.rolesRepository.findUnique(roleId);
    if (!existing) {
      throw new NotFoundException('Role not found');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (dto.permissionIds.length > 0) {
        const foundPermissions = await this.permissionsRepository.findByIds(dto.permissionIds, tx);
        if (foundPermissions.length !== dto.permissionIds.length) {
          throw new BadRequestException('One or more permission IDs are invalid');
        }
      }

      const role = await this.rolesRepository.replacePermissions(roleId, dto.permissionIds, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'role.assign_permissions',
        resource: 'roles',
        resourceId: role.id,
        metadata: { permissionIds: dto.permissionIds },
        tx,
      });
      return role;
    });

    return this.toResponseDto(updated);
  }

  async deleteRole(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    const existing = await this.rolesRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('Role not found');
    }

    if (existing.isSystem) {
      throw new ForbiddenException('System roles cannot be deleted');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.rolesRepository.delete(id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'role.delete',
        resource: 'roles',
        resourceId: id,
        metadata: { name: existing.name },
        tx,
      });
    });

    return { id };
  }

  private toResponseDto(record: RoleRecord): RoleResponseDto {
    return {
      id: record.id,
      name: record.name,
      description: record.description,
      isSystem: record.isSystem,
      permissions: record.rolePermissions.map((rp) => rp.permission),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
