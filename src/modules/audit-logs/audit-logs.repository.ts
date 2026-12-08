import { Injectable } from '@nestjs/common';
import { AuditStatus, Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';
import { CreateAuditLogInput } from './interfaces/create-audit-log.interface';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';

const AUDIT_LOG_SELECT = {
  id: true,
  actorId: true,
  organizationId: true,
  action: true,
  resource: true,
  resourceId: true,
  status: true,
  ipAddress: true,
  userAgent: true,
  correlationId: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

export type AuditLogRecord = Prisma.AuditLogGetPayload<{ select: typeof AUDIT_LOG_SELECT }>;

const ALLOWED_SORT_FIELDS = ['createdAt', 'action', 'resource', 'status'] as const;

@Injectable()
export class AuditLogsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(input: CreateAuditLogInput): Promise<AuditLogRecord> {
    const client = this.getClient(input.tx);
    return client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        organizationId: input.organizationId ?? null,
        action: input.action,
        resource: input.resource,
        resourceId: input.resourceId ?? null,
        status: input.status ?? AuditStatus.SUCCESS,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        correlationId: input.correlationId ?? null,
        metadata: input.metadata,
      },
      select: AUDIT_LOG_SELECT,
    });
  }

  async findMany(query: AuditLogQueryDto): Promise<{ items: AuditLogRecord[]; total: number }> {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(query.resource ? { resource: query.resource } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search, mode: 'insensitive' } },
              { resource: { contains: query.search, mode: 'insensitive' } },
              { resourceId: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.fromDate || query.toDate
        ? {
            createdAt: {
              ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
              ...(query.toDate ? { lte: new Date(query.toDate) } : {}),
            },
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        select: AUDIT_LOG_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string): Promise<AuditLogRecord | null> {
    return this.prisma.auditLog.findUnique({
      where: { id },
      select: AUDIT_LOG_SELECT,
    });
  }
}
