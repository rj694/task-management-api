/**
 * Cursor-based pagination options
 */
export interface CursorPaginationOptions {
  cursor?: string;
  limit: number;
  direction?: 'forward' | 'backward';
  includeTotalCount?: boolean;
}

/**
 * Offset-based pagination options
 */
export interface OffsetPaginationOptions {
  page: number;
  limit: number;
  includeTotalCount?: boolean;
}

/**
 * Combined pagination options supporting both cursor and offset
 */
export type PaginationOptions =
  | CursorPaginationOptions
  | OffsetPaginationOptions;

/**
 * Pagination metadata for responses
 */
export interface PaginationMetadata {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  totalCount?: number;
  currentPage?: number;
  totalPages?: number;
  nextCursor?: string;
  previousCursor?: string;
  limit: number;
}

/**
 * Paginated result wrapper
 */
export interface PaginatedResult<T> {
  items: T[];
  metadata: PaginationMetadata;
}

/**
 * Cursor metadata for internal use
 */
export interface CursorMetadata {
  id: string;
  timestamp?: Date;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * Type guard to check if pagination options are cursor-based
 */
export function isCursorPagination(
  options: PaginationOptions,
): options is CursorPaginationOptions {
  return 'cursor' in options || 'direction' in options;
}

/**
 * Type guard to check if pagination options are offset-based
 */
export function isOffsetPagination(
  options: PaginationOptions,
): options is OffsetPaginationOptions {
  return 'page' in options && !('cursor' in options);
}

/**
 * Pagination type enum
 */
export enum PaginationType {
  CURSOR = 'cursor',
  OFFSET = 'offset',
}

/**
 * Sort direction enum
 */
export enum SortDirection {
  ASC = 'asc',
  DESC = 'desc',
}
