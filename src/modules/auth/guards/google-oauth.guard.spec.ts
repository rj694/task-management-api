import { ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { of } from 'rxjs';
import { GoogleOAuthGuard } from './google-oauth.guard';
import { OAuthProfileDto, OAuthProvider } from '../dto';

describe('GoogleOAuthGuard', () => {
  let guard: GoogleOAuthGuard;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GoogleOAuthGuard],
    }).compile();

    guard = module.get<GoogleOAuthGuard>(GoogleOAuthGuard);
  });

  describe('canActivate', () => {
    it('should be defined', () => {
      expect(guard).toBeDefined();
    });

    it('should call parent canActivate method', () => {
      // Mock the execution context
      const mockContext = {
        switchToHttp: jest.fn().mockReturnValue({
          getRequest: jest.fn().mockReturnValue({}),
          getResponse: jest.fn().mockReturnValue({}),
        }),
      } as unknown as ExecutionContext;

      // Spy on the parent class method
      const parentCanActivateSpy = jest
        .spyOn(Object.getPrototypeOf(GoogleOAuthGuard.prototype), 'canActivate')
        .mockReturnValue(true);

      // Call the method
      const result = guard.canActivate(mockContext);

      // Verify parent method was called
      expect(parentCanActivateSpy).toHaveBeenCalledWith(mockContext);
      expect(result).toBe(true);

      // Clean up
      parentCanActivateSpy.mockRestore();
    });

    it('should handle Observable return from parent', () => {
      const mockContext = {} as ExecutionContext;
      const observable = of(true);

      const parentCanActivateSpy = jest
        .spyOn(Object.getPrototypeOf(GoogleOAuthGuard.prototype), 'canActivate')
        .mockReturnValue(observable);

      const result = guard.canActivate(mockContext);

      expect(result).toBe(observable);
      parentCanActivateSpy.mockRestore();
    });

    it('should handle Promise return from parent', () => {
      const mockContext = {} as ExecutionContext;
      const promise = Promise.resolve(true);

      const parentCanActivateSpy = jest
        .spyOn(Object.getPrototypeOf(GoogleOAuthGuard.prototype), 'canActivate')
        .mockReturnValue(promise);

      const result = guard.canActivate(mockContext);

      expect(result).toBe(promise);
      parentCanActivateSpy.mockRestore();
    });
  });

  describe('handleRequest', () => {
    it('should return user when authentication succeeds', () => {
      const mockUser: OAuthProfileDto = {
        provider: OAuthProvider.GOOGLE,
        id: '123456',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        displayName: 'Test User',
        avatarUrl: 'https://example.com/avatar.jpg',
        username: 'testuser',
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      const result = guard.handleRequest(null, mockUser, {});

      expect(result).toBe(mockUser);
    });

    it('should throw error when authentication fails with error', () => {
      const mockError = new Error('Authentication failed');

      expect(() => guard.handleRequest(mockError, null, {})).toThrow(mockError);
    });

    it('should throw error when no user is provided', () => {
      expect(() => guard.handleRequest(null, null, {})).toThrow(
        'Google authentication failed',
      );
    });

    it('should prioritise provided error over missing user', () => {
      const mockError = new Error('Specific error');
      const mockUser: OAuthProfileDto = {
        provider: OAuthProvider.GOOGLE,
        id: '123456',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        displayName: 'Test User',
        avatarUrl: 'https://example.com/avatar.jpg',
        username: 'testuser',
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      // Even with a user, if there's an error it should throw the error
      expect(() => guard.handleRequest(mockError, mockUser, {})).toThrow(
        mockError,
      );
    });

    it('should handle partial user profile', () => {
      const partialUser: OAuthProfileDto = {
        provider: OAuthProvider.GOOGLE,
        id: '123456',
        email: 'test@example.com',
        displayName: 'Test User',
        accessToken: 'mock-access-token',
      };

      const result = guard.handleRequest(null, partialUser, {});

      expect(result).toBe(partialUser);
    });
  });

  describe('edge cases', () => {
    it('should handle undefined error and undefined user', () => {
      expect(() =>
        guard.handleRequest(undefined as any, undefined as any, {}),
      ).toThrow('Google authentication failed');
    });

    it('should handle null error explicitly', () => {
      const mockUser: OAuthProfileDto = {
        provider: OAuthProvider.GOOGLE,
        id: '123456',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        displayName: 'Test User',
        avatarUrl: 'https://example.com/avatar.jpg',
        username: 'testuser',
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      const result = guard.handleRequest(null, mockUser, {});
      expect(result).toBe(mockUser);
    });
  });
});
