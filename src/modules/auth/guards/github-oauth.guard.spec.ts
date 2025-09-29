import { ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { of } from 'rxjs';
import { GitHubOAuthGuard } from './github-oauth.guard';
import { OAuthProfileDto, OAuthProvider } from '../dto';

describe('GitHubOAuthGuard', () => {
  let guard: GitHubOAuthGuard;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GitHubOAuthGuard],
    }).compile();

    guard = module.get<GitHubOAuthGuard>(GitHubOAuthGuard);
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
        .spyOn(Object.getPrototypeOf(GitHubOAuthGuard.prototype), 'canActivate')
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
        .spyOn(Object.getPrototypeOf(GitHubOAuthGuard.prototype), 'canActivate')
        .mockReturnValue(observable);

      const result = guard.canActivate(mockContext);

      expect(result).toBe(observable);
      parentCanActivateSpy.mockRestore();
    });

    it('should handle Promise return from parent', () => {
      const mockContext = {} as ExecutionContext;
      const promise = Promise.resolve(true);

      const parentCanActivateSpy = jest
        .spyOn(Object.getPrototypeOf(GitHubOAuthGuard.prototype), 'canActivate')
        .mockReturnValue(promise);

      const result = guard.canActivate(mockContext);

      expect(result).toBe(promise);
      parentCanActivateSpy.mockRestore();
    });
  });

  describe('handleRequest', () => {
    it('should return user when authentication succeeds', () => {
      const mockUser: OAuthProfileDto = {
        id: 'gh_123456',
        provider: OAuthProvider.GITHUB,
        email: 'developer@example.com',
        firstName: 'Dev',
        lastName: 'User',
        displayName: 'Dev User',
        avatarUrl: 'https://github.com/devuser.png',
        username: 'devuser',
        accessToken: 'gho_mock_token',
        refreshToken: undefined, // GitHub doesn't typically provide refresh tokens
      };

      const result = guard.handleRequest(null, mockUser, {});

      expect(result).toBe(mockUser);
    });

    it('should throw error when authentication fails with error', () => {
      const mockError = new Error('GitHub authentication failed');

      expect(() => guard.handleRequest(mockError, null, {})).toThrow(mockError);
    });

    it('should throw error when no user is provided', () => {
      expect(() => guard.handleRequest(null, null, {})).toThrow(
        'GitHub authentication failed',
      );
    });

    it('should prioritise provided error over missing user', () => {
      const mockError = new Error('Specific GitHub error');
      const mockUser: OAuthProfileDto = {
        provider: OAuthProvider.GITHUB,
        id: 'gh_123456',
        email: 'developer@example.com',
        firstName: 'Dev',
        lastName: 'User',
        displayName: 'Dev User',
        avatarUrl: 'https://github.com/devuser.png',
        username: 'devuser',
        accessToken: 'gho_mock_token',
        refreshToken: undefined,
      };

      // Even with a user, if there's an error it should throw the error
      expect(() => guard.handleRequest(mockError, mockUser, {})).toThrow(
        mockError,
      );
    });

    it('should handle partial user profile from GitHub', () => {
      const partialUser: OAuthProfileDto = {
        provider: OAuthProvider.GITHUB,
        id: 'gh_123456',
        email: 'devuser@users.noreply.github.com', // GitHub fallback email
        displayName: 'devuser',
        avatarUrl: 'https://github.com/devuser.png',
        username: 'devuser',
        accessToken: 'gho_mock_token',
        refreshToken: undefined,
      };

      const result = guard.handleRequest(null, partialUser, {});

      expect(result).toBe(partialUser);
    });
  });

  describe('edge cases', () => {
    it('should handle undefined error and undefined user', () => {
      expect(() =>
        guard.handleRequest(
          undefined as any,
          undefined as any,
          undefined as any,
        ),
      ).toThrow('GitHub authentication failed');
    });

    it('should handle null error explicitly', () => {
      const mockUser: OAuthProfileDto = {
        provider: OAuthProvider.GITHUB,
        id: 'gh_123456',
        email: 'developer@example.com',
        firstName: 'Dev',
        lastName: 'User',
        displayName: 'Dev User',
        avatarUrl: 'https://github.com/devuser.png',
        username: 'devuser',
        accessToken: 'gho_mock_token',
        refreshToken: undefined,
      };

      const result = guard.handleRequest(null, mockUser, {});
      expect(result).toBe(mockUser);
    });

    it('should handle GitHub-specific profile without email', () => {
      // GitHub users can have private emails, so we use a noreply address
      const userWithoutEmail: OAuthProfileDto = {
        provider: OAuthProvider.GITHUB,
        id: 'gh_789',
        email: 'anondev@users.noreply.github.com',
        displayName: 'Anonymous Dev',
        username: 'anondev',
        accessToken: 'gho_token',
      };

      const result = guard.handleRequest(null, userWithoutEmail, {});
      expect(result).toBe(userWithoutEmail);
    });
  });
});
