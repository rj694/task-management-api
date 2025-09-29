import {
  USER_FIELD_MAPPINGS,
  TASK_FIELD_MAPPINGS,
  PROJECT_FIELD_MAPPINGS,
  ALL_FIELD_MAPPINGS,
  getApiFieldName,
  getDatabaseFieldName,
  getFieldDescription,
  type ApiFieldName,
  type DatabaseFieldName,
  type FieldMapping,
} from './field-mappings.types';

describe('Field Mappings Types', () => {
  describe('USER_FIELD_MAPPINGS', () => {
    it('should contain all expected user field mappings', () => {
      const expectedMappings = [
        'firstName',
        'lastName',
        'avatarUrl',
        'isVerified',
        'isActive',
        'createdAt',
        'updatedAt',
      ];

      expectedMappings.forEach(key => {
        expect(USER_FIELD_MAPPINGS).toHaveProperty(key);
        expect(USER_FIELD_MAPPINGS[key]).toHaveProperty('api');
        expect(USER_FIELD_MAPPINGS[key]).toHaveProperty('database');
        expect(USER_FIELD_MAPPINGS[key]).toHaveProperty('description');
      });
    });

    it('should have correct field transformations for user fields', () => {
      expect(USER_FIELD_MAPPINGS.first_name!.api).toBe('firstName');
      expect(USER_FIELD_MAPPINGS.first_name!.database).toBe('first_name');
      expect(USER_FIELD_MAPPINGS.first_name!.description).toContain(
        'first name',
      );

      expect(USER_FIELD_MAPPINGS.last_name!.api).toBe('lastName');
      expect(USER_FIELD_MAPPINGS.last_name!.database).toBe('last_name');
      expect(USER_FIELD_MAPPINGS.last_name!.description).toContain('last name');

      expect(USER_FIELD_MAPPINGS.avatarUrl!.api).toBe('avatarUrl');
      expect(USER_FIELD_MAPPINGS.avatarUrl!.database).toBe('avatar_url');
      expect(USER_FIELD_MAPPINGS.avatarUrl!.description).toContain('avatar');

      expect(USER_FIELD_MAPPINGS.isVerified!.api).toBe('isVerified');
      expect(USER_FIELD_MAPPINGS.isVerified!.database).toBe('is_verified');
      expect(USER_FIELD_MAPPINGS.isVerified!.description).toContain('verified');

      expect(USER_FIELD_MAPPINGS.isActive!.api).toBe('isActive');
      expect(USER_FIELD_MAPPINGS.isActive!.database).toBe('is_active');
      expect(USER_FIELD_MAPPINGS.isActive!.description).toContain('active');

      expect(USER_FIELD_MAPPINGS.createdAt!.api).toBe('createdAt');
      expect(USER_FIELD_MAPPINGS.createdAt!.database).toBe('created_at');
      expect(USER_FIELD_MAPPINGS.createdAt!.description).toContain('creation');

      expect(USER_FIELD_MAPPINGS.updatedAt!.api).toBe('updatedAt');
      expect(USER_FIELD_MAPPINGS.updatedAt!.database).toBe('updated_at');
      expect(USER_FIELD_MAPPINGS.updatedAt!.description).toContain('updated');
    });
  });

  describe('TASK_FIELD_MAPPINGS', () => {
    it('should contain all expected task field mappings', () => {
      const expectedMappings = [
        'dueDate',
        'assigneeId',
        'creatorId',
        'projectId',
        'parentId',
        'completedAt',
        'isArchived',
        'createdAt',
        'updatedAt',
      ];

      expectedMappings.forEach(key => {
        expect(TASK_FIELD_MAPPINGS).toHaveProperty(key);
        expect(TASK_FIELD_MAPPINGS[key]).toHaveProperty('api');
        expect(TASK_FIELD_MAPPINGS[key]).toHaveProperty('database');
        expect(TASK_FIELD_MAPPINGS[key]).toHaveProperty('description');
      });
    });

    it('should have correct field transformations for task fields', () => {
      expect(TASK_FIELD_MAPPINGS.dueDate!.api).toBe('dueDate');
      expect(TASK_FIELD_MAPPINGS.dueDate!.database).toBe('due_date');
      expect(TASK_FIELD_MAPPINGS.dueDate!.description).toContain('due date');

      expect(TASK_FIELD_MAPPINGS.assigneeId!.api).toBe('assigneeId');
      expect(TASK_FIELD_MAPPINGS.assigneeId!.database).toBe('assignee_id');
      expect(TASK_FIELD_MAPPINGS.assigneeId!.description).toContain('assigned');

      expect(TASK_FIELD_MAPPINGS.creatorId!.api).toBe('creatorId');
      expect(TASK_FIELD_MAPPINGS.creatorId!.database).toBe('creator_id');
      expect(TASK_FIELD_MAPPINGS.creatorId!.description).toContain('created');

      expect(TASK_FIELD_MAPPINGS.projectId!.api).toBe('projectId');
      expect(TASK_FIELD_MAPPINGS.projectId!.database).toBe('project_id');
      expect(TASK_FIELD_MAPPINGS.projectId!.description).toContain('project');

      expect(TASK_FIELD_MAPPINGS.parentId!.api).toBe('parentId');
      expect(TASK_FIELD_MAPPINGS.parentId!.database).toBe('parent_id');
      expect(TASK_FIELD_MAPPINGS.parentId!.description).toContain('parent');

      expect(TASK_FIELD_MAPPINGS.completedAt!.api).toBe('completedAt');
      expect(TASK_FIELD_MAPPINGS.completedAt!.database).toBe('completed_at');
      expect(TASK_FIELD_MAPPINGS.completedAt!.description).toContain(
        'completion',
      );

      expect(TASK_FIELD_MAPPINGS.isArchived!.api).toBe('isArchived');
      expect(TASK_FIELD_MAPPINGS.isArchived!.database).toBe('is_archived');
      expect(TASK_FIELD_MAPPINGS.isArchived!.description).toContain('archived');
    });
  });

  describe('PROJECT_FIELD_MAPPINGS', () => {
    it('should contain all expected project field mappings', () => {
      const expectedMappings = [
        'ownerId',
        'isArchived',
        'createdAt',
        'updatedAt',
      ];

      expectedMappings.forEach(key => {
        expect(PROJECT_FIELD_MAPPINGS).toHaveProperty(key);
        expect(PROJECT_FIELD_MAPPINGS[key]).toHaveProperty('api');
        expect(PROJECT_FIELD_MAPPINGS[key]).toHaveProperty('database');
        expect(PROJECT_FIELD_MAPPINGS[key]).toHaveProperty('description');
      });
    });

    it('should have correct field transformations for project fields', () => {
      expect(PROJECT_FIELD_MAPPINGS.ownerId!.api).toBe('ownerId');
      expect(PROJECT_FIELD_MAPPINGS.ownerId!.database).toBe('owner_id');
      expect(PROJECT_FIELD_MAPPINGS.ownerId!.description).toContain('owns');

      expect(PROJECT_FIELD_MAPPINGS.isArchived!.api).toBe('isArchived');
      expect(PROJECT_FIELD_MAPPINGS.isArchived!.database).toBe('is_archived');
      expect(PROJECT_FIELD_MAPPINGS.isArchived!.description).toContain(
        'archived',
      );
    });
  });

  describe('ALL_FIELD_MAPPINGS', () => {
    it('should contain all mapping categories', () => {
      expect(ALL_FIELD_MAPPINGS).toHaveProperty('USER');
      expect(ALL_FIELD_MAPPINGS).toHaveProperty('TASK');
      expect(ALL_FIELD_MAPPINGS).toHaveProperty('PROJECT');

      expect(ALL_FIELD_MAPPINGS.USER).toBe(USER_FIELD_MAPPINGS);
      expect(ALL_FIELD_MAPPINGS.TASK).toBe(TASK_FIELD_MAPPINGS);
      expect(ALL_FIELD_MAPPINGS.PROJECT).toBe(PROJECT_FIELD_MAPPINGS);
    });
  });

  describe('utility functions', () => {
    describe('getApiFieldName', () => {
      it('should return correct API field names', () => {
        expect(getApiFieldName(USER_FIELD_MAPPINGS, 'firstName')).toBe(
          'firstName',
        );
        expect(getApiFieldName(TASK_FIELD_MAPPINGS, 'dueDate')).toBe('dueDate');
        expect(getApiFieldName(PROJECT_FIELD_MAPPINGS, 'ownerId')).toBe(
          'ownerId',
        );
      });

      it('should maintain type safety', () => {
        const apiField = getApiFieldName(USER_FIELD_MAPPINGS, 'firstName');
        expect(typeof apiField).toBe('string');
      });
    });

    describe('getDatabaseFieldName', () => {
      it('should return correct database field names', () => {
        expect(getDatabaseFieldName(USER_FIELD_MAPPINGS, 'firstName')).toBe(
          'first_name',
        );
        expect(getDatabaseFieldName(TASK_FIELD_MAPPINGS, 'dueDate')).toBe(
          'due_date',
        );
        expect(getDatabaseFieldName(PROJECT_FIELD_MAPPINGS, 'ownerId')).toBe(
          'owner_id',
        );
      });

      it('should maintain type safety', () => {
        const dbField = getDatabaseFieldName(USER_FIELD_MAPPINGS, 'firstName');
        expect(typeof dbField).toBe('string');
      });
    });

    describe('getFieldDescription', () => {
      it('should return correct field descriptions', () => {
        expect(getFieldDescription(USER_FIELD_MAPPINGS, 'firstName')).toContain(
          'first name',
        );
        expect(getFieldDescription(TASK_FIELD_MAPPINGS, 'dueDate')).toContain(
          'due date',
        );
        expect(
          getFieldDescription(PROJECT_FIELD_MAPPINGS, 'ownerId'),
        ).toContain('owns');
      });

      it('should return non-empty strings', () => {
        const description = getFieldDescription(
          USER_FIELD_MAPPINGS,
          'firstName',
        );
        expect(description).toBeTruthy();
        expect(description.length).toBeGreaterThan(0);
      });
    });
  });

  describe('branded types', () => {
    it('should distinguish between API and Database field names at type level', () => {
      // These tests ensure branded types work correctly at compile time
      const apiField: ApiFieldName = 'firstName' as ApiFieldName;
      const dbField: DatabaseFieldName = 'first_name' as DatabaseFieldName;

      // Runtime checks to ensure the values are as expected
      expect(apiField).toBe('firstName');
      expect(dbField).toBe('first_name');
      expect(typeof apiField).toBe('string');
      expect(typeof dbField).toBe('string');
    });

    it('should work with FieldMapping interface', () => {
      const customMapping: FieldMapping = {
        api: 'customField' as ApiFieldName,
        database: 'custom_field' as DatabaseFieldName,
        description: 'A custom field for testing',
      };

      expect(customMapping.api).toBe('customField');
      expect(customMapping.database).toBe('custom_field');
      expect(customMapping.description).toContain('custom field');
    });
  });

  describe('consistency checks', () => {
    it('should have consistent naming patterns across all mappings', () => {
      const checkNamingConsistency = (
        mappings: Record<string, FieldMapping>,
      ) => {
        Object.entries(mappings).forEach(([_key, mapping]) => {
          // API field should be camelCase
          expect(mapping.api).toMatch(/^[a-z][a-zA-Z0-9]*$/);

          // Database field should be snake_case
          expect(mapping.database).toMatch(/^[a-z][a-z0-9_]*$/);

          // Description should exist and be meaningful
          expect(mapping.description).toBeTruthy();
          expect(mapping.description.length).toBeGreaterThan(5);
        });
      };

      checkNamingConsistency(USER_FIELD_MAPPINGS);
      checkNamingConsistency(TASK_FIELD_MAPPINGS);
      checkNamingConsistency(PROJECT_FIELD_MAPPINGS);
    });

    it('should not have duplicate database field names across mappings', () => {
      const allDatabaseFields = [
        ...Object.values(USER_FIELD_MAPPINGS).map(m => m.database),
        ...Object.values(TASK_FIELD_MAPPINGS).map(m => m.database),
        ...Object.values(PROJECT_FIELD_MAPPINGS).map(m => m.database),
      ];

      // Common fields like created_at, updated_at appear multiple times, which is expected
      const duplicates = allDatabaseFields.filter(
        (field, index) => allDatabaseFields.indexOf(field) !== index,
      );

      // We expect some common fields to be duplicated
      const expectedDuplicates = ['created_at', 'updated_at', 'is_archived'];
      duplicates.forEach(duplicate => {
        expect(expectedDuplicates).toContain(duplicate);
      });
    });

    it('should not have duplicate API field names across mappings', () => {
      const allApiFields = [
        ...Object.values(USER_FIELD_MAPPINGS).map(m => m.api),
        ...Object.values(TASK_FIELD_MAPPINGS).map(m => m.api),
        ...Object.values(PROJECT_FIELD_MAPPINGS).map(m => m.api),
      ];

      // Common fields like createdAt, updatedAt appear multiple times, which is expected
      const duplicates = allApiFields.filter(
        (field, index) => allApiFields.indexOf(field) !== index,
      );

      // We expect some common fields to be duplicated
      const expectedDuplicates = ['createdAt', 'updatedAt', 'isArchived'];
      duplicates.forEach(duplicate => {
        expect(expectedDuplicates).toContain(duplicate);
      });
    });
  });
});
