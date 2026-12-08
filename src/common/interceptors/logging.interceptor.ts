import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Response } from 'express';
import { Observable, tap } from 'rxjs';
import { RequestWithContext } from '../types/request-with-context.type';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    const response = http.getResponse<Response>();
    const startTime = Date.now();

    const { method, originalUrl, correlationId } = request;
    const actorId = request.user?.id ?? 'anonymous';

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - startTime;
          this.logger.log(
            JSON.stringify({
              correlationId,
              method,
              path: originalUrl,
              statusCode: response.statusCode,
              durationMs,
              actorId,
            }),
          );
        },
        error: () => {
          const durationMs = Date.now() - startTime;
          this.logger.warn(
            JSON.stringify({
              correlationId,
              method,
              path: originalUrl,
              durationMs,
              actorId,
              outcome: 'error',
            }),
          );
        },
      }),
    );
  }
}
