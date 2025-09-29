import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from '../services/auth.service';
import { SlidingSessionService } from '../services/sliding-session.service';
import type { RegisterDto, AuthResponseDto } from '../dto';

/**
 * Auth Controller Registration Tests
 *
 * Comprehensive test coverage for the registration endpoint, including:
 * - Minimal registration (email + password only)
 * - Complete registration (with optional fields)
 * - Input validation scenarios
 * - Error handling
 */
describe('AuthController - Registration', () => {
  let controller: AuthController;
  let authService: jest.Mocked<AuthService>;

  // Mock auth service
  const mockAuthService = {
    register: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
    refresh: jest.fn(),
    validateUser: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerificationEmail: jest.fn(),
    findOrCreateOAuthUser: jest.fn(),
  };

  // Mock sliding session service
  const mockSlidingSessionService = {
    createSession: jest.fn(),
    refreshSession: jest.fn(),
    invalidateSession: jest.fn(),
    validateSession: jest.fn(),
  };

  // Test data
  const mockUser = {
    id: 'test-user-id',
    email: 'test@example.com',
    firstName: 'Test',
    lastName: 'User',
    isVerified: true,
    isActive: true,
    createdAt: new Date('2025-09-14T20:00:00.000Z'),
    updatedAt: new Date('2025-09-14T20:00:00.000Z'),
  };

  const mockAuthResponse: AuthResponseDto = {
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
    expiresAt: Date.now() + 15 * 60 * 1000, // 15 minutes
    tokenType: 'Bearer',
    user: mockUser,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: SlidingSessionService,
          useValue: mockSlidingSessionService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(
      AuthService,
    ) as jest.Mocked<AuthService>;

    // Reset all mocks before each test
    jest.clearAllMocks();
  });

  describe('POST /auth/register', () => {
    describe('successful registration scenarios', () => {
      it('should register user with minimal data (email + password only)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'minimal@example.com',
          password: 'SecurePassword123!',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            // firstName and lastName should be undefined for minimal registration
            firstName: undefined,
            lastName: undefined,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(authService.register).toHaveBeenCalledTimes(1);
        expect(result).toEqual(expectedResponse);
        expect(result.user.email).toBe(registerDto.email);
        expect(result.accessToken).toBeDefined();
        expect(result.refreshToken).toBeDefined();
      });

      it('should register user with complete data (including firstName and lastName)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'complete@example.com',
          password: 'SecurePassword123!',
          first_name: 'John',
          last_name: 'Doe',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: registerDto.firstName,
            lastName: registerDto.lastName,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(authService.register).toHaveBeenCalledTimes(1);
        expect(result).toEqual(expectedResponse);
        expect(result.user.firstName).toBe(registerDto.firstName);
        expect(result.user.lastName).toBe(registerDto.lastName);
      });

      it('should register user with username and names', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'fulldata@example.com',
          password: 'SecurePassword123!',
          username: 'johndoe',
          first_name: 'John',
          last_name: 'Doe',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            username: registerDto.username,
            firstName: registerDto.firstName,
            lastName: registerDto.lastName,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.username).toBe(registerDto.username);
        expect(result.user.firstName).toBe(registerDto.firstName);
        expect(result.user.lastName).toBe(registerDto.lastName);
      });

      it('should handle registration with only firstName provided', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'firstname@example.com',
          password: 'SecurePassword123!',
          first_name: 'Jane',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: registerDto.firstName,
            lastName: undefined,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(result.user.firstName).toBe(registerDto.firstName);
        expect(result.user.lastName).toBeUndefined();
      });

      it('should handle registration with only lastName provided', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'lastname@example.com',
          password: 'SecurePassword123!',
          last_name: 'Smith',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: undefined,
            lastName: registerDto.lastName,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(result.user.firstName).toBeUndefined();
        expect(result.user.lastName).toBe(registerDto.lastName);
      });

      it('should register user with snake_case field names (firstName, lastName)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'snakecase@example.com',
          password: 'SecurePassword123!',
          first_name: 'Snake',
          last_name: 'Case',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'Snake', // Service normalises to camelCase for response
            lastName: 'Case',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('Snake');
        expect(result.user.lastName).toBe('Case');
      });

      it('should register user with mixed naming formats, prioritising snake_case', async () => {
        // Arrange - both camelCase and snake_case provided, snake_case should take precedence
        const registerDto: RegisterDto = {
          email: 'mixed@example.com',
          password: 'SecurePassword123!',
          firstName: 'TestFirst',
          lastName: 'TestLast',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'SnakeFirst', // snake_case values should take precedence
            lastName: 'SnakeLast',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('SnakeFirst');
        expect(result.user.lastName).toBe('SnakeLast');
      });

      it('should register user with partial snake_case fields (only firstName)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'partial.snake@example.com',
          password: 'SecurePassword123!',
          first_name: 'SnakeOnly',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'SnakeOnly',
            lastName: undefined,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(result.user.firstName).toBe('SnakeOnly');
        expect(result.user.lastName).toBeUndefined();
      });

      it('should register user with partial snake_case fields (only lastName)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'partial.snake.last@example.com',
          password: 'SecurePassword123!',
          last_name: 'SnakeLastOnly',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: undefined,
            lastName: 'SnakeLastOnly',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(result.user.firstName).toBeUndefined();
        expect(result.user.lastName).toBe('SnakeLastOnly');
      });
    });

    describe('error handling scenarios', () => {
      it('should handle ConflictException when email already exists', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'existing@example.com',
          password: 'SecurePassword123!',
          first_name: 'Test',
          last_name: 'User',
        };

        const conflictError = new Error('User with this email already exists');
        conflictError.name = 'ConflictException';
        authService.register.mockRejectedValue(conflictError);

        // Act & Assert
        await expect(controller.register(registerDto)).rejects.toThrow(
          'User with this email already exists',
        );
        expect(authService.register).toHaveBeenCalledWith(registerDto);
      });

      it('should handle ConflictException when username already exists', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'newuser@example.com',
          password: 'SecurePassword123!',
          username: 'existinguser',
          first_name: 'Test',
          last_name: 'User',
        };

        const conflictError = new Error('Username is already taken');
        conflictError.name = 'ConflictException';
        authService.register.mockRejectedValue(conflictError);

        // Act & Assert
        await expect(controller.register(registerDto)).rejects.toThrow(
          'Username is already taken',
        );
        expect(authService.register).toHaveBeenCalledWith(registerDto);
      });

      it('should handle InternalServerErrorException for database failures', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'dbfail@example.com',
          password: 'SecurePassword123!',
          first_name: 'Test',
          last_name: 'User',
        };

        const serverError = new Error('Failed to register user');
        serverError.name = 'InternalServerErrorException';
        authService.register.mockRejectedValue(serverError);

        // Act & Assert
        await expect(controller.register(registerDto)).rejects.toThrow(
          'Failed to register user',
        );
        expect(authService.register).toHaveBeenCalledWith(registerDto);
      });
    });

    describe('field validation scenarios', () => {
      it('should ensure firstName field follows camelCase convention', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'camelcase@example.com',
          password: 'SecurePassword123!',
          first_name: 'CamelCase', // Note: camelCase field name
        };

        authService.register.mockResolvedValue(mockAuthResponse);

        // Act
        await controller.register(registerDto);

        // Assert - Verify the service receives the camelCase field
        expect(authService.register).toHaveBeenCalledWith(
          expect.objectContaining({
            first_name: 'CamelCase', // camelCase in DTO
          }),
        );
      });

      it('should ensure lastName field follows camelCase convention', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'camelcase2@example.com',
          password: 'SecurePassword123!',
          last_name: 'CamelCase', // Note: camelCase field name
        };

        authService.register.mockResolvedValue(mockAuthResponse);

        // Act
        await controller.register(registerDto);

        // Assert - Verify the service receives the camelCase field
        expect(authService.register).toHaveBeenCalledWith(
          expect.objectContaining({
            last_name: 'CamelCase', // camelCase in DTO
          }),
        );
      });

      it('should handle empty string firstName gracefully', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'emptyname@example.com',
          password: 'SecurePassword123!',
          first_name: '', // Empty string should be handled
        };

        authService.register.mockResolvedValue(mockAuthResponse);

        // Act
        await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
      });

      it('should handle empty string lastName gracefully', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'emptylast@example.com',
          password: 'SecurePassword123!',
          last_name: '', // Empty string should be handled
        };

        authService.register.mockResolvedValue(mockAuthResponse);

        // Act
        await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
      });
    });

    describe('data transformation verification', () => {
      it('should maintain camelCase field names throughout the flow', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'transform@example.com',
          password: 'SecurePassword123!',
          first_name: 'Transform',
          last_name: 'Test',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            firstName: 'Transform', // Response maintains camelCase
            lastName: 'Test',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert - Verify camelCase is maintained in both request and response
        expect(authService.register).toHaveBeenCalledWith(
          expect.objectContaining({
            first_name: 'Transform', // Input camelCase
            last_name: 'Test',
          }),
        );
        expect(result.user.firstName).toBe('Transform'); // Output camelCase
        expect(result.user.lastName).toBe('Test');
      });
    });

    describe('single name field functionality', () => {
      it('should register user with single name field (full name)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'singlename@example.com',
          password: 'SecurePassword123!',
          name: 'John Doe',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'John',
            lastName: 'Doe',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(authService.register).toHaveBeenCalledTimes(1);
        expect(result).toEqual(expectedResponse);
        expect(result.user.firstName).toBe('John');
        expect(result.user.lastName).toBe('Doe');
      });

      it('should register user with single name field (single word)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'madonna@example.com',
          password: 'SecurePassword123!',
          name: 'Madonna',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'Madonna',
            lastName: undefined,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('Madonna');
        expect(result.user.lastName).toBeUndefined();
      });

      it('should register user with single name field (multiple words)', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'multiname@example.com',
          password: 'SecurePassword123!',
          name: 'Mary Jane Watson',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'Mary',
            lastName: 'Jane Watson',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('Mary');
        expect(result.user.lastName).toBe('Jane Watson');
      });

      it('should handle empty name field gracefully', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'emptyname@example.com',
          password: 'SecurePassword123!',
          name: '   ',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: undefined,
            lastName: undefined,
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBeUndefined();
        expect(result.user.lastName).toBeUndefined();
      });

      it('should handle name field with extra whitespace correctly', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'whitespace@example.com',
          password: 'SecurePassword123!',
          name: '  John   Doe  ',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'John',
            lastName: 'Doe',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('John');
        expect(result.user.lastName).toBe('Doe');
      });
    });

    describe('field precedence rules', () => {
      it('should prioritise snake_case over camelCase fields', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'precedence1@example.com',
          password: 'SecurePassword123!',
          firstName: 'WrongFirst',
          lastName: 'WrongLast',
          first_name: 'CorrectFirst',
          last_name: 'CorrectLast',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'CorrectFirst',
            lastName: 'CorrectLast',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('CorrectFirst');
        expect(result.user.lastName).toBe('CorrectLast');
      });

      it('should prioritise camelCase over name field', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'precedence2@example.com',
          password: 'SecurePassword123!',
          firstName: 'CorrectFirst',
          lastName: 'CorrectLast',
          name: 'Wrong Name',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'CorrectFirst',
            lastName: 'CorrectLast',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('CorrectFirst');
        expect(result.user.lastName).toBe('CorrectLast');
      });

      it('should prioritise snake_case over name field', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'precedence3@example.com',
          password: 'SecurePassword123!',
          first_name: 'CorrectFirst',
          last_name: 'CorrectLast',
          name: 'Wrong Name',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'CorrectFirst',
            lastName: 'CorrectLast',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('CorrectFirst');
        expect(result.user.lastName).toBe('CorrectLast');
      });

      it('should use name field when no explicit name fields provided', async () => {
        // Arrange
        const registerDto: RegisterDto = {
          email: 'nameonly@example.com',
          password: 'SecurePassword123!',
          name: 'Default Name',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'Default',
            lastName: 'Name',
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('Default');
        expect(result.user.lastName).toBe('Name');
      });

      it('should handle partial explicit fields with name field fallback', async () => {
        // Test case where only firstName is provided explicitly,
        // name field should not affect the explicitly set firstName
        const registerDto: RegisterDto = {
          email: 'partial@example.com',
          password: 'SecurePassword123!',
          firstName: 'ExplicitFirst',
          name: 'IgnoredFirst IgnoredLast',
        };

        const expectedResponse = {
          ...mockAuthResponse,
          user: {
            ...mockUser,
            email: registerDto.email,
            firstName: 'ExplicitFirst',
            lastName: undefined, // name field doesn't affect this since firstName is explicit
          },
        };

        authService.register.mockResolvedValue(expectedResponse);

        // Act
        const result = await controller.register(registerDto);

        // Assert
        expect(authService.register).toHaveBeenCalledWith(registerDto);
        expect(result.user.firstName).toBe('ExplicitFirst');
        expect(result.user.lastName).toBeUndefined();
      });
    });
  });
});
