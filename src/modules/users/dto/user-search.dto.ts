import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsInt,
  Min,
  Max,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Data Transfer Object for searching and filtering users
 *
 * Supports searching by email or username with cursor-based pagination
 * for better performance with large datasets. Follows the pagination
 * pattern established in the project requirements.
 */
export class UserSearchDto {
  @ApiPropertyOptional({
    description: 'Search query to match against email or username',
    example: 'john',
    minLength: 2,
    maxLength: 100,
  })
  @IsOptional()
  @IsString({ message: 'Search query must be a string' })
  @MinLength(2, { message: 'Search query must be at least 2 characters long' })
  @MaxLength(100, { message: 'Search query must not exceed 100 characters' })
  q?: string;

  @ApiPropertyOptional({
    description: 'Number of users to return (1-50)',
    example: 20,
    minimum: 1,
    maximum: 50,
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer' })
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(50, { message: 'Limit must not exceed 50' })
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Cursor for pagination (user ID to start from)',
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  })
  @IsOptional()
  @IsString({ message: 'Cursor must be a string' })
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Sort order for results',
    example: 'asc',
    enum: ['asc', 'desc'],
    default: 'asc',
  })
  @IsOptional()
  @IsString({ message: 'Sort order must be a string' })
  sort?: 'asc' | 'desc' = 'asc';
}
