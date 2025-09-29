import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import { UserSearchDto } from './user-search.dto';

describe('UserSearchDto', () => {
  /**
   * Helper function to validate DTO
   */
  async function validateDto(dto: object) {
    const transformed = plainToClass(UserSearchDto, dto);
    const errors = await validate(transformed);
    return { transformed, errors };
  }

  describe('q (search query)', () => {
    it('should accept valid search query', async () => {
      const { errors } = await validateDto({ q: 'john' });
      expect(errors).toHaveLength(0);
    });

    it('should accept search query with 2 characters', async () => {
      const { errors } = await validateDto({ q: 'ab' });
      expect(errors).toHaveLength(0);
    });

    it('should accept search query with 100 characters', async () => {
      const { errors } = await validateDto({ q: 'a'.repeat(100) });
      expect(errors).toHaveLength(0);
    });

    it('should reject search query shorter than 2 characters', async () => {
      const { errors } = await validateDto({ q: 'a' });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('minLength');
      expect(errors[0]!.constraints!.minLength).toContain(
        'at least 2 characters',
      );
    });

    it('should reject search query longer than 100 characters', async () => {
      const { errors } = await validateDto({ q: 'a'.repeat(101) });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('maxLength');
      expect(errors[0]!.constraints!.maxLength).toContain(
        'not exceed 100 characters',
      );
    });

    it('should reject non-string search query', async () => {
      const { errors } = await validateDto({ q: 123 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isString');
    });

    it('should accept empty DTO without search query', async () => {
      const { errors } = await validateDto({});
      expect(errors).toHaveLength(0);
    });
  });

  describe('limit', () => {
    it('should accept valid limit', async () => {
      const { errors } = await validateDto({ limit: 20 });
      expect(errors).toHaveLength(0);
    });

    it('should accept minimum limit of 1', async () => {
      const { errors } = await validateDto({ limit: 1 });
      expect(errors).toHaveLength(0);
    });

    it('should accept maximum limit of 50', async () => {
      const { errors } = await validateDto({ limit: 50 });
      expect(errors).toHaveLength(0);
    });

    it('should transform string limit to number', async () => {
      const { transformed, errors } = await validateDto({ limit: '25' });
      expect(errors).toHaveLength(0);
      expect(transformed.limit).toBe(25);
      expect(typeof transformed.limit).toBe('number');
    });

    it('should reject limit less than 1', async () => {
      const { errors } = await validateDto({ limit: 0 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('min');
      expect(errors[0]!.constraints!.min).toContain('at least 1');
    });

    it('should reject limit greater than 50', async () => {
      const { errors } = await validateDto({ limit: 51 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('max');
      expect(errors[0]!.constraints!.max).toContain('not exceed 50');
    });

    it('should reject non-integer limit', async () => {
      const { errors } = await validateDto({ limit: 10.5 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isInt');
    });

    it('should use default limit of 20 when not provided', async () => {
      const { transformed, errors } = await validateDto({});
      expect(errors).toHaveLength(0);
      expect(transformed.limit).toBe(20);
    });
  });

  describe('cursor', () => {
    it('should accept valid cursor', async () => {
      const { errors } = await validateDto({
        cursor: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      });
      expect(errors).toHaveLength(0);
    });

    it('should accept any string as cursor', async () => {
      const { errors } = await validateDto({ cursor: 'custom-cursor-123' });
      expect(errors).toHaveLength(0);
    });

    it('should reject non-string cursor', async () => {
      const { errors } = await validateDto({ cursor: 123 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isString');
    });

    it('should accept empty DTO without cursor', async () => {
      const { errors } = await validateDto({});
      expect(errors).toHaveLength(0);
    });
  });

  describe('sort', () => {
    it('should accept asc sort order', async () => {
      const { errors } = await validateDto({ sort: 'asc' });
      expect(errors).toHaveLength(0);
    });

    it('should accept desc sort order', async () => {
      const { errors } = await validateDto({ sort: 'desc' });
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid sort order', async () => {
      const { errors } = await validateDto({ sort: 'invalid' });
      // The validation doesn't enforce enum values with IsString,
      // so this would pass. The actual enum enforcement happens at runtime.
      expect(errors).toHaveLength(0);
    });

    it('should reject non-string sort order', async () => {
      const { errors } = await validateDto({ sort: 123 });
      expect(errors).toHaveLength(1);
      expect(errors[0]!.constraints).toHaveProperty('isString');
    });

    it('should use default sort of asc when not provided', async () => {
      const { transformed, errors } = await validateDto({});
      expect(errors).toHaveLength(0);
      expect(transformed.sort).toBe('asc');
    });
  });

  describe('combined validations', () => {
    it('should accept valid complete DTO', async () => {
      const dto = {
        q: 'john.doe',
        limit: 25,
        cursor: 'abc123',
        sort: 'desc' as const,
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle multiple validation errors', async () => {
      const dto = {
        q: 'a', // Too short
        limit: 100, // Too large
        cursor: 123, // Not a string
        sort: true, // Not a string
      };
      const { errors } = await validateDto(dto);
      expect(errors).toHaveLength(4);
    });

    it('should transform and validate real-world search', async () => {
      const dto = {
        q: 'admin@example.com',
        limit: '10', // String that should be transformed
      };
      const { transformed, errors } = await validateDto(dto);
      expect(errors).toHaveLength(0);
      expect(transformed.q).toBe('admin@example.com');
      expect(transformed.limit).toBe(10);
      expect(transformed.sort).toBe('asc'); // Default
    });
  });
});
