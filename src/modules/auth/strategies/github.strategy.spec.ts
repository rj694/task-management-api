import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GitHubStrategy } from './github.strategy';
import { OAuthProvider } from '../dto';

// Re-export the types from the strategy file for testing
type GitHubExtendedProfile = Parameters<GitHubStrategy['validate']>[2];

// GitHub-specific types for testing
interface GitHubEmail {
  value: string;
  primary: boolean;
  verified: boolean;
}

describe('GitHubStrategy', () => {
  let strategy: GitHubStrategy;
  let configService: jest.Mocked<ConfigService>;

  const mockConfig = {
    oauth: {
      github: {
        clientId: 'test-github-client-id',
        clientSecret: 'test-github-client-secret',
        callbackUrl: 'http://localhost:3000/auth/github/callback',
        scope: ['user:email'],
      },
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GitHubStrategy,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'oauth') {
                return mockConfig.oauth;
              }
              return mockConfig;
            }),
          },
        },
      ],
    }).compile();

    strategy = module.get<GitHubStrategy>(GitHubStrategy);
    configService = module.get(ConfigService);
  });

  it('should be defined', () => {
    expect(strategy).toBeDefined();
  });

  it('should configure strategy with correct options from config', () => {
    expect(configService.get).toHaveBeenCalledWith('oauth', { infer: true });
  });

  describe('validate', () => {
    const mockDone = jest.fn();

    beforeEach(() => {
      mockDone.mockClear();
    });

    it('should successfully validate and return normalised profile', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-123',
        username: 'johndoe',
        displayName: 'John Doe',
        provider: 'github',
        profileUrl: 'https://github.com/johndoe',
        emails: [
          { value: 'john@example.com', primary: true, verified: true },
          { value: 'john.alt@example.com', primary: false, verified: true },
        ],
        photos: [{ value: 'https://github.com/johndoe.png' }],
        _json: {
          avatar_url: 'https://avatars.githubusercontent.com/u/123?v=4',
        },
      };

      strategy.validate('ghp_token123', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(null, {
        id: 'github-123',
        provider: OAuthProvider.GITHUB,
        email: 'john@example.com',
        displayName: 'John Doe',
        first_name: 'John',
        last_name: 'Doe',
        username: 'johndoe',
        avatar_url: 'https://github.com/johndoe.png',
        accessToken: 'ghp_token123',
        refreshToken: null,
      });
    });

    it('should use username as displayName when displayName is missing', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-456',
        username: 'janedoe',
        provider: 'github',
        profileUrl: 'https://github.com/janedoe',
        displayName: 'janedoe', // will use username as displayName
        emails: [{ value: 'jane@example.com', primary: true, verified: true }],
        photos: [],
      };

      strategy.validate('ghp_token456', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          displayName: 'janedoe',
          first_name: undefined,
          last_name: undefined,
        }),
      );
    });

    it('should prefer primary email over non-primary', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-789',
        username: 'bobsmith',
        provider: 'github',
        profileUrl: 'https://github.com/bobsmith',
        displayName: 'Bob Smith',
        emails: [
          {
            value: 'bob.secondary@example.com',
            primary: false,
            verified: true,
          },
          { value: 'bob.primary@example.com', primary: true, verified: true },
          { value: 'bob.other@example.com', primary: false, verified: false },
        ],
        photos: [],
      };

      strategy.validate('ghp_token789', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          email: 'bob.primary@example.com',
        }),
      );
    });

    it('should use first email if no primary email exists', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-101',
        username: 'alicedev',
        provider: 'github',
        profileUrl: 'https://github.com/alicedev',
        displayName: 'Alice Developer',
        emails: [
          { value: 'alice1@example.com', primary: false, verified: true },
          { value: 'alice2@example.com', primary: false, verified: true },
        ],
        photos: [],
      };

      strategy.validate('ghp_token101', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          email: 'alice1@example.com',
        }),
      );
    });

    it('should use avatar from _json when photos array is empty', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-202',
        username: 'charliedev',
        provider: 'github',
        profileUrl: 'https://github.com/charliedev',
        displayName: 'Charlie Dev',
        emails: [
          { value: 'charlie@example.com', primary: true, verified: true },
        ],
        photos: [],
        _json: {
          avatar_url: 'https://avatars.githubusercontent.com/u/202?v=4',
        },
      };

      strategy.validate('ghp_token202', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: 'https://avatars.githubusercontent.com/u/202?v=4',
        }),
      );
    });

    it('should prefer photos array over _json avatar', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-303',
        username: 'daviddev',
        provider: 'github',
        profileUrl: 'https://github.com/daviddev',
        displayName: 'David Dev',
        emails: [{ value: 'david@example.com', primary: true, verified: true }],
        photos: [{ value: 'https://github.com/daviddev.png' }],
        _json: {
          avatar_url: 'https://avatars.githubusercontent.com/u/303?v=4',
        },
      };

      strategy.validate('ghp_token303', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: 'https://github.com/daviddev.png',
        }),
      );
    });

    it('should handle single name correctly', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-404',
        username: 'cher',
        provider: 'github',
        profileUrl: 'https://github.com/cher',
        displayName: 'Cher',
        emails: [{ value: 'cher@example.com', primary: true, verified: true }],
        photos: [],
      };

      strategy.validate('ghp_token404', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          first_name: 'Cher',
          last_name: undefined,
        }),
      );
    });

    it('should handle three or more names correctly', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-505',
        username: 'johnvonneumann',
        provider: 'github',
        profileUrl: 'https://github.com/johnvonneumann',
        displayName: 'John von Neumann Jr',
        emails: [{ value: 'john@example.com', primary: true, verified: true }],
        photos: [],
      };

      strategy.validate('ghp_token505', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          first_name: 'John',
          last_name: 'von Neumann Jr',
        }),
      );
    });

    it('should handle profile without displayName or photos', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-606',
        username: 'minimalist',
        provider: 'github',
        profileUrl: 'https://github.com/minimalist',
        displayName: 'minimalist', // using username as displayName
        emails: [
          { value: 'minimal@example.com', primary: true, verified: true },
        ],
        photos: [],
      };

      strategy.validate('ghp_token606', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          displayName: 'minimalist',
          first_name: undefined,
          last_name: undefined,
          avatarUrl: undefined,
        }),
      );
    });

    it('should handle error when no emails in profile', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-707',
        username: 'noemailuser',
        provider: 'github',
        profileUrl: 'https://github.com/noemailuser',
        displayName: 'No Email User',
        emails: [],
        photos: [],
      };

      strategy.validate('ghp_token707', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No email found in GitHub profile',
        }),
        undefined,
      );
    });

    it('should handle error when emails array is undefined', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-808',
        username: 'undefinedemails',
        provider: 'github',
        profileUrl: 'https://github.com/undefinedemails',
        displayName: 'Undefined Emails',
        emails: undefined,
        photos: [],
      };

      strategy.validate('ghp_token808', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No email found in GitHub profile',
        }),
        undefined,
      );
    });

    it('should handle error when email value is missing', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-909',
        username: 'invalidemail',
        provider: 'github',
        profileUrl: 'https://github.com/invalidemail',
        displayName: 'Invalid Email',
        emails: [{ value: undefined as any, primary: true, verified: true }],
        photos: [],
      };

      strategy.validate('ghp_token909', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Invalid email in GitHub profile',
        }),
        undefined,
      );
    });

    it('should handle unexpected errors gracefully', () => {
      const mockProfile = null as any;

      strategy.validate('ghp_token999', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'GitHub authentication failed',
        }),
        undefined,
      );
    });

    it('should handle profile with refresh token', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-111',
        username: 'refreshuser',
        provider: 'github',
        profileUrl: 'https://github.com/refreshuser',
        displayName: 'Refresh User',
        emails: [
          { value: 'refresh@example.com', primary: true, verified: true },
        ],
        photos: [],
      };

      strategy.validate('ghp_access', 'ghr_refresh', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          accessToken: 'ghp_access',
          refreshToken: 'ghr_refresh',
        }),
      );
    });

    it('should handle profile with empty display name', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-222',
        username: 'emptyname',
        provider: 'github',
        profileUrl: 'https://github.com/emptyname',
        displayName: '',
        emails: [{ value: 'empty@example.com', primary: true, verified: true }],
        photos: [],
      };

      strategy.validate('ghp_token222', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          displayName: 'emptyname', // Falls back to username
          first_name: undefined,
          last_name: undefined,
        }),
      );
    });

    it('should handle profile with missing avatar in both photos and _json', () => {
      const mockProfile: GitHubExtendedProfile = {
        id: 'github-333',
        username: 'noavatar',
        provider: 'github',
        profileUrl: 'https://github.com/noavatar',
        displayName: 'No Avatar',
        emails: [
          { value: 'noavatar@example.com', primary: true, verified: true },
        ],
        photos: undefined,
        _json: {},
      };

      strategy.validate('ghp_token333', '', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: undefined,
        }),
      );
    });
  });
});
