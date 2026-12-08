import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, map } from 'rxjs';
import { RESPONSE_MESSAGE_KEY } from '../constants/metadata.constants';
import { ApiSuccessResponse, PaginationMeta } from '../interfaces/api-response.interface';

interface PaginatedPayload<T> {
  items: T[];
  meta: PaginationMeta;
  message?: string;
}

function isPaginatedPayload(value: unknown): value is PaginatedPayload<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    'meta' in value &&
    Array.isArray((value as PaginatedPayload<unknown>).items)
  );
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T> | StreamableFile
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T> | StreamableFile> {
    const customMessage = this.reflector.getAllAndOverride<string | undefined>(
      RESPONSE_MESSAGE_KEY,
      [context.getHandler(), context.getClass()],
    );

    return next.handle().pipe(
      map((payload) => {
        if (payload instanceof StreamableFile) {
          return payload;
        }

        if (isPaginatedPayload(payload)) {
          return {
            success: true as const,
            message: customMessage ?? payload.message ?? 'Request completed successfully',
            data: payload.items as unknown as T,
            meta: payload.meta,
          };
        }

        return {
          success: true as const,
          message: customMessage ?? 'Request completed successfully',
          data: payload,
        };
      }),
    );
  }
}
