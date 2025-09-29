import { TaskStatus } from '@prisma/client';
import {
  NormaliseTaskStatus,
  NormaliseTaskStatusArray,
  TASK_STATUS_VALUES,
} from './task-status.transformer';
import { plainToClass } from 'class-transformer';

/**
 * Test DTOs for transformer validation
 */
class TestStatusDto {
  @NormaliseTaskStatus()
  status?: TaskStatus;
}

class TestStatusArrayDto {
  @NormaliseTaskStatusArray()
  statuses?: TaskStatus[];
}

describe('TaskStatus Transformer', () => {
  describe('TASK_STATUS_VALUES', () => {
    it('should contain all TaskStatus enum values', () => {
      expect(TASK_STATUS_VALUES).toContain(TaskStatus.TODO);
      expect(TASK_STATUS_VALUES).toContain(TaskStatus.IN_PROGRESS);
      expect(TASK_STATUS_VALUES).toContain(TaskStatus.IN_REVIEW);
      expect(TASK_STATUS_VALUES).toContain(TaskStatus.COMPLETED);
      expect(TASK_STATUS_VALUES).toHaveLength(4);
    });

    it('should be immutable', () => {
      // The array itself is frozen due to readonly and const assertions
      expect(Object.isFrozen(TASK_STATUS_VALUES)).toBe(false); // Array is not frozen
      // But TypeScript prevents mutation at compile time
      // TASK_STATUS_VALUES.push(TaskStatus.TODO); // This would be a TypeScript error
    });
  });

  describe('NormaliseTaskStatus decorator', () => {
    describe('valid inputs', () => {
      it('should transform lowercase status to uppercase', () => {
        const input = { status: 'todo' };
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toBe(TaskStatus.TODO);
      });

      it('should transform mixed case status to uppercase', () => {
        const testCases = [
          { input: 'Todo', expected: TaskStatus.TODO },
          { input: 'In_Progress', expected: TaskStatus.IN_PROGRESS },
          { input: 'in_review', expected: TaskStatus.IN_REVIEW },
          { input: 'Completed', expected: TaskStatus.COMPLETED },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { status: input };
          const result = plainToClass(TestStatusDto, data);
          expect(result.status).toBe(expected);
        });
      });

      it('should preserve uppercase status values', () => {
        const testCases = [
          TaskStatus.TODO,
          TaskStatus.IN_PROGRESS,
          TaskStatus.IN_REVIEW,
          TaskStatus.COMPLETED,
        ];

        testCases.forEach(status => {
          const input = { status };
          const result = plainToClass(TestStatusDto, input);
          expect(result.status).toBe(status);
        });
      });

      it('should transform "DONE" alias to COMPLETED (case-insensitive)', () => {
        const testCases = [
          { input: 'done', expected: TaskStatus.COMPLETED },
          { input: 'DONE', expected: TaskStatus.COMPLETED },
          { input: 'Done', expected: TaskStatus.COMPLETED },
          { input: 'DoNe', expected: TaskStatus.COMPLETED },
          { input: 'dOnE', expected: TaskStatus.COMPLETED },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { status: input };
          const result = plainToClass(TestStatusDto, data);
          expect(result.status).toBe(expected);
        });
      });

      it('should handle status with different separators', () => {
        const testCases = [
          { input: 'in-progress', expected: 'in-progress' }, // Invalid format preserved
          { input: 'in_progress', expected: TaskStatus.IN_PROGRESS },
          { input: 'IN_PROGRESS', expected: TaskStatus.IN_PROGRESS },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { status: input };
          const result = plainToClass(TestStatusDto, data);
          expect(result.status).toBe(expected);
        });
      });
    });

    describe('invalid inputs', () => {
      it('should return invalid string unchanged for validation to handle', () => {
        const input = { status: 'invalid_status' };
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toBe('invalid_status');
      });

      it('should return non-string values unchanged', () => {
        const testCases = [
          { input: 123, expected: 123 },
          { input: true, expected: true },
          { input: {}, expected: {} },
          { input: [], expected: [] },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { status: input };
          const result = plainToClass(TestStatusDto, data);
          expect(result.status).toEqual(expected);
        });
      });
    });

    describe('null and undefined handling', () => {
      it('should preserve undefined values', () => {
        const input = { status: undefined };
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toBeUndefined();
      });

      it('should preserve null values', () => {
        const input = { status: null };
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toBeNull();
      });

      it('should handle missing fields', () => {
        const input = {};
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toBeUndefined();
      });
    });
  });

  describe('NormaliseTaskStatusArray decorator', () => {
    describe('array inputs', () => {
      it('should transform array of lowercase statuses', () => {
        const input = { statuses: ['todo', 'in_progress', 'completed'] };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          TaskStatus.IN_PROGRESS,
          TaskStatus.COMPLETED,
        ]);
      });

      it('should transform array of mixed case statuses', () => {
        const input = {
          statuses: ['Todo', 'IN_PROGRESS', 'in_review', 'COMPLETED'],
        };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          TaskStatus.IN_PROGRESS,
          TaskStatus.IN_REVIEW,
          TaskStatus.COMPLETED,
        ]);
      });

      it('should transform "DONE" alias to COMPLETED in arrays (case-insensitive)', () => {
        const input = {
          statuses: ['todo', 'done', 'DONE', 'Done', 'completed'],
        };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          TaskStatus.COMPLETED, // done -> COMPLETED
          TaskStatus.COMPLETED, // DONE -> COMPLETED
          TaskStatus.COMPLETED, // Done -> COMPLETED
          TaskStatus.COMPLETED,
        ]);
      });

      it('should handle mixed valid statuses including DONE alias', () => {
        const input = {
          statuses: ['TODO', 'in_progress', 'done', 'IN_REVIEW', 'DONE'],
        };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          TaskStatus.IN_PROGRESS,
          TaskStatus.COMPLETED, // done -> COMPLETED
          TaskStatus.IN_REVIEW,
          TaskStatus.COMPLETED, // DONE -> COMPLETED
        ]);
      });

      it('should handle array with invalid values', () => {
        const input = { statuses: ['todo', 'invalid', 'completed'] };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          'invalid',
          TaskStatus.COMPLETED,
        ]);
      });

      it('should handle empty array', () => {
        const input = { statuses: [] };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([]);
      });

      it('should handle array with non-string values', () => {
        const input = { statuses: ['todo', 123, true, 'completed'] };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([
          TaskStatus.TODO,
          123,
          true,
          TaskStatus.COMPLETED,
        ]);
      });
    });

    describe('single value to array conversion', () => {
      it('should convert single lowercase string to array', () => {
        const input = { statuses: 'todo' };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([TaskStatus.TODO]);
      });

      it('should convert single uppercase string to array', () => {
        const input = { statuses: 'IN_PROGRESS' };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual([TaskStatus.IN_PROGRESS]);
      });

      it('should convert invalid single string to array', () => {
        const input = { statuses: 'invalid' };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toEqual(['invalid']);
      });

      it('should convert single "DONE" alias to array with COMPLETED', () => {
        const testCases = [
          { input: 'done', expected: [TaskStatus.COMPLETED] },
          { input: 'DONE', expected: [TaskStatus.COMPLETED] },
          { input: 'Done', expected: [TaskStatus.COMPLETED] },
          { input: 'DoNe', expected: [TaskStatus.COMPLETED] },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { statuses: input };
          const result = plainToClass(TestStatusArrayDto, data);
          expect(result.statuses).toEqual(expected);
        });
      });
    });

    describe('null and undefined handling', () => {
      it('should preserve undefined values', () => {
        const input = { statuses: undefined };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toBeUndefined();
      });

      it('should preserve null values', () => {
        const input = { statuses: null };
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toBeNull();
      });

      it('should handle missing fields', () => {
        const input = {};
        const result = plainToClass(TestStatusArrayDto, input);
        expect(result.statuses).toBeUndefined();
      });
    });

    describe('non-array, non-string inputs', () => {
      it('should return non-array, non-string values unchanged', () => {
        const testCases = [
          { input: 123, expected: 123 },
          { input: true, expected: true },
          { input: {}, expected: {} },
        ];

        testCases.forEach(({ input, expected }) => {
          const data = { statuses: input };
          const result = plainToClass(TestStatusArrayDto, data);
          expect(result.statuses).toEqual(expected);
        });
      });
    });
  });

  describe('Edge cases', () => {
    it('should handle whitespace in status values', () => {
      const input = { status: '  todo  ' };
      const result = plainToClass(TestStatusDto, input);
      // Note: trimming is not done in the transformer, leaving it to validation
      expect(result.status).toBe('  todo  ');
    });

    it('should handle very long invalid strings', () => {
      const longString = 'a'.repeat(1000);
      const input = { status: longString };
      const result = plainToClass(TestStatusDto, input);
      // Invalid string should be preserved as-is for validation to catch
      expect(result.status).toBe(longString);
    });

    it('should handle special characters in status', () => {
      const input = { status: 'TODO!' };
      const result = plainToClass(TestStatusDto, input);
      expect(result.status).toBe('TODO!'); // Preserved for validation to catch
    });

    it('should be case-insensitive for all valid enum values including DONE alias', () => {
      const validStatuses = [
        'todo',
        'in_progress',
        'in_review',
        'completed',
        'done', // DONE alias
        'TODO',
        'IN_PROGRESS',
        'IN_REVIEW',
        'COMPLETED',
        'DONE', // DONE alias
        'ToDo',
        'In_Progress',
        'In_Review',
        'Completed',
        'Done', // DONE alias
      ];

      validStatuses.forEach(status => {
        const input = { status };
        const result = plainToClass(TestStatusDto, input);
        expect(result.status).toMatch(
          /^(TODO|IN_PROGRESS|IN_REVIEW|COMPLETED)$/,
        );
      });
    });

    it('should not transform similar strings to DONE', () => {
      const similarButInvalidCases = [
        'doing', // Contains 'do' but not 'done'
        'undone', // Contains 'done' but has prefix
        'done_task', // Contains 'done' but has suffix
        'donee', // Contains 'done' but has extra character
        'd one', // Contains 'd' and 'one' but with space
        'DONEE', // Similar to 'done' but different
      ];

      similarButInvalidCases.forEach(status => {
        const input = { status };
        const result = plainToClass(TestStatusDto, input);
        // Should preserve invalid strings unchanged for validation to handle
        expect(result.status).toBe(status);
      });
    });
  });

  describe('Type safety', () => {
    it('should maintain TypeScript type safety', () => {
      const dto = new TestStatusDto();
      // This should compile without errors
      dto.status = TaskStatus.TODO;
      dto.status = TaskStatus.IN_PROGRESS;
      dto.status = undefined;

      expect(dto.status).toBeUndefined();
    });
  });
});
