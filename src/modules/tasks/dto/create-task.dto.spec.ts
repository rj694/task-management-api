import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskDto } from './create-task.dto';
import { Priority, TaskStatus } from '@prisma/client';

describe('CreateTaskDto', () => {
  const validBaseDto = {
    title: 'Test Task',
  };

  describe('Basic validation', () => {
    it('should validate a minimal valid DTO', async () => {
      const dto = plainToClass(CreateTaskDto, validBaseDto);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with all fields', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        description: 'Test task description',
        priority: Priority.HIGH,
        status: TaskStatus.TODO,
        dueDate: '2024-12-31T23:59:59.000Z',
        assigneeId: '550e8400-e29b-41d4-a716-446655440001',
        position: 1.5,
        dependencyIds: ['550e8400-e29b-41d4-a716-446655440002'],
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation without required title', async () => {
      const dto = plainToClass(CreateTaskDto, {});
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const titleError = errors.find(e => e.property === 'title');
      expect(titleError).toBeDefined();
    });
  });

  describe('Priority validation (case-insensitive)', () => {
    it('should accept and normalise lowercase priority values', async () => {
      const testCases = [
        { input: 'low', expected: Priority.LOW },
        { input: 'medium', expected: Priority.MEDIUM },
        { input: 'high', expected: Priority.HIGH },
        { input: 'urgent', expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const dto = plainToClass(CreateTaskDto, {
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
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          priority: input,
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(expected);
      }
    });

    it('should accept uppercase priority values unchanged', async () => {
      const testCases = [
        { input: Priority.LOW, expected: Priority.LOW },
        { input: Priority.MEDIUM, expected: Priority.MEDIUM },
        { input: Priority.HIGH, expected: Priority.HIGH },
        { input: Priority.URGENT, expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          priority: input,
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(expected);
      }
    });

    it('should fail validation for invalid priority values', async () => {
      const invalidValues = ['invalid', 'super_high', '', 'critical', 'normal'];

      for (const value of invalidValues) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          priority: value,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const priorityError = errors.find(e => e.property === 'priority');
        expect(priorityError).toBeDefined();
        expect(priorityError?.constraints?.isEnum).toBeDefined();

        // Verify the error message lists valid values
        const errorMessage = priorityError?.constraints?.isEnum;
        expect(errorMessage).toContain('LOW');
        expect(errorMessage).toContain('MEDIUM');
        expect(errorMessage).toContain('HIGH');
        expect(errorMessage).toContain('URGENT');
      }
    });

    it('should handle null and undefined priority values', async () => {
      // Undefined (field not provided)
      const dtoUndefined = plainToClass(CreateTaskDto, validBaseDto);
      const errorsUndefined = await validate(dtoUndefined);
      expect(errorsUndefined).toHaveLength(0);
      expect(dtoUndefined.priority).toBeUndefined();

      // Null
      const dtoNull = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        priority: null,
      });
      const errorsNull = await validate(dtoNull);
      expect(errorsNull).toHaveLength(0);
      expect(dtoNull.priority).toBeNull();
    });

    it('should fail validation for non-string priority values', async () => {
      const nonStringValues = [123, true, [], {}];

      for (const value of nonStringValues) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          priority: value,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const priorityError = errors.find(e => e.property === 'priority');
        expect(priorityError).toBeDefined();
        expect(priorityError?.constraints?.isEnum).toBeDefined();
      }
    });
  });

  describe('Status validation', () => {
    it('should accept valid status values', async () => {
      const validStatuses = Object.values(TaskStatus);

      for (const status of validStatuses) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          status,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
        expect(dto.status).toBe(status);
      }
    });

    it('should fail validation for invalid status values', async () => {
      const invalidStatuses = ['INVALID', 'PENDING', 'CANCELLED'];

      for (const status of invalidStatuses) {
        const dto = plainToClass(CreateTaskDto, {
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

  describe('Title validation', () => {
    it('should accept valid title lengths', async () => {
      const validTitles = [
        'A', // 1 character (minimum)
        'Test Task Title',
        'A'.repeat(200), // 200 characters (maximum)
      ];

      for (const title of validTitles) {
        const dto = plainToClass(CreateTaskDto, { title });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for invalid title lengths', async () => {
      const invalidTitles = [
        '', // Empty
        'A'.repeat(201), // Too long
      ];

      for (const title of invalidTitles) {
        const dto = plainToClass(CreateTaskDto, { title });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const titleError = errors.find(e => e.property === 'title');
        expect(titleError).toBeDefined();
      }
    });
  });

  describe('Description validation', () => {
    it('should accept valid descriptions', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        description: 'A detailed task description',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should accept empty description', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        description: '',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for description that is too long', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        description: 'A'.repeat(2001), // Too long
      });
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);
      const descError = errors.find(e => e.property === 'description');
      expect(descError).toBeDefined();
    });
  });

  describe('UUID validation', () => {
    it('should accept valid UUID for assigneeId', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        assigneeId: '550e8400-e29b-41d4-a716-446655440001',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for invalid UUID format', async () => {
      const invalidUUIDs = [
        'invalid-uuid',
        '123',
        'not-a-uuid-at-all',
        '550e8400-e29b-11d4-a716-446655440001', // v1 UUID
      ];

      for (const uuid of invalidUUIDs) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          assigneeId: uuid,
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
      const validPositions = [0, 1, 1.5, 100.25];

      for (const position of validPositions) {
        const dto = plainToClass(CreateTaskDto, {
          ...validBaseDto,
          position,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should fail validation for negative position', async () => {
      const dto = plainToClass(CreateTaskDto, {
        ...validBaseDto,
        position: -1,
      });
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);
      const positionError = errors.find(e => e.property === 'position');
      expect(positionError).toBeDefined();
    });
  });

  describe('Integration with real-world scenarios', () => {
    it('should handle typical API request data', async () => {
      const apiRequestData = {
        title: 'Implement user authentication',
        description:
          'Add JWT-based authentication system with login/logout functionality',
        priority: 'high', // lowercase from frontend
        status: 'TODO',
        dueDate: '2024-03-15T17:00:00.000Z',
        assigneeId: '123e4567-e89b-42d3-a456-426614174000',
      };

      const dto = plainToClass(CreateTaskDto, apiRequestData);
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.title).toBe(apiRequestData.title);
      expect(dto.description).toBe(apiRequestData.description);
      expect(dto.priority).toBe(Priority.HIGH); // normalised to uppercase
      expect(dto.status).toBe(TaskStatus.TODO);
      expect(dto.dueDate).toBe(apiRequestData.dueDate);
      expect(dto.assigneeId).toBe(apiRequestData.assigneeId);
    });

    it('should provide helpful error messages for common mistakes', async () => {
      const commonMistakes = {
        title: '', // Empty title
        priority: 'normal', // Invalid priority
        assigneeId: 'not-a-uuid', // Invalid UUID
        position: -5, // Negative position
      };

      const dto = plainToClass(CreateTaskDto, commonMistakes);
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);

      // Check each error has helpful constraint messages
      errors.forEach(error => {
        expect(error.constraints).toBeDefined();
        expect(Object.keys(error.constraints!)).toHaveLength(1);
      });
    });
  });

  describe('API Design validation', () => {
    it('should reject projectId in request body for project-scoped endpoints', async () => {
      const dtoWithProjectId = plainToClass(CreateTaskDto, {
        title: 'Test Task',
        projectId: '550e8400-e29b-41d4-a716-446655440000',
      });

      const errors = await validate(dtoWithProjectId);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');

      expect(projectIdErrors).toHaveLength(1);
      expect(
        projectIdErrors[0].constraints?.shouldNotExistInBody,
      ).toBeDefined();
      expect(projectIdErrors[0].constraints?.shouldNotExistInBody).toContain(
        'projectId should not be included in the request body for project-scoped task creation',
      );
    });

    it('should provide helpful error message explaining correct API usage', async () => {
      const dtoWithProjectId = plainToClass(CreateTaskDto, {
        title: 'Test Task',
        projectId: '550e8400-e29b-41d4-a716-446655440000',
      });

      const errors = await validate(dtoWithProjectId);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');

      expect(projectIdErrors[0].constraints?.shouldNotExistInBody).toContain(
        'Use POST /api/v1/tasks if you need to specify projectId in the body',
      );
    });

    it('should pass validation when projectId is not provided', async () => {
      const dtoWithoutProjectId = plainToClass(CreateTaskDto, {
        title: 'Test Task',
        description: 'Test description',
      });

      const errors = await validate(dtoWithoutProjectId);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');

      expect(projectIdErrors).toHaveLength(0);
    });

    it('should reject projectId even when undefined is explicitly provided', async () => {
      const dtoWithUndefinedProjectId = plainToClass(CreateTaskDto, {
        title: 'Test Task',
        projectId: undefined,
      });

      // Note: class-transformer may skip undefined values, but if they're present,
      // they should be caught by validation
      const errors = await validate(dtoWithUndefinedProjectId);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');

      // This should pass since undefined is valid for our ShouldNotExistInBody decorator
      expect(projectIdErrors).toHaveLength(0);
    });
  });
});
