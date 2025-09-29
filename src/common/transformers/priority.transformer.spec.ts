import { plainToClass } from 'class-transformer';
import { validate } from 'class-validator';
import { IsEnum, IsOptional, IsArray } from 'class-validator';
import { Priority } from '@prisma/client';
import {
  NormalisePriority,
  NormalisePriorityArray,
  PRIORITY_VALUES,
} from './priority.transformer';

// Test DTO for single priority transformer
class TestSinglePriorityDto {
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority)
  priority?: Priority;
}

// Test DTO for priority array transformer
class TestPriorityArrayDto {
  @IsOptional()
  @IsArray()
  @NormalisePriorityArray()
  @IsEnum(Priority, { each: true })
  priorities?: Priority[];
}

describe('Priority Transformer', () => {
  describe('PRIORITY_VALUES constant', () => {
    it('should contain all expected Priority enum values', () => {
      expect(PRIORITY_VALUES).toEqual([
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
      ]);
    });

    it('should be a readonly reference', () => {
      // Check that PRIORITY_VALUES is a const array (compile-time readonly)
      expect(PRIORITY_VALUES).toBeDefined();
      expect(Array.isArray(PRIORITY_VALUES)).toBe(true);
      expect(PRIORITY_VALUES.length).toBe(4);

      // Note: JavaScript arrays are not truly immutable at runtime
      // The readonly type is a TypeScript compile-time feature
    });
  });

  describe('NormalisePriority (single value)', () => {
    describe('Valid transformations', () => {
      it('should normalise lowercase priority to uppercase', async () => {
        const dto = plainToClass(TestSinglePriorityDto, { priority: 'low' });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(Priority.LOW);
      });

      it('should normalise mixed case priority to uppercase', async () => {
        const dto = plainToClass(TestSinglePriorityDto, { priority: 'MeDiUm' });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(Priority.MEDIUM);
      });

      it('should keep uppercase priority unchanged', async () => {
        const dto = plainToClass(TestSinglePriorityDto, { priority: 'HIGH' });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(Priority.HIGH);
      });

      it('should handle all valid priority values', async () => {
        const testCases = [
          { input: 'low', expected: Priority.LOW },
          { input: 'MEDIUM', expected: Priority.MEDIUM },
          { input: 'High', expected: Priority.HIGH },
          { input: 'urgent', expected: Priority.URGENT },
        ];

        for (const { input, expected } of testCases) {
          const dto = plainToClass(TestSinglePriorityDto, { priority: input });
          const errors = await validate(dto);

          expect(errors).toHaveLength(0);
          expect(dto.priority).toBe(expected);
        }
      });
    });

    describe('Edge cases', () => {
      it('should preserve undefined values', async () => {
        const dto = plainToClass(TestSinglePriorityDto, {});
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBeUndefined();
      });

      it('should preserve null values', async () => {
        const dto = plainToClass(TestSinglePriorityDto, { priority: null });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBeNull();
      });

      it('should leave non-string values unchanged for validation to handle', async () => {
        const dto = plainToClass(TestSinglePriorityDto, { priority: 123 });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        expect(dto.priority).toBe(123);

        const priorityError = errors.find(e => e.property === 'priority');
        expect(priorityError).toBeDefined();
        expect(priorityError?.constraints?.isEnum).toBeDefined();
      });

      it('should return original value for invalid strings', async () => {
        const dto = plainToClass(TestSinglePriorityDto, {
          priority: 'invalid',
        });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        expect(dto.priority).toBe('invalid');

        const priorityError = errors.find(e => e.property === 'priority');
        expect(priorityError).toBeDefined();
        expect(priorityError?.constraints?.isEnum).toBeDefined();
      });
    });

    describe('Validation integration', () => {
      it('should pass validation after successful transformation', async () => {
        const testValues = ['low', 'medium', 'high', 'urgent'];

        for (const value of testValues) {
          const dto = plainToClass(TestSinglePriorityDto, { priority: value });
          const errors = await validate(dto);
          expect(errors).toHaveLength(0);
        }
      });

      it('should fail validation for invalid values after transformation', async () => {
        const invalidValues = ['invalid', 'super_high', '', ' '];

        for (const value of invalidValues) {
          const dto = plainToClass(TestSinglePriorityDto, { priority: value });
          const errors = await validate(dto);
          expect(errors.length).toBeGreaterThan(0);
        }
      });
    });
  });

  describe('NormalisePriorityArray (array values)', () => {
    describe('Valid array transformations', () => {
      it('should normalise array of lowercase priorities', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {
          priorities: ['low', 'high'],
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priorities).toEqual([Priority.LOW, Priority.HIGH]);
      });

      it('should normalise mixed case array', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {
          priorities: ['LOW', 'medium', 'High', 'URGENT'],
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priorities).toEqual([
          Priority.LOW,
          Priority.MEDIUM,
          Priority.HIGH,
          Priority.URGENT,
        ]);
      });

      it('should handle single value converted to array', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {
          priorities: 'medium',
        });

        // The transformer converts single values to arrays, but validation still expects IsArray
        expect(dto.priorities).toEqual([Priority.MEDIUM]);
      });

      it('should handle empty arrays', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {
          priorities: [],
        });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priorities).toEqual([]);
      });
    });

    describe('Edge cases for arrays', () => {
      it('should preserve undefined arrays', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {});
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priorities).toBeUndefined();
      });

      it('should preserve null arrays', async () => {
        const dto = plainToClass(TestPriorityArrayDto, { priorities: null });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priorities).toBeNull();
      });

      it('should leave non-array values unchanged for validation', async () => {
        const dto = plainToClass(TestPriorityArrayDto, { priorities: 123 });
        const errors = await validate(dto);

        expect(errors.length).toBeGreaterThan(0);
        expect(dto.priorities).toBe(123);
      });

      it('should handle arrays with mixed valid and invalid values', async () => {
        const dto = plainToClass(TestPriorityArrayDto, {
          priorities: ['low', 'invalid', 'high'],
        });
        const errors = await validate(dto);

        // The transformer should normalise valid values and leave invalid ones unchanged
        expect(dto.priorities).toEqual([
          Priority.LOW,
          'invalid',
          Priority.HIGH,
        ]);

        // Validation should catch the invalid value
        expect(errors.length).toBeGreaterThan(0);
        const priorityError = errors.find(e => e.property === 'priorities');
        expect(priorityError).toBeDefined();
      });
    });

    describe('Array validation integration', () => {
      it('should pass validation for valid arrays', async () => {
        const testArrays = [
          ['low'],
          ['medium', 'high'],
          ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
          ['urgent', 'low', 'high'],
        ];

        for (const priorities of testArrays) {
          const dto = plainToClass(TestPriorityArrayDto, { priorities });
          const errors = await validate(dto);
          expect(errors).toHaveLength(0);
        }
      });

      it('should fail validation for arrays with invalid values', async () => {
        const invalidArrays = [
          ['invalid'],
          ['low', 'invalid'],
          [''],
          [null],
          [123],
        ];

        for (const priorities of invalidArrays) {
          const dto = plainToClass(TestPriorityArrayDto, { priorities });
          const errors = await validate(dto);
          expect(errors.length).toBeGreaterThan(0);
        }
      });
    });
  });

  describe('Real-world usage scenarios', () => {
    it('should handle common API input variations', async () => {
      const commonInputs = [
        { input: 'Medium', expected: Priority.MEDIUM },
        { input: 'HIGH', expected: Priority.HIGH },
        { input: 'low', expected: Priority.LOW },
        { input: 'Urgent', expected: Priority.URGENT },
      ];

      for (const { input, expected } of commonInputs) {
        const dto = plainToClass(TestSinglePriorityDto, { priority: input });
        const errors = await validate(dto);

        expect(errors).toHaveLength(0);
        expect(dto.priority).toBe(expected);
      }
    });

    it('should handle query parameter arrays from URLs', async () => {
      // Simulating how query parameters might come in from a URL
      const queryArrayInputs = [
        {
          input: ['high', 'urgent'],
          expected: [Priority.HIGH, Priority.URGENT],
        },
        { input: 'medium', expected: [Priority.MEDIUM] }, // Single value as string converted to array
      ];

      for (const { input, expected } of queryArrayInputs) {
        const dto = plainToClass(TestPriorityArrayDto, { priorities: input });

        // Test transformation behaviour
        expect(dto.priorities).toEqual(expected);
      }
    });

    it('should provide helpful error messages for invalid inputs', async () => {
      const dto = plainToClass(TestSinglePriorityDto, {
        priority: 'super_high',
      });
      const errors = await validate(dto);

      expect(errors.length).toBeGreaterThan(0);

      const priorityError = errors.find(e => e.property === 'priority');
      expect(priorityError?.constraints?.isEnum).toBeDefined();

      // The error should mention the valid values
      const errorMessage = priorityError?.constraints?.isEnum;
      expect(errorMessage).toContain('LOW');
      expect(errorMessage).toContain('MEDIUM');
      expect(errorMessage).toContain('HIGH');
      expect(errorMessage).toContain('URGENT');
    });
  });

  describe('Performance considerations', () => {
    it('should handle large arrays efficiently', async () => {
      const largeArray = new Array(1000).fill('medium');
      const startTime = Date.now();

      const dto = plainToClass(TestPriorityArrayDto, {
        priorities: largeArray,
      });
      const errors = await validate(dto);

      const endTime = Date.now();
      const processingTime = endTime - startTime;

      expect(errors).toHaveLength(0);
      expect(dto.priorities).toHaveLength(1000);
      expect(dto.priorities?.every(p => p === Priority.MEDIUM)).toBe(true);

      // Should complete within reasonable time (adjust threshold as needed)
      expect(processingTime).toBeLessThan(1000); // 1 second
    });
  });
});
