import { ApiProperty } from '@nestjs/swagger';
import { OrganizationMemberRole } from '@prisma/client';
import { IsEnum, IsUUID } from 'class-validator';

export class AddOrganizationMemberDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  userId!: string;

  @ApiProperty({ enum: OrganizationMemberRole, default: OrganizationMemberRole.MEMBER })
  @IsEnum(OrganizationMemberRole)
  role: OrganizationMemberRole = OrganizationMemberRole.MEMBER;
}
