import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { PermissionName } from '../../common/enums/permission.enum';
import { PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';
import { AuditLogResponseDto } from './dto/audit-log-response.dto';

@ApiTags('Audit Logs')
@ApiBearerAuth('JWT-auth')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @Permissions(PermissionName.AUDIT_LOGS_READ)
  @ResponseMessage('Audit logs retrieved successfully')
  @ApiOperation({ summary: 'List system audit logs with filtering and pagination' })
  @ApiResponse({ status: 200, description: 'Audit logs retrieved successfully' })
  async findAll(@Query() query: AuditLogQueryDto): Promise<PaginatedResponse<AuditLogResponseDto>> {
    return this.auditLogsService.findAllAuditLogs(query);
  }

  @Get(':id')
  @Permissions(PermissionName.AUDIT_LOGS_READ)
  @ResponseMessage('Audit log retrieved successfully')
  @ApiOperation({ summary: 'Get a single audit log entry by ID' })
  @ApiResponse({ status: 200, type: AuditLogResponseDto })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<AuditLogResponseDto> {
    return this.auditLogsService.findAuditLogById(id);
  }
}
