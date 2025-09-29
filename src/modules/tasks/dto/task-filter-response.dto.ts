import { ApiProperty } from '@nestjs/swagger';
import { Expose, Transform, Type } from 'class-transformer';
import { TaskResponseDto } from './task-response.dto';
import type { TaskWithDetails } from '../services';

/**
 * Type definition for transformation source object
 */
interface TransformationSource {
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
  filters_applied: Record<string, unknown>;
}

/**
 * Pagination metadata for filtered results
 */
export class PaginationMetaDto {
  @ApiProperty({
    description: 'Current page number',
    example: 1,
  })
  @Expose()
  page!: number;

  @ApiProperty({
    description: 'Number of items per page',
    example: 20,
  })
  @Expose()
  limit!: number;

  @ApiProperty({
    description: 'Total number of items',
    example: 150,
  })
  @Expose()
  total!: number;

  @ApiProperty({
    description: 'Total number of pages',
    example: 8,
  })
  @Transform(({ obj }: { obj: TransformationSource }) => obj.total_pages)
  @Expose()
  totalPages!: number;

  @ApiProperty({
    description: 'Whether there is a next page',
    example: true,
  })
  @Transform(({ obj }: { obj: TransformationSource }) => obj.has_next)
  @Expose()
  hasNext!: boolean;

  @ApiProperty({
    description: 'Whether there is a previous page',
    example: false,
  })
  @Transform(({ obj }: { obj: TransformationSource }) => obj.has_previous)
  @Expose()
  hasPrevious!: boolean;
}

/**
 * Response DTO for filtered tasks with pagination
 */
export class TaskFilterResponseDto {
  @ApiProperty({
    description: 'Array of filtered tasks',
    type: [TaskResponseDto],
  })
  @Expose()
  @Type(() => TaskResponseDto)
  tasks!: TaskResponseDto[];

  @ApiProperty({
    description: 'Pagination metadata',
    type: PaginationMetaDto,
  })
  @Expose()
  @Type(() => PaginationMetaDto)
  meta!: PaginationMetaDto;

  @ApiProperty({
    description: 'Applied filters summary',
    example: {
      status: ['TODO', 'IN_PROGRESS'],
      priority: ['HIGH'],
      assigneeId: '550e8400-e29b-41d4-a716-446655440000',
      overdue: true,
    },
  })
  @Transform(({ obj }: { obj: TransformationSource }) => obj.filters_applied)
  @Expose()
  filtersApplied!: Record<string, unknown>;
}

/**
 * Internal service response interface (raw data before DTO transformation)
 * Used by the service layer to return data with database field names
 */
export interface TaskFilterServiceResponse {
  tasks: TaskWithDetails[];
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
    has_next: boolean;
    has_previous: boolean;
  };
  filters_applied: Record<string, unknown>;
}
