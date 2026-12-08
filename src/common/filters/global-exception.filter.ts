import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { ApiErrorResponse, ValidationErrorDetail } from '../interfaces/api-response.interface';
import { RequestWithContext } from '../types/request-with-context.type';
import { mapPrismaError } from '../../shared/database/prisma-error.util';

interface HttpExceptionObjectResponse {
  message?: string | string[];
  errors?: ValidationErrorDetail[];
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithContext>();

    const { statusCode, message, errors } = this.resolveError(exception, request);

    const payload: ApiErrorResponse = {
      success: false,
      message,
      statusCode,
      ...(errors && errors.length > 0 ? { errors } : {}),
      timestamp: new Date().toISOString(),
      path: request.originalUrl ?? request.url,
      ...(request.correlationId ? { correlationId: request.correlationId } : {}),
    };

    response.status(statusCode).json(payload);
  }

  private resolveError(
    exception: unknown,
    request: RequestWithContext,
  ): {
    statusCode: number;
    message: string;
    errors?: ValidationErrorDetail[];
  } {
    if (exception instanceof HttpException) {
      return this.handleHttpException(exception);
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      this.logger.error(
        `PrismaKnownRequestError [${exception.code}] on ${request.method} ${request.originalUrl}`,
        exception.stack,
      );
      return mapPrismaError(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      this.logger.error(
        `PrismaClientValidationError on ${request.method} ${request.originalUrl}`,
        exception.stack,
      );
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid query parameters',
      };
    }

    const errorMessage = exception instanceof Error ? exception.message : 'Unknown error';
    const stack = exception instanceof Error ? exception.stack : undefined;
    this.logger.error(
      `Unhandled exception on ${request.method} ${request.originalUrl}: ${errorMessage}`,
      stack,
    );

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    };
  }

  private handleHttpException(exception: HttpException): {
    statusCode: number;
    message: string;
    errors?: ValidationErrorDetail[];
  } {
    const statusCode = exception.getStatus();
    const rawResponse = exception.getResponse();

    if (typeof rawResponse === 'string') {
      return { statusCode, message: rawResponse };
    }

    if (typeof rawResponse === 'object' && rawResponse !== null) {
      const body = rawResponse as HttpExceptionObjectResponse;
      const message = Array.isArray(body.message)
        ? body.message.join(', ')
        : (body.message ?? exception.message);

      return {
        statusCode,
        message,
        ...(body.errors ? { errors: body.errors } : {}),
      };
    }

    return { statusCode, message: exception.message };
  }
}
