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
  Put,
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
import { AssignRolePermissionsDto } from './dto/assign-role-permissions.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { RoleQueryDto } from './dto/role-query.dto';
import { RoleResponseDto } from './dto/role-response.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolesService } from './roles.service';

@ApiTags('Roles')
@ApiBearerAuth('JWT-auth')
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Role created successfully')
  @ApiOperation({ summary: 'Create a new role' })
  @ApiResponse({ status: 201, type: RoleResponseDto })
  async create(
    @Body() dto: CreateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return this.rolesService.createRole(dto, actor);
  }

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Roles retrieved successfully')
  @ApiOperation({ summary: 'List roles with pagination' })
  async findAll(@Query() query: RoleQueryDto): Promise<PaginatedResponse<RoleResponseDto>> {
    return this.rolesService.findAllRoles(query);
  }

  @Get(':id')
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Role retrieved successfully')
  @ApiOperation({ summary: 'Get a role by ID' })
  @ApiResponse({ status: 200, type: RoleResponseDto })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<RoleResponseDto> {
    return this.rolesService.findRoleById(id);
  }

  @Patch(':id')
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Role updated successfully')
  @ApiOperation({ summary: 'Update a role' })
  @ApiResponse({ status: 200, type: RoleResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return this.rolesService.updateRole(id, dto, actor);
  }

  @Put(':id/permissions')
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Role permissions updated successfully')
  @ApiOperation({ summary: 'Assign permissions to a role' })
  @ApiResponse({ status: 200, type: RoleResponseDto })
  async assignPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleResponseDto> {
    return this.rolesService.assignPermissions(id, dto, actor);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.ROLES_MANAGE)
  @ResponseMessage('Role deleted successfully')
  @ApiOperation({ summary: 'Delete a non-system role' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ id: string }> {
    return this.rolesService.deleteRole(id, actor);
  }
}
