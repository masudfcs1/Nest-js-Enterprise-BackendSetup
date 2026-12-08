import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { SortOrder } from '../../../shared/pagination/pagination-query.dto';
import { UsersController } from '../users.controller';
import { UsersService } from '../users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: jest.Mocked<UsersService>;

  const actor: AuthenticatedUser = {
    id: 'admin-id',
    email: 'admin@enterprise.local',
    name: 'Admin',
    roles: [RoleName.ADMIN],
    permissions: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: {
            createUser: jest.fn(),
            findAllUsers: jest.fn(),
            findUserById: jest.fn(),
            updateUser: jest.fn(),
            updateUserStatus: jest.fn(),
            assignUserRoles: jest.fn(),
            deleteUser: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    usersService = module.get(UsersService);
  });

  it('delegates create to UsersService.createUser', async () => {
    usersService.createUser.mockResolvedValue({
      id: 'u1',
      name: 'Jane',
      email: 'jane@enterprise.local',
      isActive: true,
      emailVerifiedAt: null,
      lastLoginAt: null,
      roles: ['USER'],
      profile: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const dto = {
      name: 'Jane',
      email: 'jane@enterprise.local',
      password: 'StrongPassword@123',
    };

    const res = await controller.create(dto, actor);
    expect(usersService.createUser).toHaveBeenCalledWith(dto, actor);
    expect(res.id).toBe('u1');
  });

  it('delegates findAll to UsersService.findAllUsers', async () => {
    usersService.findAllUsers.mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    const query = { page: 1, limit: 10, sortBy: 'createdAt', sortOrder: SortOrder.DESC };
    const res = await controller.findAll(query);
    expect(usersService.findAllUsers).toHaveBeenCalledWith(query);
    expect(res.meta.total).toBe(0);
  });
});
