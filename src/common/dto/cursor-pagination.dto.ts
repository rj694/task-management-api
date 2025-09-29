import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsEnum,
  ValidateIf,
  ValidationArguments,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationType } from '../interfaces/pagination.interface';

/**
 * Base DTO for cursor-based pagination parameters
 *
 * Supports both cursor and offset pagination with validation
 * to ensure only one type is used at a time.
 */
export class CursorPaginationDto {
  @ApiPropertyOptional({
    description: 'Cursor for pagination (base64 encoded)',
    example: 'eyJpZCI6IjEyMyIsInRpbWVzdGFtcCI6IjIwMjQtMDEtMDEifQ==',
  })
  @IsOptional()
  @IsString()
  @ValidateIf((o: CursorPaginationDto) => !o.page)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Page number for offset pagination',
    minimum: 1,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ValidateIf((o: CursorPaginationDto) => !o.cursor)
  page?: number;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Pagination type (auto-detected if not specified)',
    enum: PaginationType,
  })
  @IsOptional()
  @IsEnum(PaginationType)
  paginationType?: PaginationType;

  @ApiPropertyOptional({
    description: 'Include total count (may impact performance)',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  includeTotalCount?: boolean = false;

  /**
   * Get the effective pagination type
   */
  getEffectivePaginationType(): PaginationType {
    if (this.paginationType) {
      return this.paginationType;
    }
    return this.cursor ? PaginationType.CURSOR : PaginationType.OFFSET;
  }

  /**
   * Validate that only one pagination type is used
   */
  validate(): void {
    if (this.cursor && this.page) {
      throw new Error(
        'Cannot use both cursor and page pagination simultaneously',
      );
    }
  }
}

/**
 * Generic paginated response DTO
 *
 * Wraps items with pagination metadata for consistent API responses.
 */
export class PaginatedResponseDto<T> {
  @ApiProperty({
    description: 'Array of items',
    isArray: true,
  })
  items: T[];

  @ApiProperty({
    description: 'Pagination metadata',
    type: 'object',
    properties: {
      hasNextPage: { type: 'boolean' },
      hasPreviousPage: { type: 'boolean' },
      totalCount: { type: 'number', required: false },
      currentPage: { type: 'number', required: false },
      totalPages: { type: 'number', required: false },
      nextCursor: { type: 'string', required: false },
      previousCursor: { type: 'string', required: false },
      limit: { type: 'number' },
    },
  })
  metadata: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    totalCount?: number;
    currentPage?: number;
    totalPages?: number;
    nextCursor?: string;
    previousCursor?: string;
    limit: number;
  };

  constructor(
    items: T[],
    metadata: {
      hasNextPage: boolean;
      hasPreviousPage: boolean;
      totalCount?: number;
      currentPage?: number;
      totalPages?: number;
      nextCursor?: string;
      previousCursor?: string;
      limit: number;
    },
  ) {
    this.items = items;
    this.metadata = metadata;
  }

  /**
   * Create a paginated response for cursor-based pagination
   */
  static fromCursorPagination<T>(
    items: T[],
    limit: number,
    hasMore: boolean,
    nextCursor?: string,
    previousCursor?: string,
    totalCount?: number,
  ): PaginatedResponseDto<T> {
    return new PaginatedResponseDto(items, {
      hasNextPage: hasMore,
      hasPreviousPage: !!previousCursor,
      nextCursor,
      previousCursor,
      limit,
      totalCount,
    });
  }

  /**
   * Create a paginated response for offset-based pagination
   */
  static fromOffsetPagination<T>(
    items: T[],
    page: number,
    limit: number,
    totalCount: number,
  ): PaginatedResponseDto<T> {
    const totalPages = Math.ceil(totalCount / limit);
    return new PaginatedResponseDto(items, {
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
      currentPage: page,
      totalPages,
      limit,
      totalCount,
    });
  }
}
