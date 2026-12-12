import {
  BadRequestException,
  ConflictException,
  HttpException,
  UnprocessableEntityException,
} from '@nestjs/common';

export interface PgErrorLike {
  code: string;
  constraint?: string;
  detail?: string;
  message?: string;
}

export function isPgError(err: unknown): err is PgErrorLike {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

export function mapPgError(
  err: unknown,
  messages?: {
    unique?: string;
    foreignKey?: string;
    check?: string;
  },
): HttpException | null {
  if (!isPgError(err)) {
    return null;
  }

  switch (err.code) {
    case '23505':
      return new ConflictException(
        messages?.unique ?? 'A record with this unique value already exists.',
      );
    case '23503':
      return new ConflictException(
        messages?.foreignKey ??
          'Operation violates a referential integrity constraint.',
      );
    case '23514':
      if (err.constraint?.includes('current_stock')) {
        return new UnprocessableEntityException(
          'Insufficient stock: cannot deduct more than available',
        );
      }
      return new BadRequestException(
        messages?.check ?? 'Input violates a database check constraint.',
      );
    case '22P02':
      return new BadRequestException('Invalid parameter format.');
    default:
      return null;
  }
}
