import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { PermissionName } from '../../common/enums/permission.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PaginatedResponse } from '../../shared/pagination/pagination.util';
import { FileQueryDto } from './dto/file-query.dto';
import { FileResponseDto } from './dto/file-response.dto';
import { UploadFileDto } from './dto/upload-file.dto';
import { FilesService } from './files.service';

@ApiTags('Files')
@ApiBearerAuth('JWT-auth')
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post()
  @Permissions(PermissionName.FILES_UPLOAD)
  @Throttle({ medium: { limit: 20, ttl: 60000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ResponseMessage('File uploaded successfully')
  @ApiOperation({ summary: 'Upload a file and store metadata' })
  @ApiResponse({ status: 201, type: FileResponseDto })
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadFileDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<FileResponseDto> {
    return this.filesService.uploadFile(file, dto, actor);
  }

  @Get()
  @Permissions(PermissionName.FILES_READ)
  @ResponseMessage('Files retrieved successfully')
  @ApiOperation({ summary: 'List accessible files with pagination' })
  async findAll(
    @Query() query: FileQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<FileResponseDto>> {
    return this.filesService.findAllFiles(query, actor);
  }

  @Get(':id')
  @Permissions(PermissionName.FILES_READ)
  @ResponseMessage('File metadata retrieved successfully')
  @ApiOperation({ summary: 'Get file metadata by ID' })
  @ApiResponse({ status: 200, type: FileResponseDto })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<FileResponseDto> {
    return this.filesService.findFileById(id, actor);
  }

  @Get(':id/download')
  @Permissions(PermissionName.FILES_READ)
  @ApiOperation({ summary: 'Download a file by ID' })
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<StreamableFile> {
    const result = await this.filesService.downloadFile(id, actor);
    return result.stream;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Permissions(PermissionName.FILES_DELETE)
  @ResponseMessage('File deleted successfully')
  @ApiOperation({ summary: 'Soft-delete a file and remove stored object' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ id: string }> {
    return this.filesService.deleteFile(id, actor);
  }
}
