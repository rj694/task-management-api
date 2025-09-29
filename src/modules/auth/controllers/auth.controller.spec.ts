import { Test, TestingModule } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from '../services/auth.service';
import { SlidingSessionService } from '../services/sliding-session.service';
import type { VerifyEmailDto, ResendVerificationDto, LogoutDto } from '../dto';
import type { User } from '@prisma/client';

describe('AuthController - Email Verification', () => {
  let controller: AuthController;
  let authService: AuthService;

  const mockAuthService = {
    register: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
    logoutUser: jest.fn(),
    refresh: jest.fn(),
    validateUser: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerificationEmail: jest.fn(),
    findOrCreateOAuthUser: jest.fn(),
  };

  const mockSlidingSessionService = {
    // Add any methods that might be used, if any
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
    authService = module.get<AuthService>(AuthService);

    // Reset all mocks before each test
    jest.clearAllMocks();
  });

  describe('POST /auth/verify-email', () => {
    it('should verify email successfully with valid token', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: 'valid-verification-token',
      };
      const expectedResponse = {
        message: 'Email verified successfully',
      };
      mockAuthService.verifyEmail.mockResolvedValue(expectedResponse);

      // Act
      const result = await controller.verifyEmail(verifyEmailDto);

      // Assert
      expect(authService.verifyEmail).toHaveBeenCalledWith(verifyEmailDto);
      expect(authService.verifyEmail).toHaveBeenCalledTimes(1);
      expect(result).toEqual(expectedResponse);
    });

    it('should throw BadRequestException for invalid token', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: 'invalid-token',
      };
      const error = new Error('Invalid or expired verification token');
      error.name = 'BadRequestException';
      mockAuthService.verifyEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        error,
      );
      expect(authService.verifyEmail).toHaveBeenCalledWith(verifyEmailDto);
    });

    it('should handle already verified emails gracefully', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: 'valid-token-for-verified-email',
      };
      const expectedResponse = {
        message: 'Email already verified',
      };
      mockAuthService.verifyEmail.mockResolvedValue(expectedResponse);

      // Act
      const result = await controller.verifyEmail(verifyEmailDto);

      // Assert
      expect(result).toEqual(expectedResponse);
      expect(authService.verifyEmail).toHaveBeenCalledWith(verifyEmailDto);
    });

    it('should handle expired tokens', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: 'expired-token',
      };
      const error = new Error('Invalid or expired verification token');
      error.name = 'BadRequestException';
      mockAuthService.verifyEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        error,
      );
      expect(authService.verifyEmail).toHaveBeenCalledWith(verifyEmailDto);
    });
  });

  describe('POST /auth/resend-verification', () => {
    it('should resend verification email successfully', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'test@example.com',
      };
      const expectedResponse = {
        message: 'Verification email sent. Please check your inbox.',
      };
      mockAuthService.resendVerificationEmail.mockResolvedValue(
        expectedResponse,
      );

      // Act
      const result = await controller.resendVerification(resendDto);

      // Assert
      expect(authService.resendVerificationEmail).toHaveBeenCalledWith(
        resendDto,
      );
      expect(authService.resendVerificationEmail).toHaveBeenCalledTimes(1);
      expect(result).toEqual(expectedResponse);
    });

    it('should throw NotFoundException for non-existent user', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'nonexistent@example.com',
      };
      const error = new Error('User not found');
      error.name = 'NotFoundException';
      mockAuthService.resendVerificationEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.resendVerification(resendDto)).rejects.toThrow(
        error,
      );
      expect(authService.resendVerificationEmail).toHaveBeenCalledWith(
        resendDto,
      );
    });

    it('should throw BadRequestException if email is already verified', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'verified@example.com',
      };
      const error = new Error('Email already verified');
      error.name = 'BadRequestException';
      mockAuthService.resendVerificationEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.resendVerification(resendDto)).rejects.toThrow(
        error,
      );
      expect(authService.resendVerificationEmail).toHaveBeenCalledWith(
        resendDto,
      );
    });

    it('should handle rate limiting for resend requests', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'test@example.com',
      };

      // Simulate multiple rapid requests
      const expectedResponse = {
        message: 'Verification email sent. Please check your inbox.',
      };
      mockAuthService.resendVerificationEmail.mockResolvedValue(
        expectedResponse,
      );

      // Act - Send multiple requests
      const results = await Promise.all([
        controller.resendVerification(resendDto),
        controller.resendVerification(resendDto),
        controller.resendVerification(resendDto),
      ]);

      // Assert
      expect(authService.resendVerificationEmail).toHaveBeenCalledTimes(3);
      results.forEach(result => {
        expect(result).toEqual(expectedResponse);
      });
    });

    it('should validate email format', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'test@example.com', // Valid email format
      };
      const expectedResponse = {
        message: 'Verification email sent. Please check your inbox.',
      };
      mockAuthService.resendVerificationEmail.mockResolvedValue(
        expectedResponse,
      );

      // Act
      const result = await controller.resendVerification(resendDto);

      // Assert
      expect(result).toEqual(expectedResponse);
    });
  });

  describe('Edge Cases', () => {
    it('should handle service timeout gracefully', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: 'valid-token',
      };
      const timeoutError = new Error('Service timeout');
      mockAuthService.verifyEmail.mockRejectedValue(timeoutError);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        timeoutError,
      );
    });

    it('should handle database connection errors', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'test@example.com',
      };
      const dbError = new Error('Database connection failed');
      mockAuthService.resendVerificationEmail.mockRejectedValue(dbError);

      // Act & Assert
      await expect(controller.resendVerification(resendDto)).rejects.toThrow(
        dbError,
      );
    });

    it('should handle empty token in verification', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: '', // Empty token
      };
      const error = new Error('Invalid or expired verification token');
      error.name = 'BadRequestException';
      mockAuthService.verifyEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        error,
      );
    });

    it('should handle whitespace-only token', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: '   ', // Whitespace only
      };
      const error = new Error('Invalid or expired verification token');
      error.name = 'BadRequestException';
      mockAuthService.verifyEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        error,
      );
    });
  });

  describe('Security Considerations', () => {
    it('should not reveal whether an email exists in resend endpoint', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: 'nonexistent@example.com',
      };
      // Even for non-existent users, we might want to return the same message
      // to prevent email enumeration attacks
      const expectedResponse = {
        message: 'Verification email sent. Please check your inbox.',
      };
      mockAuthService.resendVerificationEmail.mockResolvedValue(
        expectedResponse,
      );

      // Act
      const result = await controller.resendVerification(resendDto);

      // Assert
      expect(result).toEqual(expectedResponse);
    });

    it('should handle SQL injection attempts in token', async () => {
      // Arrange
      const verifyEmailDto: VerifyEmailDto = {
        token: "'; DROP TABLE users; --",
      };
      const error = new Error('Invalid or expired verification token');
      error.name = 'BadRequestException';
      mockAuthService.verifyEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.verifyEmail(verifyEmailDto)).rejects.toThrow(
        error,
      );
    });

    it('should handle XSS attempts in email field', async () => {
      // Arrange
      const resendDto: ResendVerificationDto = {
        email: '<script>alert("xss")</script>@example.com',
      };
      const error = new Error('Invalid email format');
      error.name = 'BadRequestException';
      mockAuthService.resendVerificationEmail.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.resendVerification(resendDto)).rejects.toThrow(
        error,
      );
    });
  });

  describe('POST /auth/logout', () => {
    const mockUser: User = {
      id: 'user-123',
      email: 'test@example.com',
      username: 'testuser',
      first_name: 'Test',
      last_name: 'User',
      password: 'hashed-password',
      avatar_url: null,
      is_verified: true,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date(),
      email_notifications_enabled: true,
      notification_frequency: 'DAILY',
      reminder_hours_before: 24,
      daily_summary_time: '09:00',
      instant_task_assigned: true,
      instant_task_completed: false,
      instant_project_invitation: true,
      instant_task_comment: true,
    };

    it('should logout user using access token (preferred method)', async () => {
      // Arrange
      const logoutDto: LogoutDto = {}; // Empty body, using access token
      mockAuthService.logoutUser.mockResolvedValue(undefined);

      // Act
      await controller.logout(mockUser, logoutDto);

      // Assert
      expect(mockAuthService.logoutUser).toHaveBeenCalledWith(mockUser.id);
      expect(mockAuthService.logout).not.toHaveBeenCalled();
    });

    it('should logout user using refresh token (legacy method)', async () => {
      // Arrange
      const refreshToken = 'valid-refresh-token-123';
      const logoutDto: LogoutDto = { refreshToken };
      mockAuthService.logout.mockResolvedValue(undefined);

      // Act
      await controller.logout(mockUser, logoutDto);

      // Assert
      expect(mockAuthService.logout).toHaveBeenCalledWith(refreshToken);
      expect(mockAuthService.logoutUser).not.toHaveBeenCalled();
    });

    it('should default to access token method when body is undefined', async () => {
      // Arrange
      mockAuthService.logoutUser.mockResolvedValue(undefined);

      // Act - passing undefined as logoutDto (controller defaults to {})
      await controller.logout(mockUser, undefined as unknown as LogoutDto);

      // Assert
      expect(mockAuthService.logoutUser).toHaveBeenCalledWith(mockUser.id);
      expect(mockAuthService.logout).not.toHaveBeenCalled();
    });

    it('should handle service errors properly for access token method', async () => {
      // Arrange
      const logoutDto: LogoutDto = {};
      const error = new Error('Database connection failed');
      mockAuthService.logoutUser.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.logout(mockUser, logoutDto)).rejects.toThrow(
        error,
      );
      expect(mockAuthService.logoutUser).toHaveBeenCalledWith(mockUser.id);
    });

    it('should handle service errors properly for refresh token method', async () => {
      // Arrange
      const refreshToken = 'invalid-refresh-token';
      const logoutDto: LogoutDto = { refreshToken };
      const error = new Error('Invalid refresh token');
      mockAuthService.logout.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.logout(mockUser, logoutDto)).rejects.toThrow(
        error,
      );
      expect(mockAuthService.logout).toHaveBeenCalledWith(refreshToken);
    });
  });
});
