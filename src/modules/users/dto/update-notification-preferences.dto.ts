import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { NotificationFrequency } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';

/**
 * Default notification preference values matching Prisma schema defaults
 */
const NOTIFICATION_DEFAULTS = {
  emailNotificationsEnabled: true,
  notificationFrequency: NotificationFrequency.DAILY,
  reminderHoursBefore: 24,
  dailySummaryTime: '09:00',
  instantTaskAssigned: true,
  instantTaskCompleted: false,
  instantProjectInvitation: true,
  instantTaskComment: true,
} as const;

/**
 * DTO for updating user notification preferences
 */
export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional({
    description: 'Enable or disable email notifications',
    example: true,
  })
  @IsOptional()
  @IsBoolean({
    message: VALIDATION_MESSAGES.FIELD.BOOLEAN('emailNotificationsEnabled'),
  })
  emailNotificationsEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Frequency of notification summaries',
    enum: NotificationFrequency,
    example: NotificationFrequency.DAILY,
  })
  @IsOptional()
  @IsEnum(NotificationFrequency, {
    message: ENTITY_VALIDATION_MESSAGES.NOTIFICATION.FREQUENCY,
  })
  notificationFrequency?: NotificationFrequency;

  @ApiPropertyOptional({
    description: 'Hours before task due date to send reminder (1-168)',
    example: 24,
    minimum: 1,
    maximum: 168,
  })
  @IsOptional()
  @IsInt({ message: VALIDATION_MESSAGES.FIELD.INTEGER('reminderHoursBefore') })
  @Min(1, { message: VALIDATION_MESSAGES.FIELD.MIN('reminderHoursBefore', 1) })
  @Max(168, {
    message: VALIDATION_MESSAGES.FIELD.MAX('reminderHoursBefore', 168),
  })
  reminderHoursBefore?: number;

  @ApiPropertyOptional({
    description: 'Time to send daily summary (HH:mm format)',
    example: '09:00',
    pattern: '^([01]\\d|2[0-3]):([0-5]\\d)$',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('dailySummaryTime') })
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'Daily summary time must be in HH:mm format',
  })
  dailySummaryTime?: string;

  @ApiPropertyOptional({
    description: 'Receive instant notification when assigned a task',
    example: true,
  })
  @IsOptional()
  @IsBoolean({
    message: VALIDATION_MESSAGES.FIELD.BOOLEAN('instantTaskAssigned'),
  })
  instantTaskAssigned?: boolean;

  @ApiPropertyOptional({
    description: 'Receive instant notification when a task is completed',
    example: false,
  })
  @IsOptional()
  @IsBoolean({
    message: VALIDATION_MESSAGES.FIELD.BOOLEAN('instantTaskCompleted'),
  })
  instantTaskCompleted?: boolean;

  @ApiPropertyOptional({
    description: 'Receive instant notification for project invitations',
    example: true,
  })
  @IsOptional()
  @IsBoolean({
    message: VALIDATION_MESSAGES.FIELD.BOOLEAN('instantProjectInvitation'),
  })
  instantProjectInvitation?: boolean;

  @ApiPropertyOptional({
    description: 'Receive instant notification for task comments',
    example: true,
  })
  @IsOptional()
  @IsBoolean({
    message: VALIDATION_MESSAGES.FIELD.BOOLEAN('instantTaskComment'),
  })
  instantTaskComment?: boolean;
}

/**
 * Response DTO for notification preferences
 */
export class NotificationPreferencesResponseDto {
  @Expose()
  @ApiProperty({
    description: 'Email notifications enabled status',
    example: true,
  })
  emailNotificationsEnabled: boolean;

  @Expose()
  @ApiProperty({
    description: 'Notification frequency setting',
    enum: NotificationFrequency,
    example: NotificationFrequency.DAILY,
  })
  notificationFrequency: NotificationFrequency;

  @Expose()
  @ApiProperty({
    description: 'Hours before task due date to send reminder',
    example: 24,
  })
  reminderHoursBefore: number;

  @Expose()
  @ApiProperty({
    description: 'Time to send daily summary',
    example: '09:00',
  })
  dailySummaryTime: string;

  @Expose()
  @ApiProperty({
    description: 'Instant notification settings',
    example: {
      taskAssigned: true,
      taskCompleted: false,
      projectInvitation: true,
      taskComment: true,
    },
  })
  instantNotifications: {
    taskAssigned: boolean;
    taskCompleted: boolean;
    projectInvitation: boolean;
    taskComment: boolean;
  };

  @Expose()
  @ApiProperty({
    description: 'Last updated timestamp',
    example: '2024-01-01T00:00:00Z',
  })
  updatedAt: Date;

  constructor(user: {
    email_notifications_enabled?: boolean | null;
    notification_frequency?: NotificationFrequency | null;
    reminder_hours_before?: number | null;
    daily_summary_time?: string | null;
    instant_task_assigned?: boolean | null;
    instant_task_completed?: boolean | null;
    instant_project_invitation?: boolean | null;
    instant_task_comment?: boolean | null;
    updated_at?: Date | null;
  }) {
    // Use nullish coalescing to provide defaults for null/undefined values
    this.emailNotificationsEnabled =
      user.email_notifications_enabled ??
      NOTIFICATION_DEFAULTS.emailNotificationsEnabled;
    this.notificationFrequency =
      user.notification_frequency ??
      NOTIFICATION_DEFAULTS.notificationFrequency;
    this.reminderHoursBefore =
      user.reminder_hours_before ?? NOTIFICATION_DEFAULTS.reminderHoursBefore;
    this.dailySummaryTime =
      user.daily_summary_time ?? NOTIFICATION_DEFAULTS.dailySummaryTime;
    this.instantNotifications = {
      taskAssigned:
        user.instant_task_assigned ?? NOTIFICATION_DEFAULTS.instantTaskAssigned,
      taskCompleted:
        user.instant_task_completed ??
        NOTIFICATION_DEFAULTS.instantTaskCompleted,
      projectInvitation:
        user.instant_project_invitation ??
        NOTIFICATION_DEFAULTS.instantProjectInvitation,
      taskComment:
        user.instant_task_comment ?? NOTIFICATION_DEFAULTS.instantTaskComment,
    };
    this.updatedAt = user.updated_at ?? new Date();
  }
}
