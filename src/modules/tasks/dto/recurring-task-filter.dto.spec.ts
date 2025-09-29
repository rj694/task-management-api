import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { RecurringTaskFilterDto } from './recurring-task-filter.dto';
import { RecurrenceType } from '@prisma/client';

describe('RecurringTaskFilterDto', () => {
  describe('Basic validation', () => {
    it('should validate an empty filter (all defaults)', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      // Check default values are applied
      expect(dto.sortBy).toBe('created_at');
      expect(dto.sortOrder).toBe('desc');
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);
    });

    it('should validate with all optional fields provided', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        isActive: true,
        isPaused: false,
        recurrenceType: RecurrenceType.WEEKLY,
        assigneeId: '550e8400-e29b-41d4-a716-446655440000',
        createdById: '550e8400-e29b-41d4-a716-446655440001',
        search: 'standup',
        sortBy: 'name',
        sortOrder: 'asc',
        page: 2,
        limit: 50,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Boolean field transformation', () => {
    it('should transform string "true" to boolean true for isActive', () => {
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        isActive: 'true',
      });
      expect(dto1.isActive).toBe(true);

      const dto2 = plainToClass(RecurringTaskFilterDto, {
        isActive: true,
      });
      expect(dto2.isActive).toBe(true);
    });

    it('should transform string "false" to boolean false for isActive', () => {
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        isActive: 'false',
      });
      expect(dto1.isActive).toBe(false);

      const dto2 = plainToClass(RecurringTaskFilterDto, {
        isActive: false,
      });
      expect(dto2.isActive).toBe(false);
    });

    it('should transform string "true" to boolean true for isPaused', () => {
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        isPaused: 'true',
      });
      expect(dto1.isPaused).toBe(true);

      const dto2 = plainToClass(RecurringTaskFilterDto, {
        isPaused: true,
      });
      expect(dto2.isPaused).toBe(true);
    });

    it('should transform string "false" to boolean false for isPaused', () => {
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        isPaused: 'false',
      });
      expect(dto1.isPaused).toBe(false);

      const dto2 = plainToClass(RecurringTaskFilterDto, {
        isPaused: false,
      });
      expect(dto2.isPaused).toBe(false);
    });

    it('should transform any other value to false for boolean fields', () => {
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        isActive: 'yes',
        isPaused: 1,
      });
      expect(dto1.isActive).toBe(false);
      expect(dto1.isPaused).toBe(false);

      const dto2 = plainToClass(RecurringTaskFilterDto, {
        isActive: null,
        isPaused: undefined,
      });
      expect(dto2.isActive).toBe(false);
      expect(dto2.isPaused).toBe(false);
    });
  });

  describe('RecurrenceType validation', () => {
    it('should validate all valid recurrence types', async () => {
      const types = [
        RecurrenceType.DAILY,
        RecurrenceType.WEEKLY,
        RecurrenceType.MONTHLY,
        RecurrenceType.CUSTOM,
      ];

      for (const type of types) {
        const dto = plainToClass(RecurringTaskFilterDto, {
          recurrenceType: type,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid recurrence type', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        recurrenceType: 'INVALID_TYPE' as RecurrenceType,
      });
      const errors = await validate(dto);
      const typeError = errors.find(e => e.property === 'recurrenceType');
      expect(typeError).toBeDefined();
      expect(typeError?.constraints?.isEnum).toBeDefined();
    });
  });

  describe('UUID validation', () => {
    it('should validate valid UUID for assigneeId', async () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440000',
        '123e4567-e89b-12d3-a456-426614174000',
        'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      ];

      for (const uuid of validUUIDs) {
        const dto = plainToClass(RecurringTaskFilterDto, {
          assigneeId: uuid,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid UUID for assigneeId', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        assigneeId: 'invalid-uuid',
      });
      const errors = await validate(dto);
      const uuidError = errors.find(e => e.property === 'assigneeId');
      expect(uuidError).toBeDefined();
      expect(uuidError?.constraints?.isUuid).toBeDefined();
    });

    it('should validate valid UUID for createdById', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        createdById: '550e8400-e29b-41d4-a716-446655440001',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid UUID for createdById', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        createdById: 'not-a-uuid',
      });
      const errors = await validate(dto);
      const uuidError = errors.find(e => e.property === 'createdById');
      expect(uuidError).toBeDefined();
      expect(uuidError?.constraints?.isUuid).toBeDefined();
    });
  });

  describe('Sort field validation', () => {
    it('should validate valid sortBy values', async () => {
      const sortFields = [
        'name',
        'created_at',
        'next_generation',
        'total_generated',
      ];

      for (const field of sortFields) {
        const dto = plainToClass(RecurringTaskFilterDto, {
          sortBy: field as
            | 'name'
            | 'created_at'
            | 'next_generation'
            | 'total_generated',
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should validate valid sortOrder values', async () => {
      const sortOrders = ['asc', 'desc'];

      for (const order of sortOrders) {
        const dto = plainToClass(RecurringTaskFilterDto, {
          sortOrder: order as 'asc' | 'desc',
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should apply default sortBy and sortOrder', () => {
      const dto = plainToClass(RecurringTaskFilterDto, {});
      expect(dto.sortBy).toBe('created_at');
      expect(dto.sortOrder).toBe('desc');
    });
  });

  describe('Pagination validation', () => {
    it('should validate page at minimum boundary', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: 1,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate page with large values', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: 999999,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with page less than 1', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: 0,
      });
      const errors = await validate(dto);
      const pageError = errors.find(e => e.property === 'page');
      expect(pageError).toBeDefined();
      expect(pageError?.constraints?.min).toBeDefined();
    });

    it('should fail with negative page', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: -1,
      });
      const errors = await validate(dto);
      const pageError = errors.find(e => e.property === 'page');
      expect(pageError).toBeDefined();
      expect(pageError?.constraints?.min).toBeDefined();
    });

    it('should validate limit at boundaries', async () => {
      // Minimum limit
      const dto1 = plainToClass(RecurringTaskFilterDto, {
        limit: 1,
      });
      const errors1 = await validate(dto1);
      expect(errors1).toHaveLength(0);

      // Maximum limit
      const dto2 = plainToClass(RecurringTaskFilterDto, {
        limit: 100,
      });
      const errors2 = await validate(dto2);
      expect(errors2).toHaveLength(0);
    });

    it('should fail with limit less than 1', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        limit: 0,
      });
      const errors = await validate(dto);
      const limitError = errors.find(e => e.property === 'limit');
      expect(limitError).toBeDefined();
      expect(limitError?.constraints?.min).toBeDefined();
    });

    it('should fail with limit greater than 100', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        limit: 101,
      });
      const errors = await validate(dto);
      const limitError = errors.find(e => e.property === 'limit');
      expect(limitError).toBeDefined();
      expect(limitError?.constraints?.max).toBeDefined();
    });

    it('should transform string numbers to numbers for pagination', () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: '5' as unknown,
        limit: '30' as unknown,
      });
      expect(dto.page).toBe(5);
      expect(dto.limit).toBe(30);
    });

    it('should apply default pagination values', () => {
      const dto = plainToClass(RecurringTaskFilterDto, {});
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);
    });
  });

  describe('Search field validation', () => {
    it('should validate search string', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        search: 'weekly standup meeting',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate empty search string', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        search: '',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate long search strings', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        search: 'a'.repeat(500), // Very long search string
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate search with special characters', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        search: 'test@#$%^&*()_+-=[]{}|;:",.<>?',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Combined filters', () => {
    it('should validate multiple filters together', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        isActive: true,
        isPaused: false,
        recurrenceType: RecurrenceType.DAILY,
        search: 'daily',
        page: 3,
        limit: 25,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate conflicting boolean filters', async () => {
      // This is logically inconsistent but syntactically valid
      const dto = plainToClass(RecurringTaskFilterDto, {
        isActive: false,
        isPaused: true,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Type coercion', () => {
    it('should coerce string values for numeric fields', () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: '10',
        limit: '50',
      });
      expect(dto.page).toBe(10);
      expect(dto.limit).toBe(50);
      expect(typeof dto.page).toBe('number');
      expect(typeof dto.limit).toBe('number');
    });

    it('should handle float values for integer fields', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        page: 2.7,
        limit: 30.9,
      });
      // The @Type decorator preserves the float values, validation will catch this
      expect(dto.page).toBe(2.7);
      expect(dto.limit).toBe(30.9);

      // But validation should fail because they're not integers
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const pageError = errors.find(e => e.property === 'page');
      const limitError = errors.find(e => e.property === 'limit');
      expect(pageError?.constraints?.isInt).toBeDefined();
      expect(limitError?.constraints?.isInt).toBeDefined();
    });
  });

  describe('Edge cases', () => {
    it('should handle null values for optional fields', () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        isActive: null,
        isPaused: null,
        recurrenceType: null,
        assigneeId: null,
        createdById: null,
        search: null,
        sortBy: null,
        sortOrder: null,
        page: null,
        limit: null,
      });

      // Transform functions and defaults behaviour
      expect(dto.isActive).toBe(false); // Transformed to false
      expect(dto.isPaused).toBe(false); // Transformed to false
      expect(dto.recurrenceType).toBeNull();
      expect(dto.assigneeId).toBeNull();
      expect(dto.createdById).toBeNull();
      expect(dto.search).toBeNull();
      // When explicitly set to null, the default values are not applied during transformation
      expect(dto.sortBy).toBeNull();
      expect(dto.sortOrder).toBeNull();
      expect(dto.page).toBeNull();
      expect(dto.limit).toBeNull();
    });

    it('should handle undefined values for optional fields', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        isActive: undefined,
        isPaused: undefined,
        recurrenceType: undefined,
        assigneeId: undefined,
        createdById: undefined,
        search: undefined,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should ignore extra properties', async () => {
      const dto = plainToClass(RecurringTaskFilterDto, {
        extraField: 'should be ignored',
        anotherField: 123,
        isActive: true,
        page: 1,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });
});
