import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface MappedDatabaseError {
  statusCode: number;
  message: string;
}

export function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): MappedDatabaseError {
  switch (error.code) {
    case 'P2002':
      return {
        statusCode: HttpStatus.CONFLICT,
        message: 'A record with the provided unique value already exists',
      };
    case 'P2025':
      return {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Requested record was not found',
      };
    case 'P2003':
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Referenced related resource does not exist',
      };
    case 'P2014':
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Operation violates a required data relationship',
      };
    default:
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Database operation failed',
      };
  }
}
