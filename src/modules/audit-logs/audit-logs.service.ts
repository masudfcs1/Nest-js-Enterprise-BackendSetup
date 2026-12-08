import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsRepository, AuditLogRecord } from './audit-logs.repository';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';
import { AuditLogResponseDto } from './dto/audit-log-response.dto';
import { CreateAuditLogInput } from './interfaces/create-audit-log.interface';

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly auditLogsRepository: AuditLogsRepository) {}

  async record(input: CreateAuditLogInput): Promise<void> {
    try {
      await this.auditLogsRepository.create(input);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Failed to persist audit log for ${input.resource}.${input.action}: ${message}`,
      );
    }
  }

  async findAllAuditLogs(query: AuditLogQueryDto): Promise<PaginatedResponse<AuditLogResponseDto>> {
    const { items, total } = await this.auditLogsRepository.findMany(query);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findAuditLogById(id: string): Promise<AuditLogResponseDto> {
    const log = await this.auditLogsRepository.findUnique(id);
    if (!log) {
      throw new NotFoundException('Audit log entry not found');
    }
    return this.toResponseDto(log);
  }

  private toResponseDto(record: AuditLogRecord): AuditLogResponseDto {
    return {
      id: record.id,
      actorId: record.actorId,
      actor: record.actor ?? null,
      organizationId: record.organizationId,
      action: record.action,
      resource: record.resource,
      resourceId: record.resourceId,
      status: record.status,
      ipAddress: record.ipAddress,
      userAgent: record.userAgent,
      correlationId: record.correlationId,
      metadata: record.metadata,
      createdAt: record.createdAt,
    };
  }
}
