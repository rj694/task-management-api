import { plainToClass } from 'class-transformer';
import { TaskTemplateResponseDto } from './task-template-response.dto';
import { Priority } from '@prisma/client';

describe('TaskTemplateResponseDto', () => {
  describe('transform functions', () => {
    it('should transform tags correctly', () => {
      // Test array value
      const dto1 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        tags: ['tag1', 'tag2'],
      });
      expect(dto1.tags).toEqual(['tag1', 'tag2']);

      // Test JSON string value
      const dto2 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        tags: JSON.stringify(['tag3', 'tag4']),
      });
      expect(dto2.tags).toEqual(['tag3', 'tag4']);

      // Test invalid JSON string
      const dto3 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        tags: '{"invalid": json',
      });
      expect(dto3.tags).toBeUndefined();

      // Test null/undefined value
      const dto4 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        tags: null,
      });
      expect(dto4.tags).toBeUndefined();
    });

    it('should transform checklist correctly', () => {
      // Test array value
      const dto1 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        checklist: ['item1', 'item2'],
      });
      expect(dto1.checklist).toEqual(['item1', 'item2']);

      // Test JSON string value
      const dto2 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        checklist: JSON.stringify(['item3', 'item4']),
      });
      expect(dto2.checklist).toEqual(['item3', 'item4']);

      // Test invalid JSON
      const dto3 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        checklist: '{invalid json}',
      });
      expect(dto3.checklist).toBeUndefined();

      // Test null value
      const dto4 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        checklist: null,
      });
      expect(dto4.checklist).toBeUndefined();
    });

    it('should transform estimatedHours correctly', () => {
      // Test valid number
      const dto1 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        estimatedHours: 5,
      });
      expect(dto1.estimatedHours).toBe(5);

      // Test null value
      const dto2 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        estimatedHours: null,
      });
      expect(dto2.estimatedHours).toBeUndefined();
    });

    it('should transform projectId correctly', () => {
      // Test valid string
      const dto1 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        projectId: 'project-123',
      });
      expect(dto1.projectId).toBe('project-123');

      // Test null value (should become undefined)
      const dto2 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        projectId: null,
      });
      expect(dto2.projectId).toBeUndefined();
    });

    it('should transform project correctly', () => {
      // Test valid project object
      const mockProject = {
        id: 'project-123',
        name: 'Test Project',
        color: '#3b82f6',
      };

      const dto1 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        project: mockProject,
      });
      expect(dto1.project).toMatchObject(mockProject);

      // Test null value
      const dto2 = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        project: null,
      });
      expect(dto2.project).toBeUndefined();
    });

    it('should transform dates correctly', () => {
      const testDate = new Date('2023-01-01T00:00:00Z');

      const dto = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        createdAt: testDate.toISOString(),
        updatedAt: testDate.toISOString(),
      });

      expect(dto.createdAt).toBeInstanceOf(Date);
      expect(dto.updatedAt).toBeInstanceOf(Date);
    });

    it('should include createdBy user information', () => {
      const mockCreator = {
        id: 'user-123',
        email: 'user@example.com',
        username: 'testuser',
        first_name: 'John',
        last_name: 'Doe',
      };

      const dto = plainToClass(TaskTemplateResponseDto, {
        id: 'test-id',
        name: 'Test Template',
        priority: Priority.MEDIUM,
        createdBy: mockCreator,
      });

      expect(dto.createdBy).toMatchObject(mockCreator);
    });
  });

  describe('data transformation', () => {
    it('should properly transform complete template data', () => {
      const mockData = {
        id: 'template-123',
        name: 'Complete Template',
        description: 'A complete test template',
        priority: Priority.HIGH,
        category: 'Development',
        tags: JSON.stringify(['frontend', 'testing']),
        estimatedHours: 8,
        checklist: JSON.stringify(['Step 1', 'Step 2', 'Step 3']),
        isPublic: false,
        isActive: true,
        usageCount: 10,
        createdAt: new Date('2023-01-01T00:00:00.000Z'),
        updatedAt: new Date('2023-01-02T00:00:00.000Z'),
        projectId: 'project-123',
        createdById: 'user-123',
        project: {
          id: 'project-123',
          name: 'Test Project',
          color: '#3b82f6',
        },
        createdBy: {
          id: 'user-123',
          email: 'user@example.com',
          username: 'testuser',
          first_name: 'John',
          last_name: 'Doe',
        },
      };

      const dto = plainToClass(TaskTemplateResponseDto, mockData);

      expect(dto.id).toBe('template-123');
      expect(dto.name).toBe('Complete Template');
      expect(dto.description).toBe('A complete test template');
      expect(dto.priority).toBe(Priority.HIGH);
      expect(dto.category).toBe('Development');
      expect(dto.tags).toEqual(['frontend', 'testing']);
      expect(dto.estimatedHours).toBe(8);
      expect(dto.checklist).toEqual(['Step 1', 'Step 2', 'Step 3']);
      expect(dto.isPublic).toBe(false);
      expect(dto.isActive).toBe(true);
      expect(dto.usageCount).toBe(10);
      expect(dto.createdAt).toBeInstanceOf(Date);
      expect(dto.updatedAt).toBeInstanceOf(Date);
      expect(dto.projectId).toBe('project-123');
      expect(dto.createdById).toBe('user-123');
      expect(dto.project).toMatchObject(mockData.project);
      expect(dto.createdBy).toMatchObject(mockData.createdBy);
    });
  });
});
