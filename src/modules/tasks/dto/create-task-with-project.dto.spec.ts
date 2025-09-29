import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskWithProjectDto } from './create-task-with-project.dto';
import { Priority, TaskStatus } from '@prisma/client';

describe('CreateTaskWithProjectDto', () => {
  const validBaseDto = {
    title: 'Test Task',
    projectId: '550e8400-e29b-41d4-a716-446655440000',
  };

  describe('Basic validation', () => {
    it('should validate a minimal valid DTO with required fields', async () => {
      const dto = plainToClass(CreateTaskWithProjectDto, validBaseDto);
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with all fields', async () => {
      const dto = plainToClass(CreateTaskWithProjectDto, {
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
      const dto = plainToClass(CreateTaskWithProjectDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440000',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const titleError = errors.find(e => e.property === 'title');
      expect(titleError).toBeDefined();
    });

    it('should fail validation without required projectId', async () => {
      const dto = plainToClass(CreateTaskWithProjectDto, {
        title: 'Test Task',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      const projectIdError = errors.find(e => e.property === 'projectId');
      expect(projectIdError).toBeDefined();
      // Should have both isNotEmpty and isUuid constraints when field is missing
      expect(
        projectIdError?.constraints?.isNotEmpty ||
          projectIdError?.constraints?.isUuid,
      ).toBeDefined();
    });

    it('should fail validation with both required fields missing', async () => {
      const dto = plainToClass(CreateTaskWithProjectDto, {});
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThanOrEqual(2);

      const titleError = errors.find(e => e.property === 'title');
      const projectIdError = errors.find(e => e.property === 'projectId');

      expect(titleError).toBeDefined();
      expect(projectIdError).toBeDefined();
    });
  });

  describe('ProjectId validation', () => {
    it('should accept valid UUID v4 for projectId', async () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440000',
        '123e4567-e89b-42d3-a456-426614174000',
        'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      ];

      for (const uuid of validUUIDs) {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          projectId: uuid,
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
        expect(dto.projectId).toBe(uuid);
      }
    });

    it('should fail validation for invalid UUID formats', async () => {
      const invalidUUIDs = [
        'invalid-uuid',
        '123',
        'not-a-uuid-at-all',
        '550e8400-e29b-11d4-a716-446655440001', // v1 UUID
        '', // empty string
      ];

      for (const uuid of invalidUUIDs) {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          title: 'Test Task',
          projectId: uuid,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const projectIdError = errors.find(e => e.property === 'projectId');
        expect(projectIdError).toBeDefined();
        expect(projectIdError?.constraints?.isUuid).toBeDefined();
      }
    });

    it('should fail validation for non-string projectId values', async () => {
      const invalidTypes = [123, true, [], {}, null];

      for (const value of invalidTypes) {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          title: 'Test Task',
          projectId: value,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const projectIdError = errors.find(e => e.property === 'projectId');
        expect(projectIdError).toBeDefined();
      }
    });

    it('should not allow undefined projectId', async () => {
      const dto = plainToClass(CreateTaskWithProjectDto, {
        title: 'Test Task',
        projectId: undefined,
      });
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);
      const projectIdError = errors.find(e => e.property === 'projectId');
      expect(projectIdError).toBeDefined();
    });
  });

  describe('Inherited field validation from CreateTaskDto', () => {
    describe('Priority validation (case-insensitive)', () => {
      it('should accept and normalise lowercase priority values', async () => {
        const testCases = [
          { input: 'low', expected: Priority.LOW },
          { input: 'medium', expected: Priority.MEDIUM },
          { input: 'high', expected: Priority.HIGH },
          { input: 'urgent', expected: Priority.URGENT },
        ];

        for (const { input, expected } of testCases) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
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
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            priority: input,
          });
          const errors = await validate(dto);

          expect(errors).toHaveLength(0);
          expect(dto.priority).toBe(expected);
        }
      });

      it('should fail validation for invalid priority values', async () => {
        const invalidValues = ['invalid', 'super_high', 'critical', 'normal'];

        for (const value of invalidValues) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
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

    describe('Status validation (case-insensitive)', () => {
      it('should accept and normalise lowercase status values', async () => {
        const testCases = [
          { input: 'todo', expected: TaskStatus.TODO },
          { input: 'in_progress', expected: TaskStatus.IN_PROGRESS },
          { input: 'in_review', expected: TaskStatus.IN_REVIEW },
          { input: 'completed', expected: TaskStatus.COMPLETED },
        ];

        for (const { input, expected } of testCases) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            status: input,
          });
          const errors = await validate(dto);

          expect(errors).toHaveLength(0);
          expect(dto.status).toBe(expected);
        }
      });

      it('should accept uppercase status values', async () => {
        const validStatuses = Object.values(TaskStatus);

        for (const status of validStatuses) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            status,
          });
          const errors = await validate(dto);
          expect(errors).toHaveLength(0);
          expect(dto.status).toBe(status);
        }
      });

      it('should fail validation for invalid status values', async () => {
        const invalidStatuses = [
          'INVALID',
          'PENDING',
          'CANCELLED',
          'DONE',
          'ARCHIVED',
        ];

        for (const status of invalidStatuses) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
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
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            title,
          });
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
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            title,
          });
          const errors = await validate(dto);

          expect(errors.length).toBeGreaterThan(0);
          const titleError = errors.find(e => e.property === 'title');
          expect(titleError).toBeDefined();
        }
      });
    });

    describe('Description validation', () => {
      it('should accept valid descriptions', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          description: 'A detailed task description',
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });

      it('should accept empty description', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          description: '',
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });

      it('should fail validation for description that is too long', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          description: 'A'.repeat(2001), // Too long
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const descError = errors.find(e => e.property === 'description');
        expect(descError).toBeDefined();
      });
    });

    describe('AssigneeId validation', () => {
      it('should accept valid UUID for assigneeId', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          assigneeId: '550e8400-e29b-41d4-a716-446655440001',
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });

      it('should fail validation for invalid assigneeId UUID format', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          assigneeId: 'invalid-uuid',
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const assigneeError = errors.find(e => e.property === 'assigneeId');
        expect(assigneeError).toBeDefined();
      });
    });

    describe('Position validation', () => {
      it('should accept valid position values', async () => {
        const validPositions = [0, 1, 1.5, 100.25];

        for (const position of validPositions) {
          const dto = plainToClass(CreateTaskWithProjectDto, {
            ...validBaseDto,
            position,
          });
          const errors = await validate(dto);
          expect(errors).toHaveLength(0);
        }
      });

      it('should fail validation for negative position', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          position: -1,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const positionError = errors.find(e => e.property === 'position');
        expect(positionError).toBeDefined();
      });
    });

    describe('Dependency IDs validation', () => {
      it('should accept valid array of dependency UUIDs', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          dependencyIds: [
            '550e8400-e29b-41d4-a716-446655440002',
            '550e8400-e29b-41d4-a716-446655440003',
          ],
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });

      it('should accept empty array of dependencies', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          dependencyIds: [],
        });
        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });

      it('should fail validation for array exceeding max size', async () => {
        const tooManyDependencies = Array(51)
          .fill(null)
          .map(
            (_, i) =>
              `550e8400-e29b-41d4-a716-4466554400${i.toString().padStart(2, '0')}`,
          );

        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          dependencyIds: tooManyDependencies,
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const dependencyError = errors.find(
          e => e.property === 'dependencyIds',
        );
        expect(dependencyError).toBeDefined();
      });

      it('should fail validation for invalid UUIDs in array', async () => {
        const dto = plainToClass(CreateTaskWithProjectDto, {
          ...validBaseDto,
          dependencyIds: ['invalid-uuid', 'not-a-uuid'],
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        const dependencyError = errors.find(
          e => e.property === 'dependencyIds',
        );
        expect(dependencyError).toBeDefined();
      });
    });
  });

  describe('Integration with real-world scenarios', () => {
    it('should handle typical flat endpoint API request', async () => {
      const apiRequestData = {
        projectId: '550e8400-e29b-41d4-a716-446655440000',
        title: 'Implement user authentication',
        description:
          'Add JWT-based authentication system with login/logout functionality',
        priority: 'high', // lowercase from frontend
        status: 'TODO',
        dueDate: '2024-03-15T17:00:00.000Z',
        assigneeId: '123e4567-e89b-42d3-a456-426614174000',
      };

      const dto = plainToClass(CreateTaskWithProjectDto, apiRequestData);
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.projectId).toBe(apiRequestData.projectId);
      expect(dto.title).toBe(apiRequestData.title);
      expect(dto.description).toBe(apiRequestData.description);
      expect(dto.priority).toBe(Priority.HIGH); // normalised to uppercase
      expect(dto.status).toBe(TaskStatus.TODO);
      expect(dto.dueDate).toBe(apiRequestData.dueDate);
      expect(dto.assigneeId).toBe(apiRequestData.assigneeId);
    });

    it('should properly validate minimal required data', async () => {
      const minimalData = {
        projectId: '550e8400-e29b-41d4-a716-446655440000',
        title: 'Quick task',
      };

      const dto = plainToClass(CreateTaskWithProjectDto, minimalData);
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.projectId).toBe(minimalData.projectId);
      expect(dto.title).toBe(minimalData.title);
      expect(dto.priority).toBeUndefined();
      expect(dto.status).toBeUndefined();
      expect(dto.description).toBeUndefined();
    });

    it('should provide helpful error messages for common mistakes', async () => {
      const commonMistakes = {
        title: '', // Empty title
        projectId: 'not-a-uuid', // Invalid UUID
        priority: 'normal', // Invalid priority
        assigneeId: 'also-not-a-uuid', // Invalid UUID
        position: -5, // Negative position
      };

      const dto = plainToClass(CreateTaskWithProjectDto, commonMistakes);
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);

      // Check that we have errors for each invalid field
      const titleError = errors.find(e => e.property === 'title');
      const projectIdError = errors.find(e => e.property === 'projectId');
      const priorityError = errors.find(e => e.property === 'priority');
      const assigneeError = errors.find(e => e.property === 'assigneeId');
      const positionError = errors.find(e => e.property === 'position');

      expect(titleError).toBeDefined();
      expect(projectIdError).toBeDefined();
      expect(priorityError).toBeDefined();
      expect(assigneeError).toBeDefined();
      expect(positionError).toBeDefined();
    });
  });

  describe('DTO inheritance verification', () => {
    it('should properly inherit all validation from CreateTaskDto', async () => {
      // This test ensures that all inherited fields work correctly
      const fullDto = plainToClass(CreateTaskWithProjectDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440000',
        title: 'Comprehensive test',
        description: 'Testing all inherited fields',
        priority: Priority.URGENT,
        status: TaskStatus.IN_PROGRESS,
        dueDate: '2024-12-31T23:59:59.000Z',
        assigneeId: '660e8400-e29b-41d4-a716-446655440001',
        position: 10.5,
        dependencyIds: [
          '770e8400-e29b-41d4-a716-446655440001',
          '880e8400-e29b-41d4-a716-446655440001',
        ],
      });

      const errors = await validate(fullDto);
      expect(errors).toHaveLength(0);

      // Verify all fields are present and correct
      expect(fullDto.projectId).toBeDefined();
      expect(fullDto.title).toBeDefined();
      expect(fullDto.description).toBeDefined();
      expect(fullDto.priority).toBe(Priority.URGENT);
      expect(fullDto.status).toBe(TaskStatus.IN_PROGRESS);
      expect(fullDto.dueDate).toBeDefined();
      expect(fullDto.assigneeId).toBeDefined();
      expect(fullDto.position).toBe(10.5);
      expect(fullDto.dependencyIds).toHaveLength(2);
    });

    it('should require projectId unlike the parent CreateTaskDto', async () => {
      // This test verifies that projectId is required in this DTO
      // whereas it's optional/rejected in the parent CreateTaskDto
      const dtoWithoutProjectId = plainToClass(CreateTaskWithProjectDto, {
        title: 'Task without project ID',
        description: 'This should fail validation',
      });

      const errors = await validate(dtoWithoutProjectId);
      const projectIdError = errors.find(e => e.property === 'projectId');

      expect(projectIdError).toBeDefined();
      // Should have validation errors for missing required field
      expect(
        projectIdError?.constraints?.isNotEmpty ||
          projectIdError?.constraints?.isUuid,
      ).toBeDefined();
    });
  });
});
