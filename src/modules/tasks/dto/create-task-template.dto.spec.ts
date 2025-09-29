import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskTemplateDto } from './create-task-template.dto';
import { Priority, TaskStatus } from '@prisma/client';

describe('CreateTaskTemplateDto', () => {
  describe('transform functions', () => {
    it('should transform tags array correctly', () => {
      // Test array value
      const dto1 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        tags: ['tag1', 'tag2'],
      });
      expect(dto1.tags).toEqual(['tag1', 'tag2']);

      // Test JSON string value
      const dto2 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        tags: JSON.stringify(['tag3', 'tag4']),
      });
      expect(dto2.tags).toEqual(['tag3', 'tag4']);

      // Test plain string value
      const dto3 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        tags: 'single-tag',
      });
      expect(dto3.tags).toEqual(['single-tag']);

      // Test invalid JSON string
      const dto4 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        tags: '{"invalid": "json}',
      });
      expect(dto4.tags).toEqual(['{"invalid": "json}']);

      // Test undefined/null value
      const dto5 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        tags: undefined,
      });
      expect(dto5.tags).toBeUndefined();
    });

    it('should transform checklist array correctly', () => {
      // Test array value
      const dto1 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        checklist: ['item1', 'item2'],
      });
      expect(dto1.checklist).toEqual(['item1', 'item2']);

      // Test JSON string value
      const dto2 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        checklist: JSON.stringify(['item3', 'item4']),
      });
      expect(dto2.checklist).toEqual(['item3', 'item4']);

      // Test plain string value
      const dto3 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        checklist: 'single-item',
      });
      expect(dto3.checklist).toEqual(['single-item']);

      // Test invalid JSON string
      const dto4 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        checklist: '{"invalid": json',
      });
      expect(dto4.checklist).toEqual(['{"invalid": json']);

      // Test undefined value
      const dto5 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        checklist: undefined,
      });
      expect(dto5.checklist).toBeUndefined();
    });

    it('should transform boolean values correctly', () => {
      // Test isPublic boolean transforms
      const dto1 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isPublic: true,
      });
      expect(dto1.isPublic).toBe(true);

      const dto2 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isPublic: 'true',
      });
      expect(dto2.isPublic).toBe(true);

      const dto3 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isPublic: 'false',
      });
      expect(dto3.isPublic).toBe(false);

      const dto4 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isPublic: false,
      });
      expect(dto4.isPublic).toBe(false);

      // Test isActive boolean transforms
      const dto5 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isActive: 'true',
      });
      expect(dto5.isActive).toBe(true);

      const dto6 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isActive: 'false',
      });
      expect(dto6.isActive).toBe(false);

      // Test invalid boolean value (should pass through)
      const dto7 = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        isActive: 'invalid' as unknown,
      });
      expect(dto7.isActive).toBe('invalid');
    });
  });

  describe('validation', () => {
    it('should validate required fields', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {});
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('name');
    });

    it('should validate valid data', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Valid Template',
        description: 'A valid description',
        priority: Priority.HIGH,
        category: 'Development',
        tags: ['tag1', 'tag2'],
        estimated_hours: 5,
        checklist: ['item1', 'item2'],
        isPublic: false,
        is_active: true,
        project_id: '550e8400-e29b-41d4-a716-446655440000',
        defaultTitle: 'Default Task Title',
        defaultDescription: 'Default task description from template',
        defaultStatus: TaskStatus.TODO,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate field constraints', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'x'.repeat(101), // Too long
        description: 'x'.repeat(501), // Too long
        category: 'x'.repeat(51), // Too long
        tags: ['x'.repeat(31)], // Tag too long
        estimatedHours: 1001, // Too high
        checklist: ['x'.repeat(201)], // Checklist item too long
        defaultTitle: 'x'.repeat(201), // Too long
        defaultDescription: 'x'.repeat(2001), // Too long
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);

      const properties = errors.map(e => e.property);
      expect(properties).toContain('name');
      expect(properties).toContain('description');
      expect(properties).toContain('category');
      expect(properties).toContain('tags');
      expect(properties).toContain('estimatedHours');
      expect(properties).toContain('checklist');
      expect(properties).toContain('defaultTitle');
      expect(properties).toContain('defaultDescription');
    });

    it('should validate priority enum', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        priority: 'INVALID_PRIORITY' as unknown,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('priority');
    });

    it('should validate UUID format for projectId', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        projectId: 'invalid-uuid',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('projectId');
    });

    it('should validate defaultStatus enum', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        defaultStatus: 'INVALID_STATUS' as unknown,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('defaultStatus');
    });

    it('should validate default title and description fields', async () => {
      const validDto = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        defaultTitle: 'Valid Default Title',
        defaultDescription: 'Valid default description',
        defaultStatus: TaskStatus.IN_PROGRESS,
      });

      const validErrors = await validate(validDto);
      expect(validErrors).toHaveLength(0);

      // Test empty string (should be valid as fields are optional)
      const emptyDto = plainToClass(CreateTaskTemplateDto, {
        name: 'Test Template',
        defaultTitle: '',
        defaultDescription: '',
      });

      const emptyErrors = await validate(emptyDto);
      const titleErrors = emptyErrors.filter(
        e => e.property === 'defaultTitle',
      );
      const descErrors = emptyErrors.filter(
        e => e.property === 'defaultDescription',
      );

      // Empty strings should be valid for optional fields
      expect(titleErrors.length).toBe(0);
      expect(descErrors.length).toBe(0);
    });

    it('should validate complete template with all default fields', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Comprehensive Template',
        description: 'A template with all default fields configured',
        priority: Priority.HIGH,
        category: 'Development',
        tags: ['development', 'backend', 'api'],
        estimatedHours: 8,
        checklist: ['Review requirements', 'Implement feature', 'Write tests'],
        isPublic: false,
        isActive: true,
        defaultTitle: 'Default Task from Template',
        defaultDescription:
          'This task was created from a template with predefined values',
        defaultStatus: TaskStatus.TODO,
        projectId: '550e8400-e29b-41d4-a716-446655440000',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle undefined default fields gracefully', async () => {
      const dto = plainToClass(CreateTaskTemplateDto, {
        name: 'Simple Template',
        defaultTitle: undefined,
        defaultDescription: undefined,
        defaultStatus: undefined,
      });

      const errors = await validate(dto);
      // Should only have validation error for missing name if anything
      expect(errors).toHaveLength(0);
    });

    it('should validate all enum values for defaultStatus', async () => {
      const statusValues = Object.values(TaskStatus);

      for (const status of statusValues) {
        const dto = plainToClass(CreateTaskTemplateDto, {
          name: 'Test Template',
          defaultStatus: status,
        });

        const errors = await validate(dto);
        const statusErrors = errors.filter(e => e.property === 'defaultStatus');
        expect(statusErrors).toHaveLength(0);
      }
    });
  });
});
