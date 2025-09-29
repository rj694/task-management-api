import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RecurrenceType, Priority } from '@prisma/client';
import { Exclude, Expose, Type, Transform } from 'class-transformer';

/**
 * User information in recurring task response
 */
@Exclude()
export class RecurringTaskUserDto {
  @Expose()
  @ApiProperty({
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id!: string;

  @Expose()
  @ApiProperty({
    description: 'User email',
    example: 'user@example.com',
  })
  email!: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'Username',
    example: 'johndoe',
  })
  username?: string | null;

  @Transform(({ obj }) => obj.first_name)
  @Expose()
  @ApiPropertyOptional({
    description: 'First name (transformed from first_name in database)',
    example: 'John',
  })
  firstName?: string | null;

  @Transform(({ obj }) => obj.last_name)
  @Expose()
  @ApiPropertyOptional({
    description: 'Last name (transformed from last_name in database)',
    example: 'Doe',
  })
  lastName?: string | null;
}

/**
 * Response DTO for recurring task patterns
 */
@Exclude()
export class RecurringTaskResponseDto {
  @Expose()
  @ApiProperty({
    description: 'Recurring pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id!: string;

  @Expose()
  @ApiProperty({
    description: 'Pattern name',
    example: 'Weekly Team Standup',
  })
  name!: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'Pattern description',
    example: 'Weekly team synchronisation meeting',
  })
  description?: string | null;

  @Expose()
  @ApiProperty({
    description: 'Task title template',
    example: 'Team Standup - {{date}}',
  })
  title!: string;

  @Transform(({ obj }) => obj.task_description)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Task description template (transformed from task_description in database)',
    example: 'Review progress and plan for the week',
  })
  taskDescription?: string | null;

  @Expose()
  @ApiProperty({
    description: 'Priority for generated tasks',
    enum: Priority,
    example: Priority.MEDIUM,
  })
  priority!: Priority;

  @Transform(({ obj }) => obj.estimated_hours)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Estimated hours (transformed from estimated_hours in database)',
    example: 2,
  })
  estimatedHours?: number | null;

  @Expose()
  @ApiPropertyOptional({
    description: 'Tags for generated tasks',
    type: [String],
    example: ['meeting', 'weekly'],
  })
  tags?: string[] | null;

  @Transform(({ obj }) => obj.recurrence_type)
  @Expose()
  @ApiProperty({
    description:
      'Recurrence type (transformed from recurrence_type in database)',
    enum: RecurrenceType,
    example: RecurrenceType.WEEKLY,
  })
  recurrenceType!: RecurrenceType;

  @Transform(({ obj }) => obj.interval_value)
  @Expose()
  @ApiProperty({
    description: 'Interval value (transformed from interval_value in database)',
    example: 1,
  })
  intervalValue!: number;

  @Transform(({ obj }) => obj.days_of_week)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Days of week for WEEKLY recurrence (transformed from days_of_week in database)',
    type: [Number],
    example: [1, 3, 5],
  })
  daysOfWeek?: number[] | null;

  @Transform(({ obj }) => obj.day_of_month)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Day of month for MONTHLY recurrence (transformed from day_of_month in database)',
    example: 15,
  })
  dayOfMonth?: number | null;

  @Transform(({ obj }) => obj.time_of_day)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Time of day for generation (transformed from time_of_day in database)',
    example: '09:00',
  })
  timeOfDay?: string | null;

  @Transform(({ obj }) => obj.starts_at)
  @Expose()
  @ApiProperty({
    description: 'Pattern start date (transformed from starts_at in database)',
    example: '2024-01-01T00:00:00Z',
  })
  startsAt!: Date;

  @Transform(({ obj }) => obj.ends_at)
  @Expose()
  @ApiPropertyOptional({
    description: 'Pattern end date (transformed from ends_at in database)',
    example: '2024-12-31T23:59:59Z',
  })
  endsAt?: Date | null;

  @Transform(({ obj }) => obj.max_occurrences)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Maximum occurrences (transformed from max_occurrences in database)',
    example: 52,
  })
  maxOccurrences?: number | null;

  @Transform(({ obj }) => obj.auto_assign)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Auto-assign to user (transformed from auto_assign in database)',
    example: true,
  })
  autoAssign!: boolean;

  @Transform(({ obj }) => obj.days_until_due)
  @Expose()
  @ApiPropertyOptional({
    description: 'Days until due (transformed from days_until_due in database)',
    example: 7,
  })
  daysUntilDue?: number | null;

  @Transform(({ obj }) => obj.is_active)
  @Expose()
  @ApiProperty({
    description: 'Pattern is active (transformed from is_active in database)',
    example: true,
  })
  isActive!: boolean;

  @Transform(({ obj }) => obj.is_paused)
  @Expose()
  @ApiProperty({
    description: 'Pattern is paused (transformed from is_paused in database)',
    example: false,
  })
  isPaused!: boolean;

  @Transform(({ obj }) => obj.total_generated)
  @Expose()
  @ApiProperty({
    description:
      'Total tasks generated (transformed from total_generated in database)',
    example: 10,
  })
  totalGenerated!: number;

  @Transform(({ obj }) => obj.last_generated_at)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Last generation timestamp (transformed from last_generated_at in database)',
    example: '2024-01-15T09:00:00Z',
  })
  lastGeneratedAt?: Date | null;

  @Transform(({ obj }) => obj.next_generation)
  @Expose()
  @ApiPropertyOptional({
    description:
      'Next scheduled generation (transformed from next_generation in database)',
    example: '2024-01-22T09:00:00Z',
  })
  nextGeneration?: Date | null;

  @Transform(({ obj }) => obj.project_id)
  @Expose()
  @ApiProperty({
    description: 'Project ID (transformed from project_id in database)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  projectId!: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'Assigned user',
    type: RecurringTaskUserDto,
  })
  @Type(() => RecurringTaskUserDto)
  assignee?: RecurringTaskUserDto | null;

  @Transform(({ obj }) => obj.created_by)
  @Expose()
  @ApiProperty({
    description: 'Pattern creator (transformed from created_by in database)',
    type: RecurringTaskUserDto,
  })
  @Type(() => RecurringTaskUserDto)
  createdBy!: RecurringTaskUserDto;

  @Transform(({ obj }) => obj.created_at)
  @Expose()
  @ApiProperty({
    description: 'Creation timestamp (transformed from created_at in database)',
    example: '2024-01-01T00:00:00Z',
  })
  createdAt!: Date;

  @Transform(({ obj }) => obj.updated_at)
  @Expose()
  @ApiProperty({
    description:
      'Last update timestamp (transformed from updated_at in database)',
    example: '2024-01-01T00:00:00Z',
  })
  updatedAt!: Date;
}
