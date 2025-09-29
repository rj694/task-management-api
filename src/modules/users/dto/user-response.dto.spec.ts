import { UserResponseDto } from './user-response.dto';
import { plainToInstance } from 'class-transformer';

describe('UserResponseDto', () => {
  describe('field transformation', () => {
    /**
     * Mock Prisma user entity with snake_case field names (database representation)
     */
    const mockPrismaUser = {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      email: 'test@example.com',
      username: 'test_user',
      first_name: 'John',
      last_name: 'Doe',
      avatar_url: 'https://example.com/avatar.jpg',
      is_verified: true,
      is_active: true,

      email_notifications_enabled: true,

      notification_frequency: 'DAILY',

      reminder_hours_before: 24,

      daily_summary_time: '09:00',

      instant_task_assigned: true,

      instant_task_completed: false,

      instant_project_invitation: true,

      instant_task_comment: true,
      created_at: new Date('2024-01-15T10:30:00Z'),
      updated_at: new Date('2024-01-20T15:45:00Z'),
    };

    /**
     * Mock Prisma user entity with null optional fields
     */
    const mockMinimalPrismaUser = {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      email: 'minimal@example.com',
      username: null,
      first_name: null,
      last_name: null,
      avatar_url: null,
      is_verified: false,
      is_active: true,

      email_notifications_enabled: true,

      notification_frequency: 'DAILY',

      reminder_hours_before: 24,

      daily_summary_time: '09:00',

      instant_task_assigned: true,

      instant_task_completed: false,

      instant_project_invitation: true,

      instant_task_comment: true,
      created_at: new Date('2024-01-15T10:30:00Z'),
      updated_at: new Date('2024-01-20T15:45:00Z'),
    };

    describe('fromPrismaUser method', () => {
      it('should correctly transform all snake_case fields to camelCase', () => {
        const result = UserResponseDto.fromPrismaUser(mockPrismaUser);

        // Verify field transformations (snake_case → camelCase)
        expect(result.id).toBe(mockPrismaUser.id);
        expect(result.email).toBe(mockPrismaUser.email);
        expect(result.username).toBe(mockPrismaUser.username);
        expect(result.firstName).toBe(mockPrismaUser.first_name);
        expect(result.lastName).toBe(mockPrismaUser.last_name);
        expect(result.avatarUrl).toBe(mockPrismaUser.avatar_url);
        expect(result.isVerified).toBe(mockPrismaUser.is_verified);
        expect(result.isActive).toBe(mockPrismaUser.is_active);
        expect(result.createdAt).toBe(mockPrismaUser.created_at);
        expect(result.updatedAt).toBe(mockPrismaUser.updated_at);
      });

      it('should handle null optional fields correctly', () => {
        const result = UserResponseDto.fromPrismaUser(mockMinimalPrismaUser);

        // Required fields should be present
        expect(result.id).toBe(mockMinimalPrismaUser.id);
        expect(result.email).toBe(mockMinimalPrismaUser.email);
        expect(result.isVerified).toBe(mockMinimalPrismaUser.is_verified);
        expect(result.isActive).toBe(mockMinimalPrismaUser.is_active);
        expect(result.createdAt).toBe(mockMinimalPrismaUser.created_at);
        expect(result.updatedAt).toBe(mockMinimalPrismaUser.updated_at);

        // Null fields should become undefined (proper JSON handling)
        expect(result.username).toBeUndefined();
        expect(result.firstName).toBeUndefined();
        expect(result.lastName).toBeUndefined();
        expect(result.avatarUrl).toBeUndefined();
      });

      it('should return a proper UserResponseDto instance', () => {
        const result = UserResponseDto.fromPrismaUser(mockPrismaUser);

        expect(result).toBeInstanceOf(UserResponseDto);
        expect(typeof result.id).toBe('string');
        expect(typeof result.email).toBe('string');
        expect(typeof result.isVerified).toBe('boolean');
        expect(typeof result.isActive).toBe('boolean');
        expect(result.createdAt).toBeInstanceOf(Date);
        expect(result.updatedAt).toBeInstanceOf(Date);
      });

      it('should not expose any snake_case field names', () => {
        const result = UserResponseDto.fromPrismaUser(mockPrismaUser);
        const resultKeys = Object.keys(result);

        // Verify no snake_case fields are present in the result
        expect(resultKeys).not.toContain('first_name');
        expect(resultKeys).not.toContain('last_name');
        expect(resultKeys).not.toContain('avatar_url');
        expect(resultKeys).not.toContain('is_verified');
        expect(resultKeys).not.toContain('is_active');
        expect(resultKeys).not.toContain('created_at');
        expect(resultKeys).not.toContain('updated_at');

        // Verify camelCase fields are present
        expect(resultKeys).toContain('firstName');
        expect(resultKeys).toContain('lastName');
        expect(resultKeys).toContain('avatarUrl');
        expect(resultKeys).toContain('isVerified');
        expect(resultKeys).toContain('isActive');
        expect(resultKeys).toContain('createdAt');
        expect(resultKeys).toContain('updatedAt');
      });

      it('should handle transformation consistently across multiple calls', () => {
        const result1 = UserResponseDto.fromPrismaUser(mockPrismaUser);
        const result2 = UserResponseDto.fromPrismaUser(mockPrismaUser);

        // Both results should be identical
        expect(result1).toEqual(result2);
        expect(result1.firstName).toBe(result2.firstName);
        expect(result1.lastName).toBe(result2.lastName);
        expect(result1.avatarUrl).toBe(result2.avatarUrl);
        expect(result1.isVerified).toBe(result2.isVerified);
        expect(result1.isActive).toBe(result2.isActive);
        expect(result1.createdAt).toBe(result2.createdAt);
        expect(result1.updatedAt).toBe(result2.updatedAt);
      });
    });

    describe('class-transformer integration', () => {
      it('should work with plainToInstance for serialisation', () => {
        const plainObject = {
          id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          email: 'test@example.com',
          firstName: 'John',
          lastName: 'Doe',
          isVerified: true,
          isActive: true,
          createdAt: new Date('2024-01-15T10:30:00Z'),
          updatedAt: new Date('2024-01-20T15:45:00Z'),
        };

        const transformed = plainToInstance(UserResponseDto, plainObject);

        // UserResponseDto is a response DTO with @Expose decorators, not validation decorators
        // So we test the transformation, not validation
        expect(transformed).toBeInstanceOf(UserResponseDto);
        expect(transformed.firstName).toBe('John');
        expect(transformed.lastName).toBe('Doe');
        expect(transformed.isVerified).toBe(true);
        expect(transformed.isActive).toBe(true);
      });

      it('should maintain type safety for date fields', () => {
        const result = UserResponseDto.fromPrismaUser(mockPrismaUser);

        expect(result.createdAt).toBeInstanceOf(Date);
        expect(result.updatedAt).toBeInstanceOf(Date);
        expect(result.createdAt.toISOString()).toBe('2024-01-15T10:30:00.000Z');
        expect(result.updatedAt.toISOString()).toBe('2024-01-20T15:45:00.000Z');
      });
    });

    describe('edge cases', () => {
      it('should handle empty string fields correctly', () => {
        const userWithEmptyStrings = {
          ...mockPrismaUser,
          username: '',
          first_name: '',
          last_name: '',
          avatar_url: '',
        };

        const result = UserResponseDto.fromPrismaUser(userWithEmptyStrings);

        expect(result.username).toBeUndefined();
        expect(result.firstName).toBeUndefined();
        expect(result.lastName).toBeUndefined();
        expect(result.avatarUrl).toBeUndefined();
      });

      it('should handle date edge cases', () => {
        const userWithEpochDate = {
          ...mockPrismaUser,
          created_at: new Date(0),
          updated_at: new Date('2038-01-19T03:14:07Z'),
        };

        const result = UserResponseDto.fromPrismaUser(userWithEpochDate);

        expect(result.createdAt.getTime()).toBe(0);
        expect(result.updatedAt.toISOString()).toBe('2038-01-19T03:14:07.000Z');
      });
    });
  });

  describe('field mapping documentation', () => {
    it('should maintain consistent naming convention explanations', () => {
      // This test ensures the class maintains its documented field mappings
      const result = UserResponseDto.fromPrismaUser({
        id: '1',
        email: 'test@example.com',
        username: null,
        first_name: 'TestFirst',
        last_name: 'TestLast',
        avatar_url: 'test.jpg',
        is_verified: true,
        is_active: false,
        created_at: new Date(),
        updated_at: new Date(),
      });

      // Verify the documented transformations
      const expectedTransformations = [
        { database: 'first_name', api: 'firstName' },
        { database: 'last_name', api: 'lastName' },
        { database: 'avatar_url', api: 'avatarUrl' },
        { database: 'is_verified', api: 'isVerified' },
        { database: 'is_active', api: 'isActive' },
        { database: 'created_at', api: 'createdAt' },
        { database: 'updated_at', api: 'updatedAt' },
      ];

      expectedTransformations.forEach(({ api }) => {
        expect(result).toHaveProperty(api);
      });
    });
  });
});
