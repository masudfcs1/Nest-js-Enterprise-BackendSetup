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
import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post()
  @Permissions(PermissionName.NOTIFICATIONS_MANAGE)
  @ResponseMessage('Notification created successfully')
  @ApiOperation({ summary: 'Send a notification to a user' })
  @ApiResponse({ status: 201, type: NotificationResponseDto })
  async create(@Body() dto: CreateNotificationDto): Promise<NotificationResponseDto> {
    return this.notificationsService.createNotification(dto);
  }

  @Get()
  @Permissions(PermissionName.NOTIFICATIONS_READ)
  @ResponseMessage('Notifications retrieved successfully')
  @ApiOperation({ summary: 'List current user notifications' })
  async findMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: NotificationQueryDto,
  ): Promise<PaginatedResponse<NotificationResponseDto>> {
    return this.notificationsService.findMyNotifications(user.id, query);
  }

  @Patch('read-all')
  @Permissions(PermissionName.NOTIFICATIONS_READ)
  @ResponseMessage('All notifications marked as read')
  @ApiOperation({ summary: 'Mark all current user notifications as read' })
  async markAllRead(@CurrentUser() user: AuthenticatedUser): Promise<{ updatedCount: number }> {
    return this.notificationsService.markAllNotificationsRead(user.id);
  }

  @Patch(':id/read')
  @Permissions(PermissionName.NOTIFICATIONS_READ)
  @ResponseMessage('Notification marked as read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  @ApiResponse({ status: 200, type: NotificationResponseDto })
  async markRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationResponseDto> {
    return this.notificationsService.markNotificationRead(id, user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.NOTIFICATIONS_READ)
  @ResponseMessage('Notification deleted successfully')
  @ApiOperation({ summary: 'Delete a notification owned by current user' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ id: string }> {
    return this.notificationsService.deleteNotification(id, user);
  }
}
