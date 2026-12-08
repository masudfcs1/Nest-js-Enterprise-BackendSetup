import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditStatus, Prisma } from '@prisma/client';

export class AuditLogActorDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;
}

export class AuditLogResponseDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  actorId!: string | null;

  @ApiPropertyOptional({ nullable: true, type: AuditLogActorDto })
  actor?: AuditLogActorDto | null;

  @ApiPropertyOptional({ nullable: true })
  organizationId!: string | null;

  @ApiProperty()
  action!: string;

  @ApiProperty()
  resource!: string;

  @ApiPropertyOptional({ nullable: true })
  resourceId!: string | null;

  @ApiProperty({ enum: AuditStatus })
  status!: AuditStatus;

  @ApiPropertyOptional({ nullable: true })
  ipAddress!: string | null;

  @ApiPropertyOptional({ nullable: true })
  userAgent!: string | null;

  @ApiPropertyOptional({ nullable: true })
  correlationId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  metadata!: Prisma.JsonValue | null;

  @ApiProperty()
  createdAt!: Date;
}
