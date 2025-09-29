import { Test, TestingModule } from '@nestjs/testing';
import { ActivityDiffService } from './activity-diff.service';

describe('ActivityDiffService', () => {
  let service: ActivityDiffService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ActivityDiffService],
    }).compile();

    service = module.get<ActivityDiffService>(ActivityDiffService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateDiff', () => {
    it('should detect no changes when states are identical', () => {
      const beforeState = {
        title: 'Test Task',
        description: 'Test description',
        status: 'TODO',
      };
      const afterState = {
        title: 'Test Task',
        description: 'Test description',
        status: 'TODO',
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(false);
      expect(result.changes).toHaveLength(0);
      expect(result.summary).toBe('No changes made to task');
    });

    it('should detect single field change', () => {
      const beforeState = {
        title: 'Old Title',
        description: 'Test description',
        status: 'TODO',
      };
      const afterState = {
        title: 'New Title',
        description: 'Test description',
        status: 'TODO',
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0]).toEqual({
        field: 'title',
        oldValue: 'Old Title',
        newValue: 'New Title',
        displayName: 'Title',
      });
      expect(result.summary).toBe(
        'Changed Title from "Old Title" to "New Title"',
      );
    });

    it('should detect multiple field changes', () => {
      const beforeState = {
        title: 'Old Title',
        description: 'Old description',
        status: 'TODO',
        priority: 'LOW',
      };
      const afterState = {
        title: 'New Title',
        description: 'New description',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(4);
      expect(result.summary).toContain('Updated title and 3 other fields');
    });

    it('should exclude configured fields from diff', () => {
      const beforeState = {
        title: 'Test Task',
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        position: 1,
      };
      const afterState = {
        title: 'Test Task',
        created_at: new Date('2024-01-02T00:00:00Z'),
        updated_at: new Date('2024-01-02T00:00:00Z'),
        position: 2,
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(false);
      expect(result.changes).toHaveLength(0);
    });

    it('should format date values correctly', () => {
      const beforeState = {
        due_date: null,
      };
      const afterState = {
        due_date: '2024-12-31T23:59:59Z',
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0]).toBeDefined();
      expect(result.changes[0]!.displayName).toBe('Due Date');
      expect(result.summary).toContain('Due Date');
    });

    it('should format boolean values correctly', () => {
      const beforeState = {
        is_archived: false,
      };
      const afterState = {
        is_archived: true,
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(1);
      expect(result.summary).toBe('Changed Status from "Active" to "Archived"');
    });

    it('should handle null and undefined values', () => {
      const beforeState = {
        description: null,
        assignee_id: undefined,
      };
      const afterState = {
        description: 'New description',
        assignee_id: 'user-123',
      };

      const result = service.generateDiff('Task', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(2);
    });

    it('should work with Project entities', () => {
      const beforeState = {
        name: 'Old Project',
        description: 'Old description',
        color: '#ff0000',
      };
      const afterState = {
        name: 'New Project',
        description: 'New description',
        color: '#00ff00',
      };

      const result = service.generateDiff('Project', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(3);
      expect(result.changes.some(c => c.displayName === 'Name')).toBe(true);
      expect(result.changes.some(c => c.displayName === 'Description')).toBe(
        true,
      );
      expect(result.changes.some(c => c.displayName === 'Colour')).toBe(true);
    });

    it('should work with User entities and exclude sensitive fields', () => {
      const beforeState = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        password: 'oldpassword',
        avatar_url: 'old-url',
      };
      const afterState = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        password: 'newpassword',
        avatar_url: 'new-url',
      };

      const result = service.generateDiff('User', beforeState, afterState);

      expect(result.hasChanges).toBe(true);
      expect(result.changes.length).toBeLessThan(5); // Should exclude password and avatar_url
      expect(result.changes.some(c => c.field === 'password')).toBe(false);
      expect(result.changes.some(c => c.field === 'avatar_url')).toBe(false);
    });

    it('should handle empty objects', () => {
      const result = service.generateDiff('Task', {}, {});

      expect(result.hasChanges).toBe(false);
      expect(result.changes).toHaveLength(0);
    });

    it('should handle unknown entity types gracefully', () => {
      const beforeState = { field1: 'value1' };
      const afterState = { field1: 'value2' };

      const result = service.generateDiff(
        'UnknownEntity',
        beforeState,
        afterState,
      );

      expect(result.hasChanges).toBe(true);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0]).toBeDefined();
      expect(result.changes[0]!.displayName).toBe('Field1'); // Formatted field name
    });
  });
});
