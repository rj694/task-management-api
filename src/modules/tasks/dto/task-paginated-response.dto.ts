import { ApiProperty } from '@nestjs/swagger';
import { PaginatedResponseDto } from '@common/dto/cursor-pagination.dto';
import { TaskResponseDto } from './task-response.dto';

/**
 * DTO for paginated task responses
 *
 * Wraps an array of tasks with pagination metadata.
 * Supports both cursor-based and offset-based pagination.
 */
export class TaskPaginatedResponseDto extends PaginatedResponseDto<TaskResponseDto> {
  @ApiProperty({
    description: 'Array of tasks',
    type: [TaskResponseDto],
  })
  declare items: TaskResponseDto[];

  constructor(
    items: TaskResponseDto[],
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
    super(items, metadata);
  }

  @ApiProperty({
    description: 'Applied filters summary',
    type: 'object',
    additionalProperties: true,
    example: {
      status: ['TODO', 'IN_PROGRESS'],
      priority: ['HIGH'],
      assigneeId: 'user-id',
      search: 'bug fix',
    },
  })
  appliedFilters?: Record<string, unknown>;

  @ApiProperty({
    description: 'Pagination type being used',
    enum: ['cursor', 'offset'],
    example: 'cursor',
  })
  paginationType!: 'cursor' | 'offset';

  /**
   * Create task paginated response for cursor-based pagination
   */
  static createCursorPaginated(
    items: TaskResponseDto[],
    limit: number,
    hasMore: boolean,
    nextCursor?: string,
    previousCursor?: string,
    totalCount?: number,
  ): TaskPaginatedResponseDto {
    const response = new TaskPaginatedResponseDto(items, {
      hasNextPage: hasMore,
      hasPreviousPage: !!previousCursor,
      nextCursor,
      previousCursor,
      limit,
      totalCount,
    });
    response.paginationType = 'cursor';
    return response;
  }

  /**
   * Create task paginated response for offset-based pagination
   */
  static createOffsetPaginated(
    items: TaskResponseDto[],
    page: number,
    limit: number,
    totalCount: number,
  ): TaskPaginatedResponseDto {
    const totalPages = Math.ceil(totalCount / limit);
    const response = new TaskPaginatedResponseDto(items, {
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
      currentPage: page,
      totalPages,
      limit,
      totalCount,
    });
    response.paginationType = 'offset';
    return response;
  }

  /**
   * Create a task paginated response for cursor-based pagination with filters
   */
  static createWithCursorAndFilters<T extends TaskResponseDto>(
    tasks: T[],
    limit: number,
    hasMore: boolean,
    nextCursor?: string,
    previousCursor?: string,
    totalCount?: number,
    appliedFilters?: Record<string, unknown>,
  ): TaskPaginatedResponseDto {
    const response = PaginatedResponseDto.fromCursorPagination(
      tasks,
      limit,
      hasMore,
      nextCursor,
      previousCursor,
      totalCount,
    );

    return Object.assign(
      new TaskPaginatedResponseDto([], {
        hasNextPage: false,
        hasPreviousPage: false,
        limit: 0,
      }),
      response,
      {
        appliedFilters,
        paginationType: 'cursor' as const,
      },
    );
  }

  /**
   * Create a task paginated response for offset-based pagination with filters
   */
  static createWithOffsetAndFilters<T extends TaskResponseDto>(
    tasks: T[],
    page: number,
    limit: number,
    totalCount: number,
    appliedFilters?: Record<string, unknown>,
  ): TaskPaginatedResponseDto {
    const response = PaginatedResponseDto.fromOffsetPagination(
      tasks,
      page,
      limit,
      totalCount,
    );

    return Object.assign(
      new TaskPaginatedResponseDto([], {
        hasNextPage: false,
        hasPreviousPage: false,
        limit: 0,
      }),
      response,
      {
        appliedFilters,
        paginationType: 'offset' as const,
      },
    );
  }

  /**
   * Create an empty paginated response
   */
  static empty(
    paginationType: 'cursor' | 'offset' = 'offset',
    appliedFilters?: Record<string, unknown>,
  ): TaskPaginatedResponseDto {
    const response = new TaskPaginatedResponseDto([], {
      hasNextPage: false,
      hasPreviousPage: false,
      limit: 20,
    });
    response.appliedFilters = appliedFilters;
    response.paginationType = paginationType;
    return response;
  }

  /**
   * Get summary of pagination state
   */
  getPaginationSummary(): {
    type: 'cursor' | 'offset';
    totalItems: number;
    currentPageItems: number;
    hasMore: boolean;
    hasLess: boolean;
  } {
    return {
      type: this.paginationType,
      totalItems: this.metadata.totalCount ?? this.items.length,
      currentPageItems: this.items.length,
      hasMore: this.metadata.hasNextPage,
      hasLess: this.metadata.hasPreviousPage,
    };
  }

  /**
   * Check if this is an empty result set
   */
  isEmpty(): boolean {
    return this.items.length === 0;
  }

  /**
   * Get the cursor for the first item in the result set
   */
  getFirstCursor(): string | undefined {
    return this.metadata.previousCursor;
  }

  /**
   * Get the cursor for the last item in the result set
   */
  getLastCursor(): string | undefined {
    return this.metadata.nextCursor;
  }

  /**
   * Get the current page number (offset pagination only)
   */
  getCurrentPage(): number | undefined {
    return this.metadata.currentPage;
  }

  /**
   * Get the total number of pages (offset pagination only)
   */
  getTotalPages(): number | undefined {
    return this.metadata.totalPages;
  }

  /**
   * Check if we're on the first page
   */
  isFirstPage(): boolean {
    if (this.paginationType === 'offset') {
      return this.metadata.currentPage === 1;
    }
    return !this.metadata.hasPreviousPage;
  }

  /**
   * Check if we're on the last page
   */
  isLastPage(): boolean {
    return !this.metadata.hasNextPage;
  }
}
