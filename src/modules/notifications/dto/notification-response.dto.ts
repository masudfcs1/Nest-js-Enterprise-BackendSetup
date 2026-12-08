import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType, Prisma } from '@prisma/client';

export class NotificationResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty({ enum: NotificationType })
  type!: NotificationType;

  @ApiProperty()
  isRead!: boolean;

  @ApiPropertyOptional({ nullable: true })
  readAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  metadata!: Prisma.JsonValue | null;

  @ApiProperty()
  createdAt!: Date;
}
