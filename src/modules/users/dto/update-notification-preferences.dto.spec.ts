import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import {
  UpdateNotificationPreferencesDto,
  NotificationPreferencesResponseDto,
} from './update-notification-preferences.dto';
import { NotificationFrequency } from '@prisma/client';

describe('UpdateNotificationPreferencesDto', () => {
  /**
   * Helper function to validate DTO
   */
  async function validateDto(dto: object) {
    const transformed = plainToClass(UpdateNotificationPreferencesDto, dto);
    const errors = await validate(transformed);
    return { transformed, errors };
  }

  describe('emailNotificationsEnabled', () => {
    it('should accept true value', async () => {
      const { errors } = await validateDto({ emailNotificationsEnabled: true });
      expect(errors).toHaveLength(0);
    });

    it('should accept false value', async () => {
      const { errors } = await validateDto({
        emailNotificationsEnabled: false,
      });
      expect(errors).toHaveLength(0);
    });

    it('should reject non-boolean value', async () => {
      const { errors } = await validateDto({
        emailNotificationsEnabled: 'yes',
      });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isBoolean');
    });

    it('should accept empty DTO without this field', async () => {
      const { errors } = await validateDto({});
      expect(errors).toHaveLength(0);
    });
  });

  describe('notificationFrequency', () => {
    it('should accept INSTANT frequency', async () => {
      const { errors } = await validateDto({
        notificationFrequency: NotificationFrequency.INSTANT,
      });
      expect(errors).toHaveLength(0);
    });

    it('should accept DAILY frequency', async () => {
      const { errors } = await validateDto({
        notificationFrequency: NotificationFrequency.DAILY,
      });
      expect(errors).toHaveLength(0);
    });

    it('should accept WEEKLY frequency', async () => {
      const { errors } = await validateDto({
        notificationFrequency: NotificationFrequency.WEEKLY,
      });
      expect(errors).toHaveLength(0);
    });

    it('should accept NEVER frequency', async () => {
      const { errors } = await validateDto({
        notificationFrequency: NotificationFrequency.NEVER,
      });
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid frequency value', async () => {
      const { errors } = await validateDto({
        notificationFrequency: 'HOURLY',
      });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isEnum');
    });

    it('should reject non-string frequency', async () => {
      const { errors } = await validateDto({
        notificationFrequency: 123,
      });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isEnum');
    });
  });

  describe('reminderHoursBefore', () => {
    it('should accept valid hour value', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 24 });
      expect(errors).toHaveLength(0);
    });

    it('should accept minimum value of 1', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 1 });
      expect(errors).toHaveLength(0);
    });

    it('should accept maximum value of 168', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 168 });
      expect(errors).toHaveLength(0);
    });

    it('should reject value less than 1', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 0 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('min');
    });

    it('should reject value greater than 168', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 169 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('max');
    });

    it('should reject non-integer value', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: 24.5 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isInt');
    });

    it('should reject string value', async () => {
      const { errors } = await validateDto({ reminderHoursBefore: '24' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isInt');
    });
  });

  describe('dailySummaryTime', () => {
    it('should accept valid time format', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '09:00' });
      expect(errors).toHaveLength(0);
    });

    it('should accept midnight time', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '00:00' });
      expect(errors).toHaveLength(0);
    });

    it('should accept end of day time', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '23:59' });
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid hour', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '24:00' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('matches');
      expect(errors[0]!.constraints!.matches).toContain('HH:mm format');
    });

    it('should reject invalid minute', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '09:60' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('matches');
    });

    it('should reject invalid format without colon', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '0900' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('matches');
    });

    it('should reject non-string time', async () => {
      const { errors } = await validateDto({ dailySummaryTime: 900 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isString');
    });

    it('should reject time with seconds', async () => {
      const { errors } = await validateDto({ dailySummaryTime: '09:00:00' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('matches');
    });
  });

  describe('instant notification flags', () => {
    describe('instantTaskAssigned', () => {
      it('should accept true value', async () => {
        const { errors } = await validateDto({ instantTaskAssigned: true });
        expect(errors).toHaveLength(0);
      });

      it('should accept false value', async () => {
        const { errors } = await validateDto({ instantTaskAssigned: false });
        expect(errors).toHaveLength(0);
      });

      it('should reject non-boolean value', async () => {
        const { errors } = await validateDto({ instantTaskAssigned: 1 });
        expect(errors).toHaveLength(1);
        expect(errors[0]!.constraints).toHaveProperty('isBoolean');
      });
    });

    describe('instantTaskCompleted', () => {
      it('should accept boolean values', async () => {
        const { errors: errorsTrue } = await validateDto({
          instantTaskCompleted: true,
        });
        const { errors: errorsFalse } = await validateDto({
          instantTaskCompleted: false,
        });
        expect(errorsTrue).toHaveLength(0);
        expect(errorsFalse).toHaveLength(0);
      });

      it('should reject non-boolean value', async () => {
        const { errors } = await validateDto({ instantTaskCompleted: 'true' });
        expect(errors).toHaveLength(1);
        expect(errors[0]!.constraints).toHaveProperty('isBoolean');
      });
    });

    describe('instantProjectInvitation', () => {
      it('should accept boolean values', async () => {
        const { errors: errorsTrue } = await validateDto({
          instantProjectInvitation: true,
        });
        const { errors: errorsFalse } = await validateDto({
          instantProjectInvitation: false,
        });
        expect(errorsTrue).toHaveLength(0);
        expect(errorsFalse).toHaveLength(0);
      });

      it('should reject non-boolean value', async () => {
        const { errors } = await validateDto({
          instantProjectInvitation: 'yes',
        });
        expect(errors).toHaveLength(1);
        expect(errors[0]!.constraints).toHaveProperty('isBoolean');
      });
    });

    describe('instantTaskComment', () => {
      it('should accept boolean values', async () => {
        const { errors: errorsTrue } = await validateDto({
          instantTaskComment: true,
        });
        const { errors: errorsFalse } = await validateDto({
          instantTaskComment: false,
        });
        expect(errorsTrue).toHaveLength(0);
        expect(errorsFalse).toHaveLength(0);
      });

      it('should reject non-boolean value', async () => {
        const { errors } = await validateDto({ instantTaskComment: {} });
        expect(errors).toHaveLength(1);
        expect(errors[0]!.constraints).toHaveProperty('isBoolean');
      });
    });
  });

  describe('combined validations', () => {
    it('should accept valid complete DTO', async () => {
      const dto = {
        emailNotificationsEnabled: true,
        notificationFrequency: NotificationFrequency.DAILY,
        reminderHoursBefore: 48,
        dailySummaryTime: '08:30',
        instantTaskAssigned: true,
        instantTaskCompleted: false,
        instantProjectInvitation: true,
        instantTaskComment: true,
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(0);
    });

    it('should accept empty DTO (all fields optional)', async () => {
      const { errors } = await validateDto({});
      expect(errors).toHaveLength(0);
    });

    it('should accept partial update', async () => {
      const dto = {
        emailNotificationsEnabled: false,
        instantTaskAssigned: true,
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle multiple validation errors', async () => {
      const dto = {
        emailNotificationsEnabled: 'yes', // Should be boolean
        notificationFrequency: 'HOURLY', // Invalid enum
        reminderHoursBefore: 200, // Too large
        dailySummaryTime: '25:00', // Invalid time
        instantTaskAssigned: 1, // Should be boolean
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(5);
    });

    it('should validate realistic user preference update', async () => {
      const dto = {
        notificationFrequency: NotificationFrequency.WEEKLY,
        reminderHoursBefore: 72, // 3 days
        dailySummaryTime: '09:00',
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(0);
    });
  });
});

describe('NotificationPreferencesResponseDto', () => {
  describe('constructor', () => {
    it('should create DTO with all fields provided', () => {
      const userData = {
        email_notifications_enabled: false,
        notification_frequency: NotificationFrequency.WEEKLY,
        reminder_hours_before: 48,
        daily_summary_time: '18:00',
        instant_task_assigned: false,
        instant_task_completed: true,
        instant_project_invitation: false,
        instant_task_comment: false,
        updated_at: new Date('2024-01-01T00:00:00Z'),
      };

      const dto = new NotificationPreferencesResponseDto(userData);

      expect(dto.emailNotificationsEnabled).toBe(false);
      expect(dto.notificationFrequency).toBe(NotificationFrequency.WEEKLY);
      expect(dto.reminderHoursBefore).toBe(48);
      expect(dto.dailySummaryTime).toBe('18:00');
      expect(dto.instantNotifications.taskAssigned).toBe(false);
      expect(dto.instantNotifications.taskCompleted).toBe(true);
      expect(dto.instantNotifications.projectInvitation).toBe(false);
      expect(dto.instantNotifications.taskComment).toBe(false);
      expect(dto.updatedAt).toEqual(new Date('2024-01-01T00:00:00Z'));
    });

    it('should use defaults when all fields are null', () => {
      const userData = {
        email_notifications_enabled: null,
        notification_frequency: null,
        reminder_hours_before: null,
        daily_summary_time: null,
        instant_task_assigned: null,
        instant_task_completed: null,
        instant_project_invitation: null,
        instant_task_comment: null,
        updated_at: null,
      };

      const dto = new NotificationPreferencesResponseDto(userData);

      expect(dto.emailNotificationsEnabled).toBe(true);
      expect(dto.notificationFrequency).toBe(NotificationFrequency.DAILY);
      expect(dto.reminderHoursBefore).toBe(24);
      expect(dto.dailySummaryTime).toBe('09:00');
      expect(dto.instantNotifications.taskAssigned).toBe(true);
      expect(dto.instantNotifications.taskCompleted).toBe(false);
      expect(dto.instantNotifications.projectInvitation).toBe(true);
      expect(dto.instantNotifications.taskComment).toBe(true);
      expect(dto.updatedAt).toBeInstanceOf(Date);
    });

    it('should use defaults when all fields are undefined', () => {
      const userData = {
        email_notifications_enabled: undefined,
        notification_frequency: undefined,
        reminder_hours_before: undefined,
        daily_summary_time: undefined,
        instant_task_assigned: undefined,
        instant_task_completed: undefined,
        instant_project_invitation: undefined,
        instant_task_comment: undefined,
        updated_at: undefined,
      };

      const dto = new NotificationPreferencesResponseDto(userData);

      expect(dto.emailNotificationsEnabled).toBe(true);
      expect(dto.notificationFrequency).toBe(NotificationFrequency.DAILY);
      expect(dto.reminderHoursBefore).toBe(24);
      expect(dto.dailySummaryTime).toBe('09:00');
      expect(dto.instantNotifications.taskAssigned).toBe(true);
      expect(dto.instantNotifications.taskCompleted).toBe(false);
      expect(dto.instantNotifications.projectInvitation).toBe(true);
      expect(dto.instantNotifications.taskComment).toBe(true);
      expect(dto.updatedAt).toBeInstanceOf(Date);
    });

    it('should handle mixed null and defined values', () => {
      const userData = {
        email_notifications_enabled: false,
        notification_frequency: null,
        reminder_hours_before: 72,
        daily_summary_time: null,
        instant_task_assigned: true,
        instant_task_completed: null,
        instant_project_invitation: false,
        instant_task_comment: null,
        updated_at: new Date('2024-06-01T12:00:00Z'),
      };

      const dto = new NotificationPreferencesResponseDto(userData);

      // Defined values should be used
      expect(dto.emailNotificationsEnabled).toBe(false);
      expect(dto.reminderHoursBefore).toBe(72);
      expect(dto.instantNotifications.taskAssigned).toBe(true);
      expect(dto.instantNotifications.projectInvitation).toBe(false);
      expect(dto.updatedAt).toEqual(new Date('2024-06-01T12:00:00Z'));

      // Null values should use defaults
      expect(dto.notificationFrequency).toBe(NotificationFrequency.DAILY);
      expect(dto.dailySummaryTime).toBe('09:00');
      expect(dto.instantNotifications.taskCompleted).toBe(false);
      expect(dto.instantNotifications.taskComment).toBe(true);
    });

    it('should handle empty object', () => {
      const userData = {};

      const dto = new NotificationPreferencesResponseDto(userData);

      // All values should use defaults
      expect(dto.emailNotificationsEnabled).toBe(true);
      expect(dto.notificationFrequency).toBe(NotificationFrequency.DAILY);
      expect(dto.reminderHoursBefore).toBe(24);
      expect(dto.dailySummaryTime).toBe('09:00');
      expect(dto.instantNotifications.taskAssigned).toBe(true);
      expect(dto.instantNotifications.taskCompleted).toBe(false);
      expect(dto.instantNotifications.projectInvitation).toBe(true);
      expect(dto.instantNotifications.taskComment).toBe(true);
      expect(dto.updatedAt).toBeInstanceOf(Date);
    });

    it('should preserve boolean false values (not use defaults)', () => {
      const userData = {
        email_notifications_enabled: false,
        instant_task_assigned: false,
        instant_task_completed: false,
        instant_project_invitation: false,
        instant_task_comment: false,
      };

      const dto = new NotificationPreferencesResponseDto(userData);

      expect(dto.emailNotificationsEnabled).toBe(false);
      expect(dto.instantNotifications.taskAssigned).toBe(false);
      expect(dto.instantNotifications.taskCompleted).toBe(false);
      expect(dto.instantNotifications.projectInvitation).toBe(false);
      expect(dto.instantNotifications.taskComment).toBe(false);
    });

    it('should create new Date when updated_at is null', () => {
      const userData = {
        updated_at: null,
      };

      const beforeCreation = new Date();
      const dto = new NotificationPreferencesResponseDto(userData);
      const afterCreation = new Date();

      expect(dto.updatedAt).toBeInstanceOf(Date);
      expect(dto.updatedAt.getTime()).toBeGreaterThanOrEqual(
        beforeCreation.getTime(),
      );
      expect(dto.updatedAt.getTime()).toBeLessThanOrEqual(
        afterCreation.getTime(),
      );
    });
  });
});
