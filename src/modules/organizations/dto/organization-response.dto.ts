import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrganizationMemberRole } from '@prisma/client';

export class OrganizationMemberResponseDto {
  @ApiProperty()
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: OrganizationMemberRole })
  role!: OrganizationMemberRole;

  @ApiProperty()
  joinedAt!: Date;
}

export class OrganizationResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty()
  ownerId!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: [OrganizationMemberResponseDto] })
  members!: OrganizationMemberResponseDto[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
