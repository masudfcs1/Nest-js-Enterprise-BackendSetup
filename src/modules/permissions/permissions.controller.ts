import { CacheInterceptor } from '@nestjs/cache-manager';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { PermissionName } from '../../common/enums/permission.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PaginatedResponse } from '../../shared/pagination/pagination.util';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { PermissionQueryDto } from './dto/permission-query.dto';
import { PermissionResponseDto } from './dto/permission-response.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';
import { PermissionsService } from './permissions.service';

@ApiTags('Permissions')
@ApiBearerAuth('JWT-auth')
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Post()
  @Permissions(PermissionName.PERMISSIONS_MANAGE)
  @ResponseMessage('Permission created successfully')
  @ApiOperation({ summary: 'Create a new permission' })
  @ApiResponse({ status: 201, type: PermissionResponseDto })
  async create(
    @Body() dto: CreatePermissionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PermissionResponseDto> {
    return this.permissionsService.createPermission(dto, actor);
  }

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions(PermissionName.PERMISSIONS_MANAGE)
  @ResponseMessage('Permissions retrieved successfully')
  @ApiOperation({ summary: 'List all permissions with pagination' })
  @ApiResponse({ status: 200, description: 'Permissions retrieved successfully' })
  async findAll(
    @Query() query: PermissionQueryDto,
  ): Promise<PaginatedResponse<PermissionResponseDto>> {
    return this.permissionsService.findAllPermissions(query);
  }

  @Get(':id')
  @Permissions(PermissionName.PERMISSIONS_MANAGE)
  @ResponseMessage('Permission retrieved successfully')
  @ApiOperation({ summary: 'Get a permission by ID' })
  @ApiResponse({ status: 200, type: PermissionResponseDto })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<PermissionResponseDto> {
    return this.permissionsService.findPermissionById(id);
  }

  @Patch(':id')
  @Permissions(PermissionName.PERMISSIONS_MANAGE)
  @ResponseMessage('Permission updated successfully')
  @ApiOperation({ summary: 'Update a permission' })
  @ApiResponse({ status: 200, type: PermissionResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermissionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PermissionResponseDto> {
    return this.permissionsService.updatePermission(id, dto, actor);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.PERMISSIONS_MANAGE)
  @ResponseMessage('Permission deleted successfully')
  @ApiOperation({ summary: 'Delete a permission' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ id: string }> {
    return this.permissionsService.deletePermission(id, actor);
  }
}
