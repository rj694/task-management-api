import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateRecurringTaskDto } from './create-recurring-task.dto';
import { RecurrenceType, Priority } from '@prisma/client';

describe('CreateRecurringTaskDto', () => {
  const validBaseDto = {
    name: 'Weekly Team Standup',
    title: 'Team Standup - {{date}}',
    recurrenceType: RecurrenceType.DAILY,
    startsAt: '2024-01-01T00:00:00Z',
  };

  describe('Basic validation', () => {
    it('should validate a minimal valid DTO', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, validBaseDto);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with all optional fields', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        description: 'A detailed description',
        taskDescription: 'Task description template',
        priority: Priority.HIGH,
        estimatedHours: 5,
        tags: ['meeting', 'weekly'],
        intervalValue: 2,
        timeOfDay: '14:30',
        endsAt: '2024-12-31T23:59:59Z',
        maxOccurrences: 100,
        assigneeId: '550e8400-e29b-41d4-a716-446655440000',
        autoAssign: true,
        daysUntilDue: 7,
        isActive: true,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation without required fields', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {});
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const errorProperties = errors.map(e => e.property);
      expect(errorProperties).toContain('name');
      expect(errorProperties).toContain('title');
      expect(errorProperties).toContain('recurrenceType');
      expect(errorProperties).toContain('startsAt');
    });

    it('should fail with invalid name length', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        name: 'a'.repeat(256), // Exceeds MaxLength(255)
      });
      const errors = await validate(dto);
      const nameError = errors.find(e => e.property === 'name');
      expect(nameError).toBeDefined();
      expect(nameError?.constraints?.maxLength).toBeDefined();
    });

    it('should fail with invalid title length', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        title: 'a'.repeat(256), // Exceeds MaxLength(255)
      });
      const errors = await validate(dto);
      const titleError = errors.find(e => e.property === 'title');
      expect(titleError).toBeDefined();
      expect(titleError?.constraints?.maxLength).toBeDefined();
    });
  });

  describe('RecurrenceType validation', () => {
    it('should validate DAILY recurrence type', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.DAILY,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate WEEKLY recurrence type', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [1, 3, 5], // Required for WEEKLY
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate MONTHLY recurrence type', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 15, // Required for MONTHLY
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate CUSTOM recurrence type', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.CUSTOM,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid recurrence type', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: 'INVALID_TYPE' as RecurrenceType,
      });
      const errors = await validate(dto);
      const recurrenceError = errors.find(e => e.property === 'recurrenceType');
      expect(recurrenceError).toBeDefined();
      expect(recurrenceError?.constraints?.isEnum).toBeDefined();
    });
  });

  describe('WEEKLY recurrence validation', () => {
    it('should validate daysOfWeek for WEEKLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [1, 3, 5], // Monday, Wednesday, Friday
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should require daysOfWeek for WEEKLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
      });
      const errors = await validate(dto);
      const daysError = errors.find(e => e.property === 'daysOfWeek');
      expect(daysError).toBeDefined();
    });

    it('should transform single day to array for WEEKLY recurrence', () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: 1, // Single value should be transformed to array
      });
      expect(dto.daysOfWeek).toEqual([1]);
    });

    it('should fail with invalid day values for WEEKLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [0, 3, 7], // 7 is invalid (0-6 only)
      });
      const errors = await validate(dto);
      const daysError = errors.find(e => e.property === 'daysOfWeek');
      expect(daysError).toBeDefined();
      expect(daysError?.constraints?.max).toBeDefined();
    });

    it('should fail with negative day values for WEEKLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [-1, 3, 5],
      });
      const errors = await validate(dto);
      const daysError = errors.find(e => e.property === 'daysOfWeek');
      expect(daysError).toBeDefined();
      expect(daysError?.constraints?.min).toBeDefined();
    });

    it('should not validate daysOfWeek for non-WEEKLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.DAILY,
        daysOfWeek: [1, 3, 5],
      });
      const errors = await validate(dto);
      // Should not validate daysOfWeek when recurrenceType is not WEEKLY
      expect(errors).toHaveLength(0);
    });
  });

  describe('MONTHLY recurrence validation', () => {
    it('should validate dayOfMonth for MONTHLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 15,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should require dayOfMonth for MONTHLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
      });
      const errors = await validate(dto);
      const dayError = errors.find(e => e.property === 'dayOfMonth');
      expect(dayError).toBeDefined();
    });

    it('should validate dayOfMonth at boundaries', async () => {
      // Test minimum value (1)
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 1,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Test maximum value (31)
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 31,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with invalid dayOfMonth values', async () => {
      // Test value too low
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 0,
      });
      const errors1 = await validate(dto1);
      const dayError1 = errors1.find(e => e.property === 'dayOfMonth');
      expect(dayError1).toBeDefined();
      expect(dayError1?.constraints?.min).toBeDefined();

      // Test value too high
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 32,
      });
      const errors2 = await validate(dto2);
      const dayError2 = errors2.find(e => e.property === 'dayOfMonth');
      expect(dayError2).toBeDefined();
      expect(dayError2?.constraints?.max).toBeDefined();
    });

    it('should not validate dayOfMonth for non-MONTHLY recurrence', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        recurrenceType: RecurrenceType.DAILY,
        dayOfMonth: 15,
      });
      const errors = await validate(dto);
      // Should not validate dayOfMonth when recurrenceType is not MONTHLY
      expect(errors).toHaveLength(0);
    });
  });

  describe('Optional field validation', () => {
    it('should validate priority enum values', async () => {
      const validPriorities = [
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
      ];

      for (const priority of validPriorities) {
        const dto = plainToClass(CreateRecurringTaskDto, {
          ...validBaseDto,
          priority,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid priority value', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        priority: 'INVALID_PRIORITY' as Priority,
      });
      const errors = await validate(dto);
      const priorityError = errors.find(e => e.property === 'priority');
      expect(priorityError).toBeDefined();
      expect(priorityError?.constraints?.isEnum).toBeDefined();
    });

    it('should validate estimatedHours boundaries', async () => {
      // Test minimum value
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        estimatedHours: 1,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Test maximum value
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        estimatedHours: 999,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with invalid estimatedHours', async () => {
      // Test value too low
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        estimatedHours: 0,
      });
      const errors1 = await validate(dto1);
      const hoursError1 = errors1.find(e => e.property === 'estimatedHours');
      expect(hoursError1).toBeDefined();
      expect(hoursError1?.constraints?.min).toBeDefined();

      // Test value too high
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        estimatedHours: 1000,
      });
      const errors2 = await validate(dto2);
      const hoursError2 = errors2.find(e => e.property === 'estimatedHours');
      expect(hoursError2).toBeDefined();
      expect(hoursError2?.constraints?.max).toBeDefined();
    });

    it('should validate intervalValue boundaries', async () => {
      // Test minimum value
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        intervalValue: 1,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Test maximum value
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        intervalValue: 365,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with invalid intervalValue', async () => {
      // Test value too low
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        intervalValue: 0,
      });
      const errors1 = await validate(dto1);
      const intervalError1 = errors1.find(e => e.property === 'intervalValue');
      expect(intervalError1).toBeDefined();
      expect(intervalError1?.constraints?.min).toBeDefined();

      // Test value too high
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        intervalValue: 366,
      });
      const errors2 = await validate(dto2);
      const intervalError2 = errors2.find(e => e.property === 'intervalValue');
      expect(intervalError2).toBeDefined();
      expect(intervalError2?.constraints?.max).toBeDefined();
    });

    it('should validate timeOfDay format', async () => {
      const validTimes = ['00:00', '09:30', '14:45', '23:59'];

      for (const time of validTimes) {
        const dto = plainToClass(CreateRecurringTaskDto, {
          ...validBaseDto,
          timeOfDay: time,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid timeOfDay format', async () => {
      const invalidTimes = ['24:00', '10:60', '9:30', '14:5', 'invalid'];

      for (const time of invalidTimes) {
        const dto = plainToClass(CreateRecurringTaskDto, {
          ...validBaseDto,
          timeOfDay: time,
        });
        const errors = await validate(dto);
        const timeError = errors.find(e => e.property === 'timeOfDay');
        expect(timeError).toBeDefined();
        expect(timeError?.constraints?.matches).toBeDefined();
      }
    });

    it('should validate maxOccurrences boundaries', async () => {
      // Test minimum value
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        maxOccurrences: 1,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Test maximum value
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        maxOccurrences: 9999,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with invalid maxOccurrences', async () => {
      // Test value too low
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        maxOccurrences: 0,
      });
      const errors1 = await validate(dto1);
      const occurrenceError1 = errors1.find(
        e => e.property === 'maxOccurrences',
      );
      expect(occurrenceError1).toBeDefined();
      expect(occurrenceError1?.constraints?.min).toBeDefined();

      // Test value too high
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        maxOccurrences: 10000,
      });
      const errors2 = await validate(dto2);
      const occurrenceError2 = errors2.find(
        e => e.property === 'maxOccurrences',
      );
      expect(occurrenceError2).toBeDefined();
      expect(occurrenceError2?.constraints?.max).toBeDefined();
    });

    it('should validate daysUntilDue boundaries', async () => {
      // Test minimum value
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        daysUntilDue: 0,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Test maximum value
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        daysUntilDue: 365,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with invalid daysUntilDue', async () => {
      // Test value too low
      const dto1 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        daysUntilDue: -1,
      });
      const errors1 = await validate(dto1);
      const daysError1 = errors1.find(e => e.property === 'daysUntilDue');
      expect(daysError1).toBeDefined();
      expect(daysError1?.constraints?.min).toBeDefined();

      // Test value too high
      const dto2 = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        daysUntilDue: 366,
      });
      const errors2 = await validate(dto2);
      const daysError2 = errors2.find(e => e.property === 'daysUntilDue');
      expect(daysError2).toBeDefined();
      expect(daysError2?.constraints?.max).toBeDefined();
    });

    it('should validate UUID format for assigneeId', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        assigneeId: '550e8400-e29b-41d4-a716-446655440000',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid UUID format for assigneeId', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        assigneeId: 'invalid-uuid',
      });
      const errors = await validate(dto);
      const uuidError = errors.find(e => e.property === 'assigneeId');
      expect(uuidError).toBeDefined();
      expect(uuidError?.constraints?.isUuid).toBeDefined();
    });

    it('should validate tags array', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        tags: ['tag1', 'tag2', 'tag3'],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with non-string values in tags array', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        tags: ['valid', 123, true] as string[],
      });
      const errors = await validate(dto);
      const tagsError = errors.find(e => e.property === 'tags');
      expect(tagsError).toBeDefined();
      expect(tagsError?.constraints?.isString).toBeDefined();
    });

    it('should validate boolean fields', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        autoAssign: true,
        isActive: false,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Date validation', () => {
    it('should validate valid date strings', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        startsAt: '2024-01-01T00:00:00Z',
        endsAt: '2024-12-31T23:59:59Z',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid startsAt date format', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        startsAt: 'invalid-date',
      });
      const errors = await validate(dto);
      const dateError = errors.find(e => e.property === 'startsAt');
      expect(dateError).toBeDefined();
      expect(dateError?.constraints?.isDateString).toBeDefined();
    });

    it('should fail with invalid endsAt date format', async () => {
      const dto = plainToClass(CreateRecurringTaskDto, {
        ...validBaseDto,
        endsAt: 'invalid-date',
      });
      const errors = await validate(dto);
      const dateError = errors.find(e => e.property === 'endsAt');
      expect(dateError).toBeDefined();
      expect(dateError?.constraints?.isDateString).toBeDefined();
    });
  });

  describe('Default values', () => {
    it('should apply default values correctly', () => {
      const dto = plainToClass(CreateRecurringTaskDto, validBaseDto);

      // Check default values
      expect(dto.priority).toBe(Priority.MEDIUM);
      expect(dto.intervalValue).toBe(1);
      expect(dto.autoAssign).toBe(false);
      expect(dto.isActive).toBe(true);
    });
  });
});
