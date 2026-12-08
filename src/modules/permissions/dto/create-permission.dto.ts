import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreatePermissionDto {
  @ApiProperty({ example: 'reports.export' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[a-z0-9-]+\.[a-z0-9-]+$/, {
    message: 'Permission name must follow resource.action format (e.g. users.read)',
  })
  name!: string;

  @ApiProperty({ example: 'reports' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  resource!: string;

  @ApiProperty({ example: 'export' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  action!: string;

  @ApiPropertyOptional({ example: 'Allows exporting analytics reports' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
}
