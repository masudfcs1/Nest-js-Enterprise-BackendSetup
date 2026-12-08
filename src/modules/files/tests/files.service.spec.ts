import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '../../../common/enums/role.enum';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { FilesRepository } from '../files.repository';
import { FilesService } from '../files.service';

describe('FilesService', () => {
  let service: FilesService;
  let repository: jest.Mocked<FilesRepository>;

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
        FilesService,
        {
          provide: FilesRepository,
          useValue: {
            create: jest.fn(),
            organizationMemberExists: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            softDelete: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue({
              uploadDir: './uploads-test',
              maxFileSizeBytes: 1024,
            }),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            runInTransaction: jest.fn(async (fn: (tx: never) => Promise<unknown>) =>
              fn({} as never),
            ),
          },
        },
        {
          provide: AuditLogsService,
          useValue: { record: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<FilesService>(FilesService);
    repository = module.get(FilesRepository);
  });

  it('rejects unsupported MIME type and oversized files', async () => {
    const badMimeFile = {
      originalname: 'script.sh',
      mimetype: 'application/x-sh',
      size: 100,
      buffer: Buffer.from('echo hi'),
    } as Express.Multer.File;

    await expect(service.uploadFile(badMimeFile, {}, actor)).rejects.toThrow(BadRequestException);

    const oversizedFile = {
      originalname: 'big.txt',
      mimetype: 'text/plain',
      size: 2048,
      buffer: Buffer.alloc(2048),
    } as Express.Multer.File;

    await expect(service.uploadFile(oversizedFile, {}, actor)).rejects.toThrow(BadRequestException);
  });

  it('forbids reading private files owned by another user', async () => {
    repository.findUnique.mockResolvedValue({
      id: 'file-1',
      uploadedById: 'other-user',
      organizationId: null,
      originalName: 'secret.txt',
      storageKey: 'uuid.txt',
      mimeType: 'text/plain',
      sizeBytes: 10,
      checksum: 'abc',
      isPublic: false,
      createdAt: new Date(),
    });

    await expect(service.findFileById('file-1', actor)).rejects.toThrow(ForbiddenException);
  });
});
