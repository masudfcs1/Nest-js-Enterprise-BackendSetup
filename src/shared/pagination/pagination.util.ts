import { PaginationMeta } from '../../common/interfaces/api-response.interface';

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export function calculateSkip(page: number, limit: number): number {
  return (page - 1) * limit;
}

export function buildPaginationMeta(total: number, page: number, limit: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

export function resolveSortField<T extends string>(
  requested: string | undefined,
  allowedFields: readonly T[],
  fallback: T,
): T {
  if (requested && (allowedFields as readonly string[]).includes(requested)) {
    return requested as T;
  }
  return fallback;
}
