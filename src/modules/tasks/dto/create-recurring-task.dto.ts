import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  IsBoolean,
  IsUUID,
  IsArray,
  IsDateString,
  Min,
  Max,
  MaxLength,
  Matches,
  ValidateIf,
  IsNotEmpty,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { RecurrenceType, Priority } from '@prisma/client';
import { ENTITY_VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';

/**
 * DTO for creating a recurring task pattern
 *
 * Handles validation for different recurrence types with appropriate
 * conditional validation based on the selected type.
 */
export class CreateRecurringTaskDto {
  @ApiProperty({
    description:
      'Name of the recurring task pattern. NOTE: Use "name", not "title" for the pattern name',
    example: 'Weekly Team Standup',
    maxLength: 255,
    examples: {
      weekly: {
        value: 'Weekly Team Meeting',
        summary: 'Weekly recurring pattern',
      },
      daily: { value: 'Daily Standup', summary: 'Daily recurring pattern' },
    },
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional({
    description: 'Description of the recurring pattern',
    example: 'Weekly team synchronisation meeting every Monday',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'Template for task titles',
    example: 'Team Standup - {{date}}',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional({
    description: 'Template for task descriptions',
    example: 'Review progress and plan for the week',
  })
  @IsOptional()
  @IsString()
  taskDescription?: string;

  @ApiPropertyOptional({
    description: 'Priority level for generated tasks (case-insensitive)',
    enum: Priority,
    default: Priority.MEDIUM,
    example: Priority.MEDIUM,
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
  priority?: Priority = Priority.MEDIUM;

  @ApiPropertyOptional({
    description: 'Estimated hours for task completion',
    example: 2,
    minimum: 1,
    maximum: 999,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  @Type(() => Number)
  estimatedHours?: number;

  @ApiPropertyOptional({
    description: 'Tags to apply to generated tasks',
    example: ['meeting', 'weekly'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiProperty({
    description:
      'Type of recurrence pattern. NOTE: Use "recurrenceType", not "frequency"',
    enum: RecurrenceType,
    example: RecurrenceType.WEEKLY,
    examples: {
      daily: { value: 'DAILY', summary: 'Recurs every day' },
      weekly: {
        value: 'WEEKLY',
        summary: 'Recurs on specific days of the week',
      },
      monthly: {
        value: 'MONTHLY',
        summary: 'Recurs on specific day of the month',
      },
    },
  })
  @IsEnum(RecurrenceType)
  recurrenceType!: RecurrenceType;

  @ApiPropertyOptional({
    description: 'Interval value (e.g., every 2 days, every 3 weeks)',
    example: 1,
    default: 1,
    minimum: 1,
    maximum: 365,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  @Type(() => Number)
  intervalValue?: number = 1;

  @ApiPropertyOptional({
    description: 'Days of week for WEEKLY recurrence (0=Sunday, 6=Saturday)',
    example: [1, 3, 5],
    type: [Number],
  })
  @ValidateIf(
    (o: CreateRecurringTaskDto) => o.recurrenceType === RecurrenceType.WEEKLY,
  )
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  @Type(() => Number)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? (value as number[]) : [value as number],
  )
  daysOfWeek?: number[];

  @ApiPropertyOptional({
    description: 'Day of month for MONTHLY recurrence (1-31)',
    example: 15,
    minimum: 1,
    maximum: 31,
  })
  @ValidateIf(
    (o: CreateRecurringTaskDto) => o.recurrenceType === RecurrenceType.MONTHLY,
  )
  @IsInt()
  @Min(1)
  @Max(31)
  @Type(() => Number)
  dayOfMonth?: number;

  @ApiPropertyOptional({
    description: 'Time of day for task generation (HH:mm format)',
    example: '09:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'Time must be in HH:mm format',
  })
  timeOfDay?: string;

  @ApiProperty({
    description:
      'Start date for the recurring pattern. NOTE: Use "startsAt", not "startDate"',
    example: '2024-01-01T00:00:00Z',
    examples: {
      immediate: {
        value: '2024-01-01T00:00:00Z',
        summary: 'Start immediately',
      },
      future: { value: '2024-06-01T09:00:00Z', summary: 'Start in the future' },
    },
  })
  @IsDateString()
  startsAt!: string;

  @ApiPropertyOptional({
    description: 'End date for the recurring pattern',
    example: '2024-12-31T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiPropertyOptional({
    description: 'Maximum number of occurrences',
    example: 52,
    minimum: 1,
    maximum: 9999,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9999)
  @Type(() => Number)
  maxOccurrences?: number;

  @ApiPropertyOptional({
    description: 'User ID to assign generated tasks to',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Automatically assign tasks to the specified user',
    default: false,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  autoAssign?: boolean = false;

  @ApiPropertyOptional({
    description: 'Days from creation until task is due',
    example: 7,
    minimum: 0,
    maximum: 365,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  @Type(() => Number)
  daysUntilDue?: number;

  @ApiPropertyOptional({
    description: 'Whether the pattern is active',
    default: true,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
