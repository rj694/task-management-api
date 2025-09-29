import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskFromTemplateDto } from './create-task-from-template.dto';
import { Priority, TaskStatus } from '@prisma/client';

describe('CreateTaskFromTemplateDto', () => {
  const validBaseDto = {
    projectId: '550e8400-e29b-41d4-a716-446655440001',
  };

  describe('Basic validation', () => {
    it('should validate a minimal valid DTO', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, validBaseDto);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with all optional fields', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: 'Sprint Planning - Week 23',
        description: 'Planning session for the upcoming sprint',
        priority: Priority.HIGH,
        status: TaskStatus.TODO,
        dueDate: '2024-06-01T10:00:00.000Z',
        assigneeId: '550e8400-e29b-41d4-a716-446655440000',
        additionalTags: ['urgent', 'week-23'],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation without required project_id', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {});
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const projectError = errors.find(e => e.property === 'projectId');
      expect(projectError).toBeDefined();
      expect(projectError?.constraints?.isUuid).toBeDefined();
    });
  });

  describe('UUID validation', () => {
    it('should validate valid UUID v4 for project_id', async () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440001',
        '123e4567-e89b-42d3-a456-426614174000', // Fixed: 42d3 for v4
        'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      ];

      for (const uuid of validUUIDs) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          projectId: uuid,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid UUID format for project_id', async () => {
      const invalidUUIDs = [
        'invalid-uuid',
        '550e8400-e29b-11d4-a716-446655440001', // v1 not v4
        '550e8400e29b41d4a716446655440001', // No hyphens
        '',
        'not-a-uuid-at-all',
      ];

      for (const uuid of invalidUUIDs) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          projectId: uuid,
        });
        const errors = await validate(dto);
        const projectError = errors.find(e => e.property === 'projectId');
        expect(projectError).toBeDefined();
        expect(projectError?.constraints?.isUuid).toBeDefined();
      }
    });

    it('should validate valid UUID v4 for assignee_id', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        assigneeId: '550e8400-e29b-41d4-a716-446655440000',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with invalid UUID format for assignee_id', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        assigneeId: 'invalid-uuid',
      });
      const errors = await validate(dto);
      const assigneeError = errors.find(e => e.property === 'assigneeId');
      expect(assigneeError).toBeDefined();
      expect(assigneeError?.constraints?.isUuid).toBeDefined();
    });
  });

  describe('String field validation', () => {
    it('should validate title with maximum length', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: 'a'.repeat(200), // Exactly at max length
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with title exceeding maximum length', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: 'a'.repeat(201), // Exceeds MaxLength(200)
      });
      const errors = await validate(dto);
      const titleError = errors.find(e => e.property === 'title');
      expect(titleError).toBeDefined();
      expect(titleError?.constraints?.maxLength).toBeDefined();
    });

    it('should validate description with maximum length', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        description: 'a'.repeat(2000), // Exactly at max length
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail with description exceeding maximum length', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        description: 'a'.repeat(2001), // Exceeds MaxLength(2000)
      });
      const errors = await validate(dto);
      const descriptionError = errors.find(e => e.property === 'description');
      expect(descriptionError).toBeDefined();
      expect(descriptionError?.constraints?.maxLength).toBeDefined();
    });

    it('should accept empty strings for optional fields', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: '',
        description: '',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Enum validation', () => {
    it('should validate all valid Priority values', async () => {
      const priorities = [
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
      ];

      for (const priority of priorities) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          priority,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid Priority value', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        priority: 'INVALID_PRIORITY' as Priority,
      });
      const errors = await validate(dto);
      const priorityError = errors.find(e => e.property === 'priority');
      expect(priorityError).toBeDefined();
      expect(priorityError?.constraints?.isEnum).toBeDefined();
    });

    it('should accept and normalise lowercase priority values', async () => {
      const testCases = [
        { input: 'low', expected: Priority.LOW },
        { input: 'medium', expected: Priority.MEDIUM },
        { input: 'high', expected: Priority.HIGH },
        { input: 'urgent', expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          priority: input,
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(expected);
      }
    });

    it('should accept and normalise mixed case priority values', async () => {
      const testCases = [
        { input: 'Low', expected: Priority.LOW },
        { input: 'MeDiUm', expected: Priority.MEDIUM },
        { input: 'HiGh', expected: Priority.HIGH },
        { input: 'UrGeNt', expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          priority: input,
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(expected);
      }
    });

    it('should validate all valid TaskStatus values', async () => {
      const statuses = [
        TaskStatus.TODO,
        TaskStatus.IN_PROGRESS,
        TaskStatus.IN_REVIEW,
        TaskStatus.COMPLETED,
      ];

      for (const status of statuses) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          status,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid TaskStatus value', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        status: 'INVALID_STATUS' as TaskStatus,
      });
      const errors = await validate(dto);
      const statusError = errors.find(e => e.property === 'status');
      expect(statusError).toBeDefined();
      expect(statusError?.constraints?.isEnum).toBeDefined();
    });
  });

  describe('Date validation', () => {
    it('should validate valid date strings', async () => {
      const validDates = [
        '2024-06-01T10:00:00.000Z',
        '2024-12-31T23:59:59Z',
        '2024-01-01T00:00:00Z',
        '2024-06-15T14:30:00+02:00',
      ];

      for (const date of validDates) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          dueDate: date,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail with invalid date format', async () => {
      const invalidDates = [
        'invalid-date',
        '2024-13-01T10:00:00Z', // Invalid month
        '2024-06-32T10:00:00Z', // Invalid day
        '2024/06/01 10:00:00', // Wrong format
        '01-06-2024',
      ];

      for (const date of invalidDates) {
        const dto = plainToClass(CreateTaskFromTemplateDto, {
          ...validBaseDto,
          dueDate: date,
        });
        const errors = await validate(dto);
        const dateError = errors.find(e => e.property === 'dueDate');
        expect(dateError).toBeDefined();
        expect(dateError?.constraints?.isDateString).toBeDefined();
      }
    });
  });

  describe('Transform function for additionalTags', () => {
    it('should keep array values as is', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: ['tag1', 'tag2', 'tag3'],
      });
      expect(dto.additionalTags).toEqual(['tag1', 'tag2', 'tag3']);
    });

    it('should parse valid JSON string to array', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: JSON.stringify(['tag1', 'tag2']),
      });
      expect(dto.additionalTags).toEqual(['tag1', 'tag2']);
    });

    it('should convert single string value to array', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: 'single-tag' as unknown,
      });
      expect(dto.additionalTags).toEqual(['single-tag']);
    });

    it('should handle invalid JSON string by wrapping in array', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: '{"invalid": "json}' as unknown,
      });
      expect(dto.additionalTags).toEqual(['{"invalid": "json}']);
    });

    it('should return undefined for null/undefined values', () => {
      const dto1 = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: null as unknown,
      });
      expect(dto1.additionalTags).toBeUndefined();

      const dto2 = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: undefined,
      });
      expect(dto2.additionalTags).toBeUndefined();
    });

    it('should return undefined for non-string/non-array values', () => {
      const dto1 = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: 123 as unknown,
      });
      expect(dto1.additionalTags).toBeUndefined();

      const dto2 = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: true as unknown,
      });
      expect(dto2.additionalTags).toBeUndefined();

      const dto3 = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: {} as unknown,
      });
      expect(dto3.additionalTags).toBeUndefined();
    });

    it('should handle empty array', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: [],
      });
      expect(dto.additionalTags).toEqual([]);
    });

    it('should handle JSON array with mixed types', () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        additionalTags: JSON.stringify(['tag1', 123, true]),
      });
      expect(dto.additionalTags).toEqual(['tag1', 123, true]);
    });
  });

  describe('Optional fields behaviour', () => {
    it('should allow undefined for all optional fields', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: undefined,
        description: undefined,
        priority: undefined,
        status: undefined,
        dueDate: undefined,
        assigneeId: undefined,
        additionalTags: undefined,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with mixed optional fields', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        title: 'Custom Title',
        // description omitted
        priority: Priority.LOW,
        // status omitted
        dueDate: '2024-06-01T10:00:00Z',
        // assignee_id omitted
        additionalTags: ['important'],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Edge cases', () => {
    it('should handle object with extra properties', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        extra_field: 'should be ignored',
        another_field: 123,
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle numeric strings for enum fields', async () => {
      const dto = plainToClass(CreateTaskFromTemplateDto, {
        ...validBaseDto,
        priority: 'HIGH' as unknown, // String value of enum
        status: 'TODO' as unknown,
      });
      const errors = await validate(dto);
      // The validation should pass as enums can be strings
      expect(errors).toHaveLength(0);
    });
  });
});
