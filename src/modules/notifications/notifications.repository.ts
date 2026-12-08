import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';

const NOTIFICATION_SELECT = {
  id: true,
  userId: true,
  title: true,
  message: true,
  type: true,
  isRead: true,
  readAt: true,
  metadata: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

export type NotificationRecord = Prisma.NotificationGetPayload<{
  select: typeof NOTIFICATION_SELECT;
}>;

const ALLOWED_SORT_FIELDS = ['createdAt', 'isRead', 'type'] as const;

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(dto: CreateNotificationDto, tx?: PrismaTxClient): Promise<NotificationRecord> {
    return this.getClient(tx).notification.create({
      data: {
        userId: dto.userId,
        title: dto.title,
        message: dto.message,
        type: dto.type,
        metadata: dto.metadata,
      },
      select: NOTIFICATION_SELECT,
    });
  }

  async userExists(userId: string): Promise<boolean> {
    const count = await this.prisma.user.count({
      where: { id: userId, deletedAt: null, isActive: true },
    });
    return count > 0;
  }

  async findManyForUser(
    userId: string,
    query: NotificationQueryDto,
  ): Promise<{ items: NotificationRecord[]; total: number }> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { message: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        select: NOTIFICATION_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.notification.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string): Promise<NotificationRecord | null> {
    return this.prisma.notification.findUnique({
      where: { id },
      select: NOTIFICATION_SELECT,
    });
  }

  async markAsRead(id: string): Promise<NotificationRecord> {
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
      select: NOTIFICATION_SELECT,
    });
  }

  async markAllAsRead(userId: string): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return result.count;
  }

  async delete(id: string): Promise<NotificationRecord> {
    return this.prisma.notification.delete({
      where: { id },
      select: NOTIFICATION_SELECT,
    });
  }
}
