import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NotificationType } from '@prisma/client';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { NotificationsRepository } from '../notifications.repository';
import { NotificationsService } from '../notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let repository: jest.Mocked<NotificationsRepository>;

  const actor: AuthenticatedUser = {
    id: 'user-1',
    email: 'user1@enterprise.local',
    name: 'User 1',
    roles: [RoleName.USER],
    permissions: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: NotificationsRepository,
          useValue: {
            userExists: jest.fn(),
            create: jest.fn(),
            findManyForUser: jest.fn(),
            findUnique: jest.fn(),
            markAsRead: jest.fn(),
            markAllAsRead: jest.fn(),
            delete: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
    repository = module.get(NotificationsRepository);
  });

  it('forbids marking another user notification as read', async () => {
    repository.findUnique.mockResolvedValue({
      id: 'notif-1',
      userId: 'other-user',
      title: 'Alert',
      message: 'Body',
      type: NotificationType.INFO,
      isRead: false,
      readAt: null,
      metadata: null,
      createdAt: new Date(),
    });

    await expect(service.markNotificationRead('notif-1', actor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws NotFoundException when recipient user does not exist', async () => {
    repository.userExists.mockResolvedValue(false);
    await expect(
      service.createNotification({
        userId: 'missing-user',
        title: 'Hi',
        message: 'Test',
        type: NotificationType.INFO,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
