import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import * as path from 'path';
import { RoleName } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AppConfig } from '../../config/app.config';
import { PrismaService } from '../../database/prisma/prisma.service';
import { buildPaginationMeta, PaginatedResponse } from '../../shared/pagination/pagination.util';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FileQueryDto } from './dto/file-query.dto';
import { FileResponseDto } from './dto/file-response.dto';
import { UploadFileDto } from './dto/upload-file.dto';
import { FilesRepository, StoredFileRecord } from './files.repository';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
]);

@Injectable()
export class FilesService {
  private readonly uploadDir: string;
  private readonly maxFileSizeBytes: number;

  constructor(
    private readonly filesRepository: FilesRepository,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {
    const appCfg = this.configService.get<AppConfig>('app');
    this.uploadDir = path.resolve(appCfg?.uploadDir ?? './uploads');
    this.maxFileSizeBytes = appCfg?.maxFileSizeBytes ?? 5 * 1024 * 1024;
  }

  async uploadFile(
    file: Express.Multer.File | undefined,
    dto: UploadFileDto,
    actor: AuthenticatedUser,
  ): Promise<FileResponseDto> {
    if (!file) {
      throw new BadRequestException('File payload is required');
    }

    if (file.size > this.maxFileSizeBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size of ${this.maxFileSizeBytes} bytes`,
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Unsupported file MIME type');
    }

    if (dto.organizationId && !this.isPlatformAdmin(actor)) {
      const hasOrgAccess = await this.filesRepository.organizationMemberExists(
        dto.organizationId,
        actor.id,
      );
      if (!hasOrgAccess) {
        throw new ForbiddenException('You do not belong to the specified organization');
      }
    }

    const safeOriginalName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const extension = path.extname(safeOriginalName);
    const storageKey = `${randomUUID()}${extension}`;
    const targetPath = this.resolveSafeStoragePath(storageKey);
    const checksum = createHash('sha256').update(file.buffer).digest('hex');

    await fs.mkdir(this.uploadDir, { recursive: true });
    await fs.writeFile(targetPath, file.buffer);

    try {
      const created = await this.prisma.runInTransaction(async (tx) => {
        const record = await this.filesRepository.create(
          {
            uploadedById: actor.id,
            organizationId: dto.organizationId,
            originalName: safeOriginalName,
            storageKey,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            checksum,
            isPublic: dto.isPublic ?? false,
          },
          tx,
        );

        await this.auditLogsService.record({
          actorId: actor.id,
          organizationId: dto.organizationId ?? null,
          action: 'file.upload',
          resource: 'files',
          resourceId: record.id,
          metadata: { mimeType: record.mimeType, sizeBytes: record.sizeBytes },
          tx,
        });

        return record;
      });

      return this.toResponseDto(created);
    } catch (error) {
      await fs.unlink(targetPath).catch(() => undefined);
      throw error;
    }
  }

  async findAllFiles(
    query: FileQueryDto,
    actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<FileResponseDto>> {
    const scopedUserId = this.isPlatformAdmin(actor) ? undefined : actor.id;
    const { items, total } = await this.filesRepository.findMany(query, scopedUserId);
    return {
      items: items.map((item) => this.toResponseDto(item)),
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async findFileById(id: string, actor: AuthenticatedUser): Promise<FileResponseDto> {
    const file = await this.filesRepository.findUnique(id);
    if (!file) {
      throw new NotFoundException('File not found');
    }

    this.ensureCanRead(file, actor);
    return this.toResponseDto(file);
  }

  async downloadFile(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<{ stream: StreamableFile; file: FileResponseDto }> {
    const file = await this.filesRepository.findUnique(id);
    if (!file) {
      throw new NotFoundException('File not found');
    }

    this.ensureCanRead(file, actor);

    const filePath = this.resolveSafeStoragePath(file.storageKey);
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('Stored file content is unavailable');
    }

    const stream = new StreamableFile(createReadStream(filePath), {
      type: file.mimeType,
      disposition: `attachment; filename="${file.originalName}"`,
    });

    return { stream, file: this.toResponseDto(file) };
  }

  async deleteFile(id: string, actor: AuthenticatedUser): Promise<{ id: string }> {
    const file = await this.filesRepository.findUnique(id);
    if (!file) {
      throw new NotFoundException('File not found');
    }

    if (!this.isPlatformAdmin(actor) && file.uploadedById !== actor.id) {
      throw new ForbiddenException('Only the file owner or admin can delete this file');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await this.filesRepository.softDelete(id, tx);
      await this.auditLogsService.record({
        actorId: actor.id,
        organizationId: file.organizationId,
        action: 'file.delete',
        resource: 'files',
        resourceId: id,
        tx,
      });
    });

    const filePath = this.resolveSafeStoragePath(file.storageKey);
    await fs.unlink(filePath).catch(() => undefined);

    return { id };
  }

  private resolveSafeStoragePath(storageKey: string): string {
    const safeKey = path.basename(storageKey);
    const resolved = path.resolve(this.uploadDir, safeKey);
    if (!resolved.startsWith(this.uploadDir + path.sep)) {
      throw new BadRequestException('Invalid storage path');
    }
    return resolved;
  }

  private isPlatformAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.includes(RoleName.SUPER_ADMIN) || actor.roles.includes(RoleName.ADMIN);
  }

  private ensureCanRead(file: StoredFileRecord, actor: AuthenticatedUser): void {
    if (file.isPublic || this.isPlatformAdmin(actor) || file.uploadedById === actor.id) {
      return;
    }
    throw new ForbiddenException('You do not have permission to access this file');
  }

  private toResponseDto(record: StoredFileRecord): FileResponseDto {
    return {
      id: record.id,
      uploadedById: record.uploadedById,
      organizationId: record.organizationId,
      originalName: record.originalName,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      checksum: record.checksum,
      isPublic: record.isPublic,
      createdAt: record.createdAt,
    };
  }
}
