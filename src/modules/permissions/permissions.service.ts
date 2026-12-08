import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { PermissionQueryDto } from './dto/permission-query.dto';
import { PermissionResponseDto } from './dto/permission-response.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';
import { PermissionRecord, PermissionsRepository } from './permissions.repository';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly permissionsRepository: PermissionsRepository,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createPermission(
    dto: CreatePermissionDto,
    actor: AuthenticatedUser,
  ): Promise<PermissionResponseDto> {
    const exists = await this.permissionsRepository.existsByNameOrResourceAction(
      dto.name,
      dto.resource,
      dto.action,
    );
    if (exists) {
      throw new ConflictException('Permission with this name or resource/action already exists');
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      const permission = await this.permissionsRepository.create(dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'permission.create',
        resource: 'permissions',
        resourceId: permission.id,
        metadata: { name: permission.name },
        tx,
      });
      return permission;
    });

    return this.toResponseDto(created);
  }

  async findAllPermissions(
    query: PermissionQueryDto,
  ): Promise<PaginatedResponse<PermissionResponseDto>> {
    const { items, total } = await this.permissionsRepository.findMany(query);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findPermissionById(id: string): Promise<PermissionResponseDto> {
    const permission = await this.permissionsRepository.findUnique(id);
    if (!permission) {
      throw new NotFoundException('Permission not found');
    }
    return this.toResponseDto(permission);
  }

  async updatePermission(
    id: string,
    dto: UpdatePermissionDto,
    actor: AuthenticatedUser,
  ): Promise<PermissionResponseDto> {
    const existing = await this.permissionsRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('Permission not found');
    }

    const nextName = dto.name ?? existing.name;
    const nextResource = dto.resource ?? existing.resource;
    const nextAction = dto.action ?? existing.action;

    const conflict = await this.permissionsRepository.existsByNameOrResourceAction(
      nextName,
      nextResource,
      nextAction,
      id,
    );
    if (conflict) {
      throw new ConflictException('Another permission already uses this name or resource/action');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const permission = await this.permissionsRepository.update(id, dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'permission.update',
        resource: 'permissions',
        resourceId: permission.id,
        metadata: { name: permission.name },
        tx,
      });
      return permission;
    });

    return this.toResponseDto(updated);
  }

  async deletePermission(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    const existing = await this.permissionsRepository.findUnique(id);
    if (!existing) {
      throw new NotFoundException('Permission not found');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.permissionsRepository.delete(id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        action: 'permission.delete',
        resource: 'permissions',
        resourceId: id,
        metadata: { name: existing.name },
        tx,
      });
    });

    return { id };
  }

  private toResponseDto(record: PermissionRecord): PermissionResponseDto {
    return {
      id: record.id,
      name: record.name,
      resource: record.resource,
      action: record.action,
      description: record.description,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
