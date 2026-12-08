import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationMemberRole } from '@prisma/client';
import { RoleName } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { AddOrganizationMemberDto } from './dto/manage-member.dto';
import { OrganizationQueryDto } from './dto/organization-query.dto';
import { OrganizationResponseDto } from './dto/organization-response.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationRecord, OrganizationsRepository } from './organizations.repository';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createOrganization(
    dto: CreateOrganizationDto,
    actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    const slugTaken = await this.organizationsRepository.existsBySlug(dto.slug);
    if (slugTaken) {
      throw new ConflictException('Organization slug is already in use');
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      const org = await this.organizationsRepository.createWithOwner(dto, actor.id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: org.id,
        action: 'organization.create',
        resource: 'organizations',
        resourceId: org.id,
        metadata: { slug: org.slug },
        tx,
      });
      return org;
    });

    return this.toResponseDto(created);
  }

  async findAllOrganizations(
    query: OrganizationQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<OrganizationResponseDto>> {
    const isAdmin = this.isPlatformAdmin(actor);
    const { items, total } = await this.organizationsRepository.findMany(
      query,
      isAdmin ? undefined : actor.id,
    );

    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findOrganizationById(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    const org = await this.organizationsRepository.findUnique(id);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    this.ensureCanRead(org, actor);
    return this.toResponseDto(org);
  }

  async updateOrganization(
    id: string,
    dto: UpdateOrganizationDto,
    actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    const org = await this.organizationsRepository.findUnique(id);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    this.ensureCanManage(org, actor);

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const record = await this.organizationsRepository.update(id, dto, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: id,
        action: 'organization.update',
        resource: 'organizations',
        resourceId: id,
        tx,
      });
      return record;
    });

    return this.toResponseDto(updated);
  }

  async addOrUpdateMember(
    id: string,
    dto: AddOrganizationMemberDto,
    actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    const org = await this.organizationsRepository.findUnique(id);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    this.ensureCanManage(org, actor);

    if (dto.userId === org.ownerId && dto.role !== OrganizationMemberRole.OWNER) {
      throw new BadRequestException('Cannot downgrade the organization owner role');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const targetExists = await this.organizationsRepository.userExists(dto.userId, tx);
      if (!targetExists) {
        throw new NotFoundException('Target user does not exist or is inactive');
      }

      const record = await this.organizationsRepository.upsertMember(id, dto.userId, dto.role, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: id,
        action: 'organization.upsert_member',
        resource: 'organizations',
        resourceId: id,
        metadata: { memberUserId: dto.userId, role: dto.role },
        tx,
      });
      return record;
    });

    return this.toResponseDto(updated);
  }

  async removeMember(
    id: string,
    targetUserId: string,
    actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    const org = await this.organizationsRepository.findUnique(id);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    this.ensureCanManage(org, actor);

    if (targetUserId === org.ownerId) {
      throw new BadRequestException('Organization owner cannot be removed');
    }

    const memberExists = org.members.some((m) => m.user.id === targetUserId);
    if (!memberExists) {
      throw new NotFoundException('User is not a member of this organization');
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const record = await this.organizationsRepository.removeMember(id, targetUserId, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: id,
        action: 'organization.remove_member',
        resource: 'organizations',
        resourceId: id,
        metadata: { memberUserId: targetUserId },
        tx,
      });
      return record;
    });

    return this.toResponseDto(updated);
  }

  async deleteOrganization(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    const org = await this.organizationsRepository.findUnique(id);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (!this.isPlatformAdmin(actor) && org.ownerId !== actor.id) {
      throw new ForbiddenException('Only organization owner or platform admin can delete it');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.organizationsRepository.delete(id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: id,
        action: 'organization.delete',
        resource: 'organizations',
        resourceId: id,
        tx,
      });
    });

    return { id };
  }

  private isPlatformAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.includes(RoleName.SUPER_ADMIN) || actor.roles.includes(RoleName.ADMIN);
  }

  private ensureCanRead(org: OrganizationRecord, actor: AuthenticatedUser): void {
    if (this.isPlatformAdmin(actor)) return;
    const isMember =
      org.ownerId === actor.id || org.members.some((member) => member.user.id === actor.id);
    if (!isMember) {
      throw new ForbiddenException('You do not have access to this organization');
    }
  }

  private ensureCanManage(org: OrganizationRecord, actor: AuthenticatedUser): void {
    if (this.isPlatformAdmin(actor) || org.ownerId === actor.id) return;
    const membership = org.members.find((member) => member.user.id === actor.id);
    if (
      !membership ||
      (membership.role !== OrganizationMemberRole.OWNER &&
        membership.role !== OrganizationMemberRole.ADMIN)
    ) {
      throw new ForbiddenException('Insufficient organization privileges');
    }
  }

  private toResponseDto(record: OrganizationRecord): OrganizationResponseDto {
    return {
      id: record.id,
      name: record.name,
      slug: record.slug,
      description: record.description,
      ownerId: record.ownerId,
      isActive: record.isActive,
      members: record.members.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        joinedAt: m.joinedAt,
      })),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}
