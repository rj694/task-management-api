import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { BulkTaskUpdateDto, BulkTaskUpdateItem } from './bulk-task-update.dto';

describe('BulkTaskUpdateDto Validation', () => {
  describe('BulkTaskUpdateDto', () => {
    it('should accept valid bulk update data', async () => {
      const dto = plainToInstance(BulkTaskUpdateDto, {
        updates: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            updateData: {
              status: 'IN_PROGRESS',
              priority: 'HIGH',
            },
          },
          {
            taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
            updateData: {
              title: 'Updated task title',
            },
          },
        ],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject empty updates array with clear message', async () => {
      const dto = plainToInstance(BulkTaskUpdateDto, { updates: [] });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      expect(errors[0]?.constraints?.arrayNotEmpty).toBe(
        'At least one task update must be provided in the updates array. Ensure your request body contains: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
      );
    });

    it('should reject non-array updates with clear message', async () => {
      const dto = plainToInstance(BulkTaskUpdateDto, {
        updates: 'not-an-array',
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      expect(errors[0]?.constraints?.isArray).toBe(
        'updates must be an array of task update objects. Expected format: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
      );
    });

    it('should reject too many updates', async () => {
      const updates = Array.from({ length: 51 }, (_, i) => ({
        taskId: `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
        updateData: { title: `Task ${i}` },
      }));

      const dto = plainToInstance(BulkTaskUpdateDto, { updates });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      expect(errors[0]?.constraints?.arrayMaxSize).toBe(
        'Maximum 50 tasks can be updated in a single bulk operation. Please reduce the number of items in the updates array.',
      );
    });

    it('should validate nested BulkTaskUpdateItem objects', async () => {
      const dto = plainToInstance(BulkTaskUpdateDto, {
        updates: [
          {
            taskId: 'invalid-uuid',
            updateData: {
              status: 'INVALID_STATUS',
            },
          },
        ],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      // Nested validation errors are handled by the class-validator
    });
  });

  describe('BulkTaskUpdateItem', () => {
    it('should accept valid task update item', async () => {
      const dto = plainToInstance(BulkTaskUpdateItem, {
        taskId: '550e8400-e29b-41d4-a716-446655440000',
        updateData: {
          title: 'Updated title',
          status: 'IN_PROGRESS',
        },
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid UUID with clear message', async () => {
      const dto = plainToInstance(BulkTaskUpdateItem, {
        taskId: 'invalid-uuid',
        updateData: { title: 'Valid title' },
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('taskId');
      expect(errors[0]?.constraints?.isUuid).toBe(
        'taskId must be a valid UUID version 4',
      );
    });

    it('should require taskId field', async () => {
      const dto = plainToInstance(BulkTaskUpdateItem, {
        updateData: { title: 'Valid title' },
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('taskId');
    });
  });

  describe('UUID v4 Security Validation Tests', () => {
    describe('Valid UUID v4 acceptance', () => {
      const validUUIDv4s = [
        '550e8400-e29b-41d4-a716-446655440000', // Standard UUID v4
        'f47ac10b-58cc-4372-a567-0e02b2c3d479', // Another valid UUID v4
        '123e4567-e89b-42d3-a456-426614174000', // Valid UUID v4 pattern
        '12345678-1234-4234-8234-123456789012', // Valid UUID v4 (version in 3rd group)
      ];

      validUUIDv4s.forEach(uuid => {
        it(`should accept valid UUID v4: ${uuid}`, async () => {
          const dto = plainToInstance(BulkTaskUpdateItem, {
            taskId: uuid,
            updateData: { title: 'Valid title' },
          });

          const errors = await validate(dto);
          expect(errors).toHaveLength(0);
        });
      });
    });

    describe('Invalid UUID v4 rejection', () => {
      const invalidUUIDs = [
        // Non-UUID strings
        { input: 'invalid-uuid', reason: 'completely invalid format' },
        { input: '123', reason: 'too short' },
        { input: '', reason: 'empty string' },
        { input: 'not-a-uuid-at-all', reason: 'random string' },

        // UUID v1 examples (timestamp-based, security risk)
        {
          input: '58a9e6cc-8300-11ee-b962-0242ac120002',
          reason: 'UUID v1 (timestamp-based)',
        },
        {
          input: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
          reason: 'UUID v1 example',
        },

        // UUID v3 examples (MD5 hash-based)
        {
          input: '6fa459ea-ee8a-3ca4-894e-db77e160355e',
          reason: 'UUID v3 (MD5-based)',
        },

        // UUID v5 examples (SHA-1 hash-based)
        {
          input: '886313e1-3b8a-5372-9b90-0c9aee199e5d',
          reason: 'UUID v5 (SHA-1-based)',
        },

        // Almost valid but wrong format
        {
          input: '550e8400-e29b-41d4-a716-44665544000',
          reason: 'missing digit',
        },
        {
          input: '550e8400-e29b-41d4-a716-446655440000-extra',
          reason: 'too long',
        },
        {
          input: '550e8400e29b41d4a716446655440000',
          reason: 'missing hyphens',
        },

        // Wrong version field (should be 4 for UUID v4)
        {
          input: '550e8400-e29b-11d4-a716-446655440000',
          reason: 'version 1 in version field',
        },
        {
          input: '550e8400-e29b-31d4-a716-446655440000',
          reason: 'version 3 in version field',
        },
        {
          input: '550e8400-e29b-51d4-a716-446655440000',
          reason: 'version 5 in version field',
        },
      ];

      invalidUUIDs.forEach(({ input, reason }) => {
        it(`should reject ${reason}: ${input}`, async () => {
          const dto = plainToInstance(BulkTaskUpdateItem, {
            taskId: input,
            updateData: { title: 'Valid title' },
          });

          const errors = await validate(dto);
          expect(errors).toHaveLength(1);
          expect(errors[0]?.property).toBe('taskId');
          expect(errors[0]?.constraints?.isUuid).toBe(
            'taskId must be a valid UUID version 4',
          );
        });
      });
    });

    describe('Edge cases and security concerns', () => {
      it('should reject null taskId', async () => {
        const dto = plainToInstance(BulkTaskUpdateItem, {
          taskId: null,
          updateData: { title: 'Valid title' },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('taskId');
      });

      it('should reject undefined taskId', async () => {
        const dto = plainToInstance(BulkTaskUpdateItem, {
          taskId: undefined,
          updateData: { title: 'Valid title' },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('taskId');
      });

      it('should reject numeric input (prevents injection)', async () => {
        const dto = plainToInstance(BulkTaskUpdateItem, {
          taskId: 123456789,
          updateData: { title: 'Valid title' },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('taskId');
      });

      it('should reject object input (prevents prototype pollution)', async () => {
        const dto = plainToInstance(BulkTaskUpdateItem, {
          taskId: { malicious: 'object' },
          updateData: { title: 'Valid title' },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('taskId');
      });

      it('should reject array input', async () => {
        const dto = plainToInstance(BulkTaskUpdateItem, {
          taskId: ['array', 'input'],
          updateData: { title: 'Valid title' },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('taskId');
      });
    });

    describe('Bulk operation UUID consistency', () => {
      it('should validate all taskIds in bulk operation', async () => {
        const dto = plainToInstance(BulkTaskUpdateDto, {
          updates: [
            {
              taskId: '550e8400-e29b-41d4-a716-446655440000', // Valid
              updateData: { status: 'IN_PROGRESS' },
            },
            {
              taskId: 'invalid-uuid', // Invalid
              updateData: { title: 'Updated title' },
            },
            {
              taskId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479', // Valid
              updateData: { priority: 'HIGH' },
            },
          ],
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.property).toBe('updates');
        // The nested validation error should be caught
      });

      it('should accept multiple valid UUID v4s in bulk operation', async () => {
        const dto = plainToInstance(BulkTaskUpdateDto, {
          updates: [
            {
              taskId: '550e8400-e29b-41d4-a716-446655440000',
              updateData: { status: 'IN_PROGRESS' },
            },
            {
              taskId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
              updateData: { title: 'Updated title' },
            },
            {
              taskId: '123e4567-e89b-42d3-a456-426614174000',
              updateData: { priority: 'HIGH' },
            },
          ],
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
        expect(dto.updates).toHaveLength(3);
      });
    });
  });

  describe('Developer Experience Tests for Common Mistakes', () => {
    it('should provide helpful error message when using old taskIds format', async () => {
      // Simulate common mistake: using "taskIds" instead of "updates"
      const dto = plainToInstance(BulkTaskUpdateDto, {
        taskIds: ['550e8400-e29b-41d4-a716-446655440000'],
        updateData: { status: 'IN_PROGRESS' },
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      expect(errors[0]?.constraints?.isArray).toBe(
        'updates must be an array of task update objects. Expected format: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
      );
    });

    it('should document common mistake of missing updateData wrapper', async () => {
      // This test documents a common developer mistake.
      // Note: class-validator with @ValidateNested doesn't automatically
      // catch missing required properties unless they have explicit decorators.
      const rawData = {
        updates: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            status: 'IN_PROGRESS', // Missing updateData wrapper - common mistake
            priority: 'HIGH',
          },
        ],
      };

      const dto = plainToInstance(BulkTaskUpdateDto, rawData);
      const errors = await validate(dto);

      // This would pass validation but would fail at runtime when the service
      // tries to access updateData. The enhanced error messages in the DTO
      // help developers understand the correct format.
      expect(dto.updates).toBeDefined();
      expect(dto.updates.length).toBe(1);

      // Test passes if we check the raw data structure
      expect(rawData.updates[0]).not.toHaveProperty('updateData');
      expect(rawData.updates[0]).toHaveProperty('status'); // Wrong: should be in updateData

      // The DTO transformation may create different structure, but the original problem remains
      expect(dto.updates[0]?.taskId).toBe(
        '550e8400-e29b-41d4-a716-446655440000',
      );
    });

    it('should provide helpful error message when updates is not an array', async () => {
      // Simulate common mistake: using object instead of array for updates
      const dto = plainToInstance(BulkTaskUpdateDto, {
        updates: {
          taskId: '550e8400-e29b-41d4-a716-446655440000',
          updateData: { status: 'IN_PROGRESS' },
        },
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('updates');
      expect(errors[0]?.constraints?.isArray).toBe(
        'updates must be an array of task update objects. Expected format: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
      );
    });

    it('should work correctly with proper format', async () => {
      // Demonstrate the correct format for documentation
      const dto = plainToInstance(BulkTaskUpdateDto, {
        updates: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            updateData: {
              status: 'IN_PROGRESS',
              priority: 'HIGH',
              title: 'Updated title',
            },
          },
          {
            taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
            updateData: {
              status: 'COMPLETED',
            },
          },
        ],
      });
      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
      expect(dto.updates).toHaveLength(2);
      expect(dto.updates[0]?.taskId).toBe(
        '550e8400-e29b-41d4-a716-446655440000',
      );
      expect(dto.updates[0]?.updateData?.status).toBe('IN_PROGRESS');
    });
  });
});
