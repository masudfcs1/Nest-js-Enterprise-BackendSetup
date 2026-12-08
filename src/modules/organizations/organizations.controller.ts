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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { PermissionName } from '../../common/enums/permission.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PaginatedResponse } from '../../shared/pagination/pagination.util';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { AddOrganizationMemberDto } from './dto/manage-member.dto';
import { OrganizationQueryDto } from './dto/organization-query.dto';
import { OrganizationResponseDto } from './dto/organization-response.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth('JWT-auth')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @Permissions(PermissionName.ORGANIZATIONS_CREATE)
  @ResponseMessage('Organization created successfully')
  @ApiOperation({ summary: 'Create a new organization and assign creator as owner' })
  @ApiResponse({ status: 201, type: OrganizationResponseDto })
  async create(
    @Body() dto: CreateOrganizationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    return this.organizationsService.createOrganization(dto, actor);
  }

  @Get()
  @Permissions(PermissionName.ORGANIZATIONS_READ)
  @ResponseMessage('Organizations retrieved successfully')
  @ApiOperation({ summary: 'List accessible organizations with pagination' })
  async findAll(
    @Query() query: OrganizationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<OrganizationResponseDto>> {
    return this.organizationsService.findAllOrganizations(query, actor);
  }

  @Get(':id')
  @Permissions(PermissionName.ORGANIZATIONS_READ)
  @ResponseMessage('Organization retrieved successfully')
  @ApiOperation({ summary: 'Get organization by ID' })
  @ApiResponse({ status: 200, type: OrganizationResponseDto })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    return this.organizationsService.findOrganizationById(id, actor);
  }

  @Patch(':id')
  @Permissions(PermissionName.ORGANIZATIONS_UPDATE)
  @ResponseMessage('Organization updated successfully')
  @ApiOperation({ summary: 'Update organization details' })
  @ApiResponse({ status: 200, type: OrganizationResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrganizationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    return this.organizationsService.updateOrganization(id, dto, actor);
  }

  @Post(':id/members')
  @Permissions(PermissionName.ORGANIZATIONS_UPDATE)
  @ResponseMessage('Organization member saved successfully')
  @ApiOperation({ summary: 'Add or update a member in an organization' })
  @ApiResponse({ status: 201, type: OrganizationResponseDto })
  async addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOrganizationMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    return this.organizationsService.addOrUpdateMember(id, dto, actor);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.ORGANIZATIONS_UPDATE)
  @ResponseMessage('Organization member removed successfully')
  @ApiOperation({ summary: 'Remove a member from an organization' })
  @ApiResponse({ status: 200, type: OrganizationResponseDto })
  async removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrganizationResponseDto> {
    return this.organizationsService.removeMember(id, userId, actor);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.ORGANIZATIONS_DELETE)
  @ResponseMessage('Organization deleted successfully')
  @ApiOperation({ summary: 'Soft-delete an organization' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ id: string }> {
    return this.organizationsService.deleteOrganization(id, actor);
  }
}
