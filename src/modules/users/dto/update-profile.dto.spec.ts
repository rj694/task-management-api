import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToClass, plainToInstance } from 'class-transformer';
import { UpdateProfileDto } from './update-profile.dto';

describe('UpdateProfileDto', () => {
  describe('name field transformation', () => {
    it('should split name field into firstName and lastName', async () => {
      const dto = plainToClass(
        UpdateProfileDto,
        {
          name: 'John Doe',
        },
        { excludeExtraneousValues: true },
      );

      expect(dto.firstName).toBe('John');
      expect(dto.lastName).toBe('Doe');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle single word name as firstName only', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'Madonna',
      });

      expect(dto.firstName).toBe('Madonna');
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle name with multiple spaces correctly', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'John   Middle   Doe',
      });

      expect(dto.firstName).toBe('John');
      expect(dto.lastName).toBe('Middle   Doe');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle empty name field', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: '',
      });

      expect(dto.firstName).toBeUndefined();
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle whitespace-only name field', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: '   ',
      });

      expect(dto.firstName).toBeUndefined();
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate maximum length for name field', async () => {
      const longName = 'a'.repeat(101);
      const dto = plainToClass(UpdateProfileDto, {
        name: longName,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('name');
      expect(errors[0].constraints?.maxLength).toContain('100');
    });
  });

  describe('firstName and lastName precedence', () => {
    it('should use firstName and lastName when provided directly', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        firstName: 'Direct',
        lastName: 'Names',
      });

      expect(dto.firstName).toBe('Direct');
      expect(dto.lastName).toBe('Names');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should prioritise firstName/lastName over name field', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'John Doe',
        firstName: 'Jane',
        lastName: 'Smith',
      });

      expect(dto.firstName).toBe('Jane');
      expect(dto.lastName).toBe('Smith');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should prioritise snake_case over camelCase fields', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        firstName: 'CamelFirst',
        lastName: 'CamelLast',
        first_name: 'SnakeFirst',
        last_name: 'SnakeLast',
      });

      expect(dto.firstName).toBe('SnakeFirst');
      expect(dto.lastName).toBe('SnakeLast');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should prioritise snake_case over name field', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'John Doe',
        first_name: 'SnakeFirst',
        last_name: 'SnakeLast',
      });

      expect(dto.firstName).toBe('SnakeFirst');
      expect(dto.lastName).toBe('SnakeLast');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle mixed fields with correct precedence', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'Name Field',
        firstName: 'CamelFirst',
        first_name: 'SnakeFirst',
      });

      expect(dto.firstName).toBe('SnakeFirst');
      expect(dto.lastName).toBe('Field'); // From name field

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('field validation', () => {
    it('should validate firstName maximum length', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        firstName: 'a'.repeat(51),
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('firstName');
      expect(errors[0].constraints?.maxLength).toContain('50');
    });

    it('should validate lastName maximum length', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        lastName: 'a'.repeat(51),
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('lastName');
      expect(errors[0].constraints?.maxLength).toContain('50');
    });

    it('should validate first_name maximum length', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        first_name: 'a'.repeat(51),
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('first_name');
      expect(errors[0].constraints?.maxLength).toContain('50');
    });

    it('should validate last_name maximum length', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        last_name: 'a'.repeat(51),
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('last_name');
      expect(errors[0].constraints?.maxLength).toContain('50');
    });

    it('should validate username pattern', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        username: 'invalid-username!',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('username');
      expect(errors[0].constraints?.matches).toContain(
        'Username can only contain letters, numbers, and underscores',
      );
    });

    it('should validate username minimum length', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        username: 'ab',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('username');
      expect(errors[0].constraints?.minLength).toContain('3');
    });

    it('should validate avatarUrl format', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        avatarUrl: 'not-a-url',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('avatarUrl');
      expect(errors[0].constraints?.isUrl).toBeDefined();
    });
  });

  describe('optional fields', () => {
    it('should allow all fields to be optional', async () => {
      const dto = plainToInstance(UpdateProfileDto, {});

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should allow updating only username', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        username: 'new_username',
      });

      expect(dto.username).toBe('new_username');
      expect(dto.firstName).toBeUndefined();
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should allow updating only name', async () => {
      const dto = plainToClass(UpdateProfileDto, {
        name: 'New Name',
      });

      expect(dto.firstName).toBe('New');
      expect(dto.lastName).toBe('Name');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should allow updating only avatarUrl', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        avatarUrl: 'https://example.com/avatar.jpg',
      });

      expect(dto.avatarUrl).toBe('https://example.com/avatar.jpg');
      expect(dto.firstName).toBeUndefined();
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('backward compatibility', () => {
    it('should maintain compatibility with existing firstName/lastName usage', async () => {
      // Existing usage pattern from integration tests
      const dto = plainToInstance(UpdateProfileDto, {
        username: 'updated_username',
        firstName: 'UpdatedFirst',
        lastName: 'UpdatedLast',
        avatarUrl: 'https://example.com/new-avatar.jpg',
      });

      expect(dto.username).toBe('updated_username');
      expect(dto.firstName).toBe('UpdatedFirst');
      expect(dto.lastName).toBe('UpdatedLast');
      expect(dto.avatarUrl).toBe('https://example.com/new-avatar.jpg');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle partial updates with firstName only', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        firstName: 'Updated',
      });

      expect(dto.firstName).toBe('Updated');
      expect(dto.lastName).toBeUndefined();

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should handle partial updates with lastName only', async () => {
      const dto = plainToInstance(UpdateProfileDto, {
        lastName: 'Updated',
      });

      expect(dto.firstName).toBeUndefined();
      expect(dto.lastName).toBe('Updated');

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });
});
