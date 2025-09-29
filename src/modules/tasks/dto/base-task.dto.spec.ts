import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { BaseTaskDto } from './base-task.dto';
import { Priority, TaskStatus } from '@prisma/client';

// Create a concrete implementation for testing the abstract BaseTaskDto
class TestTaskDto extends BaseTaskDto {}

describe('BaseTaskDto', () => {
  const validBaseDto = {
    title: 'Test Task',
  };

  describe('Basic validation', () => {
    it('should validate a minimal valid DTO with only required fields', async () => {
      const dto = plainToClass(TestTaskDto, validBaseDto);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with all optional fields provided', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        description: 'Test task description with detailed information',
        priority: Priority.HIGH,
        status: TaskStatus.IN_PROGRESS,
        dueDate: '2024-12-31T23:59:59.000Z',
        assigneeId: '550e8400-e29b-41d4-a716-446655440001',
        position: 2.5,
        dependencyIds: [
          '550e8400-e29b-41d4-a716-446655440002',
          '550e8400-e29b-41d4-a716-446655440003',
        ],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation without required title', async () => {
      const dto = plainToClass(TestTaskDto, {});
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const titleError = errors.find(e => e.property === 'title');
      expect(titleError).toBeDefined();
      expect(titleError?.constraints).toHaveProperty('isString');
    });
  });

  describe('Title validation', () => {
    it('should accept valid title lengths', async () => {
      const validTitles = [
        'A', // minimum length
        'Valid task title',
        'A'.repeat(200), // maximum length
      ];

      for (const title of validTitles) {
        const dto = plainToClass(TestTaskDto, { title });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for invalid title lengths', async () => {
      const invalidTitles = [
        '', // empty string
        'A'.repeat(201), // too long
      ];

      for (const title of invalidTitles) {
        const dto = plainToClass(TestTaskDto, { title });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const titleError = errors.find(e => e.property === 'title');
        expect(titleError).toBeDefined();
      }
    });

    it('should fail validation for non-string title', async () => {
      const invalidTitles = [null, undefined, 123, true, [], {}];

      for (const title of invalidTitles) {
        const dto = plainToClass(TestTaskDto, { title });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const titleError = errors.find(e => e.property === 'title');
        expect(titleError).toBeDefined();
      }
    });
  });

  describe('Description validation', () => {
    it('should accept valid descriptions', async () => {
      const validDescriptions = [
        undefined, // optional field
        '',
        'Short description',
        'A'.repeat(2000), // maximum length
      ];

      for (const description of validDescriptions) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          description,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for description too long', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        description: 'A'.repeat(2001), // too long
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const descError = errors.find(e => e.property === 'description');
      expect(descError).toBeDefined();
    });

    it('should fail validation for non-string description', async () => {
      const invalidDescriptions = [123, true, [], {}];

      for (const description of invalidDescriptions) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          description,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const descError = errors.find(e => e.property === 'description');
        expect(descError).toBeDefined();
      }
    });
  });

  describe('Priority validation (case-insensitive)', () => {
    it('should accept valid priority values', async () => {
      const validPriorities = [
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
        undefined, // optional field
      ];

      for (const priority of validPriorities) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          priority,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should accept and normalise lowercase priority values', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        priority: 'high' as any, // Will be normalised by @NormalisePriority()
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for invalid priority values', async () => {
      const invalidPriorities = ['INVALID', 'low_priority', 123, true];

      for (const priority of invalidPriorities) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          priority,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const priorityError = errors.find(e => e.property === 'priority');
        expect(priorityError).toBeDefined();
      }
    });
  });

  describe('Status validation (case-insensitive)', () => {
    it('should accept valid status values', async () => {
      const validStatuses = [
        TaskStatus.TODO,
        TaskStatus.IN_PROGRESS,
        TaskStatus.IN_REVIEW,
        TaskStatus.COMPLETED,
        undefined, // optional field
      ];

      for (const status of validStatuses) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          status,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should accept and normalise lowercase status values', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        status: 'todo' as any, // Will be normalised by @NormaliseTaskStatus()
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for invalid status values', async () => {
      const invalidStatuses = ['INVALID', 'in_work', 123, true];

      for (const status of invalidStatuses) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          status,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const statusError = errors.find(e => e.property === 'status');
        expect(statusError).toBeDefined();
      }
    });
  });

  describe('Due date validation', () => {
    it('should accept valid ISO 8601 date strings', async () => {
      const validDates = [
        undefined, // optional field
        '2024-12-31T23:59:59.000Z',
        '2024-01-01T00:00:00.000Z',
        '2024-06-15T12:30:45.123Z',
      ];

      for (const dueDate of validDates) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          dueDate,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for invalid date formats', async () => {
      const invalidDates = [
        '2024-13-31', // invalid month
        'invalid-date',
        '31/12/2024',
        123,
        true,
      ];

      for (const dueDate of invalidDates) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          dueDate,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const dateError = errors.find(e => e.property === 'dueDate');
        expect(dateError).toBeDefined();
      }
    });
  });

  describe('Assignee ID validation', () => {
    it('should accept valid UUID v4 for assigneeId', async () => {
      const validUUIDs = [
        undefined, // optional field
        '550e8400-e29b-41d4-a716-446655440000',
        '6ba7b810-9dad-41d1-80b4-00c04fd430c8', // Fixed to UUID v4
        '00000000-0000-4000-8000-000000000000',
      ];

      for (const assigneeId of validUUIDs) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          assigneeId,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for invalid assigneeId UUID format', async () => {
      const invalidUUIDs = [
        'invalid-uuid',
        '123-456-789',
        '550e8400-e29b-41d4-a716', // incomplete
        123,
        true,
      ];

      for (const assigneeId of invalidUUIDs) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          assigneeId,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const assigneeError = errors.find(e => e.property === 'assigneeId');
        expect(assigneeError).toBeDefined();
      }
    });
  });

  describe('Position validation', () => {
    it('should accept valid position values', async () => {
      const validPositions = [
        undefined, // optional field
        0,
        1,
        1.5,
        100.75,
        999999,
      ];

      for (const position of validPositions) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          position,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for negative position', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        position: -1,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const positionError = errors.find(e => e.property === 'position');
      expect(positionError).toBeDefined();
    });

    it('should fail validation for non-number position', async () => {
      const invalidPositions = ['1', true, [], {}];

      for (const position of invalidPositions) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          position,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const positionError = errors.find(e => e.property === 'position');
        expect(positionError).toBeDefined();
      }
    });
  });

  describe('Dependency IDs validation', () => {
    it('should accept valid array of dependency UUIDs', async () => {
      const validDependencyArrays = [
        undefined, // optional field
        [],
        ['550e8400-e29b-41d4-a716-446655440001'],
        [
          '550e8400-e29b-41d4-a716-446655440001',
          '550e8400-e29b-41d4-a716-446655440002',
        ],
      ];

      for (const dependencyIds of validDependencyArrays) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          dependencyIds,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for array exceeding max size', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        dependencyIds: Array(51).fill('550e8400-e29b-41d4-a716-446655440001'),
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const depError = errors.find(e => e.property === 'dependencyIds');
      expect(depError).toBeDefined();
    });

    it('should fail validation for invalid UUIDs in array', async () => {
      const dto = plainToClass(TestTaskDto, {
        ...validBaseDto,
        dependencyIds: ['invalid-uuid', '550e8400-e29b-41d4-a716-446655440001'],
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const depError = errors.find(e => e.property === 'dependencyIds');
      expect(depError).toBeDefined();
    });

    it('should fail validation for non-array dependencyIds', async () => {
      const invalidArrays = ['string', 123, true, {}];

      for (const dependencyIds of invalidArrays) {
        const dto = plainToClass(TestTaskDto, {
          ...validBaseDto,
          dependencyIds,
        });
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
        const depError = errors.find(e => e.property === 'dependencyIds');
        expect(depError).toBeDefined();
      }
    });
  });

  describe('Integration scenarios', () => {
    it('should handle typical real-world task creation data', async () => {
      const dto = plainToClass(TestTaskDto, {
        title: 'Implement user authentication system',
        description:
          'Create a comprehensive authentication system with JWT tokens, password hashing, and user session management',
        priority: Priority.HIGH,
        status: TaskStatus.TODO,
        dueDate: '2024-12-25T23:59:59.000Z',
        assigneeId: '660e8400-e29b-41d4-a716-446655440001',
        position: 1,
        dependencyIds: ['550e8400-e29b-41d4-a716-446655440002'],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should provide helpful error messages for common mistakes', async () => {
      const dto = plainToClass(TestTaskDto, {
        title: '', // empty title
        priority: 'INVALID_PRIORITY',
        assigneeId: 'not-a-uuid',
        position: -5,
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);

      // Check that all validation errors are caught
      const errorProperties = errors.map(e => e.property);
      expect(errorProperties).toContain('title');
      expect(errorProperties).toContain('priority');
      expect(errorProperties).toContain('assigneeId');
      expect(errorProperties).toContain('position');
    });
  });
});
