import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, PrismaTxClient } from '../../database/prisma/prisma.service';
import { calculateSkip, resolveSortField } from '../../shared/pagination/pagination.util';
import { FileQueryDto } from './dto/file-query.dto';

const FILE_SELECT = {
  id: true,
  uploadedById: true,
  organizationId: true,
  originalName: true,
  storageKey: true,
  mimeType: true,
  sizeBytes: true,
  checksum: true,
  isPublic: true,
  createdAt: true,
} satisfies Prisma.FileRecordSelect;

export type StoredFileRecord = Prisma.FileRecordGetPayload<{ select: typeof FILE_SELECT }>;

export interface CreateFileRecordInput {
  uploadedById: string;
  organizationId?: string | null;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  isPublic: boolean;
}

const ALLOWED_SORT_FIELDS = ['originalName', 'sizeBytes', 'mimeType', 'createdAt'] as const;

@Injectable()
export class FilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: PrismaTxClient): PrismaTxClient | PrismaService {
    return tx ?? this.prisma;
  }

  async create(input: CreateFileRecordInput, tx?: PrismaTxClient): Promise<StoredFileRecord> {
    return this.getClient(tx).fileRecord.create({
      data: {
        uploadedById: input.uploadedById,
        organizationId: input.organizationId ?? null,
        originalName: input.originalName,
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        checksum: input.checksum,
        isPublic: input.isPublic,
      },
      select: FILE_SELECT,
    });
  }

  async organizationMemberExists(organizationId: string, userId: string): Promise<boolean> {
    const count = await this.prisma.organization.count({
      where: {
        id: organizationId,
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    });
    return count > 0;
  }

  async findMany(
    query: FileQueryDto,
    scopedUserId?: string,
  ): Promise<{ items: StoredFileRecord[]; total: number }> {
    const where: Prisma.FileRecordWhereInput = {
      deletedAt: null,
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(scopedUserId
        ? {
            OR: [{ uploadedById: scopedUserId }, { isPublic: true }],
          }
        : {}),
      ...(query.search
        ? {
            originalName: { contains: query.search, mode: 'insensitive' },
          }
        : {}),
    };

    const sortField = resolveSortField(query.sortBy, ALLOWED_SORT_FIELDS, 'createdAt');
    const skip = calculateSkip(query.page, query.limit);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.fileRecord.findMany({
        where,
        select: FILE_SELECT,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
      }),
      this.prisma.fileRecord.count({ where }),
    ]);

    return { items, total };
  }

  async findUnique(id: string): Promise<StoredFileRecord | null> {
    return this.prisma.fileRecord.findFirst({
      where: { id, deletedAt: null },
      select: FILE_SELECT,
    });
  }

  async softDelete(id: string, tx?: PrismaTxClient): Promise<StoredFileRecord> {
    return this.getClient(tx).fileRecord.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: FILE_SELECT,
    });
  }
}
