import {
  IsOptional,
  IsBoolean,
  IsEnum,
  IsUUID,
  IsString,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { RecurrenceType } from '@prisma/client';

/**
 * DTO for filtering recurring task patterns
 */
export class RecurringTaskFilterDto {
  @ApiPropertyOptional({
    description: 'Filter by active status',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by paused status',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isPaused?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by recurrence type',
    enum: RecurrenceType,
    example: RecurrenceType.WEEKLY,
  })
  @IsOptional()
  @IsEnum(RecurrenceType)
  recurrenceType?: RecurrenceType;

  @ApiPropertyOptional({
    description: 'Filter by assigned user',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Filter by creator',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID()
  createdById?: string;

  @ApiPropertyOptional({
    description: 'Search by name',
    example: 'standup',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Sort field',
    enum: ['name', 'created_at', 'next_generation', 'total_generated'],
    default: 'created_at',
    example: 'created_at',
  })
  @IsOptional()
  @IsString()
  sortBy?: 'name' | 'created_at' | 'next_generation' | 'total_generated' =
    'created_at';

  @ApiPropertyOptional({
    description: 'Sort order',
    enum: ['asc', 'desc'],
    default: 'desc',
    example: 'desc',
  })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({
    description: 'Page number for pagination',
    minimum: 1,
    default: 1,
    example: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    minimum: 1,
    maximum: 100,
    default: 20,
    example: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit?: number = 20;
}

/**
 * Response wrapper for paginated recurring task patterns
 */
export class RecurringTaskFilterResponseDto {
  @ApiPropertyOptional({
    description: 'List of recurring task patterns',
    type: 'array',
  })
  data!: unknown[];

  @ApiPropertyOptional({
    description: 'Total number of patterns',
    example: 100,
  })
  total!: number;

  @ApiPropertyOptional({
    description: 'Current page',
    example: 1,
  })
  page!: number;

  @ApiPropertyOptional({
    description: 'Items per page',
    example: 20,
  })
  limit!: number;

  @ApiPropertyOptional({
    description: 'Total pages',
    example: 5,
  })
  totalPages!: number;

  @ApiPropertyOptional({
    description: 'Has next page',
    example: true,
  })
  hasNext!: boolean;

  @ApiPropertyOptional({
    description: 'Has previous page',
    example: false,
  })
  hasPrev!: boolean;
}
