import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { NotificationRecord, NotificationsRepository } from './notifications.repository';

@Injectable()
export class NotificationsService {
  constructor(private readonly notificationsRepository: NotificationsRepository) {}

  async createNotification(dto: CreateNotificationDto): Promise<NotificationResponseDto> {
    const userExists = await this.notificationsRepository.userExists(dto.userId);
    if (!userExists) {
      throw new NotFoundException('Recipient user not found');
    }

    const created = await this.notificationsRepository.create(dto);
    return this.toResponseDto(created);
  }

  async findMyNotifications(
    userId: string,
    query: NotificationQueryDto,
  ): Promise<PaginatedResponse<NotificationResponseDto>> {
    const { items, total } = await this.notificationsRepository.findManyForUser(userId, query);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async markNotificationRead(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<NotificationResponseDto> {
    const notification = await this.notificationsRepository.findUnique(id);
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.userId !== actor.id) {
      throw new ForbiddenException('You can only modify your own notifications');
    }

    const updated = await this.notificationsRepository.markAsRead(id);
    return this.toResponseDto(updated);
  }

  async markAllNotificationsRead(userId: string): Promise<{ updatedCount: number }> {
    const updatedCount = await this.notificationsRepository.markAllAsRead(userId);
    return { updatedCount };
  }

  async deleteNotification(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    const notification = await this.notificationsRepository.findUnique(id);
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.userId !== actor.id) {
      throw new ForbiddenException('You can only delete your own notifications');
    }

    await this.notificationsRepository.delete(id);
    return { id };
  }

  private toResponseDto(record: NotificationRecord): NotificationResponseDto {
    return {
      id: record.id,
      userId: record.userId,
      title: record.title,
      message: record.message,
      type: record.type,
      isRead: record.isRead,
      readAt: record.readAt,
      metadata: record.metadata,
      createdAt: record.createdAt,
    };
  }
}
