import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from '../services/auth.service';
import { SlidingSessionService } from '../services/sliding-session.service';

describe('AuthController - Refresh Token Handling', () => {
  let controller: AuthController;
  let authService: AuthService;

  const mockAuthResponse = {
    accessToken: 'new-access-token',
    refreshToken: 'new-refresh-token',
    user: {
      id: 'user-123',
      email: 'test@example.com',
      username: 'testuser',
    },
    expiresIn: 900,
  };

  const mockJwtConfig = {
    secret: 'test-secret-key-that-is-at-least-32-characters-long',
    refreshSecret:
      'test-refresh-secret-key-that-is-at-least-32-characters-long',
    accessTokenExpiry: '15m',
    refreshTokenExpiry: '7d',
    slidingSession: {
      enabled: true,
      windowSeconds: 300,
      onActivity: true,
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            refreshToken: jest.fn().mockResolvedValue(mockAuthResponse),
          },
        },
        {
          provide: SlidingSessionService,
          useValue: {
            getConfig: jest.fn().mockReturnValue({
              enabled: mockJwtConfig.slidingSession.enabled,
              windowSeconds: mockJwtConfig.slidingSession.windowSeconds,
              onActivity: mockJwtConfig.slidingSession.onActivity,
              accessTokenExpiry: mockJwtConfig.accessTokenExpiry,
            }),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockJwtConfig),
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
  });

  describe('refreshToken', () => {
    const mockRequest = {
      clientIp: '127.0.0.1',
    } as any;

    it('should successfully refresh token with valid UUID refresh token', async () => {
      // Arrange
      const validRefreshToken = '2e1e4ef9-7804-4224-9c89-34a463f498c5';
      const refreshTokenDto = { refreshToken: validRefreshToken };

      // Act
      const result = await controller.refreshToken(
        refreshTokenDto,
        mockRequest,
      );

      // Assert
      expect(result).toEqual(mockAuthResponse);
      expect(authService.refreshToken).toHaveBeenCalledWith(validRefreshToken);
    });

    it('should pass any string token to auth service for validation', async () => {
      // Arrange - Controller no longer validates format, delegates to service
      const anyToken = 'any-string-token-12345';
      const refreshTokenDto = { refreshToken: anyToken };

      // Act
      await controller.refreshToken(refreshTokenDto, mockRequest);

      // Assert - Token passed directly to auth service without validation
      expect(authService.refreshToken).toHaveBeenCalledWith(anyToken);
    });

    it('should handle non-UUID tokens (service will validate)', async () => {
      // Arrange
      const invalidToken = 'invalid-token-format';
      const refreshTokenDto = { refreshToken: invalidToken };

      // Mock service to reject invalid tokens
      jest
        .spyOn(authService, 'refreshToken')
        .mockRejectedValue(
          new UnauthorizedException('Refresh token is invalid'),
        );

      // Act & Assert
      await expect(
        controller.refreshToken(refreshTokenDto, mockRequest),
      ).rejects.toThrow('Refresh token is invalid');
    });

    it('should pass UUID token to auth service', async () => {
      // Arrange - UUID format is the expected format for refresh tokens
      const uuidToken = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
      const refreshTokenDto = { refreshToken: uuidToken };

      // Act
      await controller.refreshToken(refreshTokenDto, mockRequest);

      // Assert - Token passed directly to auth service
      expect(authService.refreshToken).toHaveBeenCalledWith(uuidToken);
    });

    it('should log refresh attempts for security monitoring', async () => {
      // Arrange
      const validRefreshToken = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
      const refreshTokenDto = { refreshToken: validRefreshToken };
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      // Act
      await controller.refreshToken(refreshTokenDto, mockRequest);

      // Assert
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Token refresh attempt from IP: 127.0.0.1'),
      );

      consoleSpy.mockRestore();
    });

    it('should log failed refresh attempts for security analysis', async () => {
      // Arrange
      const validRefreshToken = '12345678-1234-1234-1234-123456789012';
      const refreshTokenDto = { refreshToken: validRefreshToken };

      // Mock authService to throw an error
      jest
        .spyOn(authService, 'refreshToken')
        .mockRejectedValue(new Error('Invalid refresh token'));

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      const consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();

      // Act & Assert
      await expect(
        controller.refreshToken(refreshTokenDto, mockRequest),
      ).rejects.toThrow('Invalid refresh token');

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Token refresh failed:',
        expect.objectContaining({
          timestamp: expect.any(String),
          clientIp: '127.0.0.1',
          error: 'Invalid refresh token',
          tokenPrefix: expect.stringContaining('12345678-1234-1234-'),
        }),
      );

      consoleErrorSpy.mockRestore();
      consoleLogSpy.mockRestore();
    });

    it('should propagate detailed error from auth service', async () => {
      // Arrange
      const invalidToken = 'invalid-uuid-format';
      const refreshTokenDto = { refreshToken: invalidToken };

      // Mock service to throw detailed error
      const serviceError = new UnauthorizedException({
        error: 'RefreshTokenInvalid',
        message: 'Refresh token is invalid',
        details: {
          canRefresh: false,
          context: 'Token not found in database',
        },
      });
      jest.spyOn(authService, 'refreshToken').mockRejectedValue(serviceError);

      // Act & Assert
      await expect(
        controller.refreshToken(refreshTokenDto, mockRequest),
      ).rejects.toThrow(serviceError);
    });
  });
});
