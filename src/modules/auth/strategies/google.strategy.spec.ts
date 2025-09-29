import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GoogleStrategy } from './google.strategy';
import { OAuthProvider } from '../dto';
import type { Profile } from 'passport-google-oauth20';

describe('GoogleStrategy', () => {
  let strategy: GoogleStrategy;
  let configService: jest.Mocked<ConfigService>;

  const mockConfig = {
    oauth: {
      google: {
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        callbackUrl: 'http://localhost:3000/auth/google/callback',
        scope: ['email', 'profile'],
      },
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleStrategy,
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

    strategy = module.get<GoogleStrategy>(GoogleStrategy);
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
      const mockProfile: Profile = {
        id: 'google-123',
        displayName: 'John Doe',
        name: {
          familyName: 'Doe',
          givenName: 'John',
        },
        emails: [
          { value: 'john@example.com', verified: true },
          { value: 'john.alt@example.com', verified: false },
        ],
        photos: [{ value: 'https://example.com/photo.jpg?sz=50' }],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(null, {
        id: 'google-123',
        provider: OAuthProvider.GOOGLE,
        email: 'john@example.com',
        displayName: 'John Doe',
        first_name: 'John',
        last_name: 'Doe',
        username: undefined,
        avatar_url: 'https://example.com/photo.jpg?sz=200',
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });

    it('should prefer verified email over unverified', () => {
      const mockProfile: Profile = {
        id: 'google-456',
        displayName: 'Jane Smith',
        name: {
          familyName: 'Smith',
          givenName: 'Jane',
        },
        emails: [
          { value: 'jane.unverified@example.com', verified: false },
          { value: 'jane.verified@example.com', verified: true },
        ],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          email: 'jane.verified@example.com',
        }),
      );
    });

    it('should use first email if no verified email exists', () => {
      const mockProfile: Profile = {
        id: 'google-789',
        displayName: 'Bob Jones',
        name: undefined,
        emails: [
          { value: 'bob1@example.com', verified: false },
          { value: 'bob2@example.com', verified: false },
        ],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          email: 'bob1@example.com',
          first_name: undefined,
          last_name: undefined,
        }),
      );
    });

    it('should handle profile without photos', () => {
      const mockProfile: Profile = {
        id: 'google-111',
        displayName: 'No Photo User',
        name: {
          familyName: 'User',
          givenName: 'NoPhoto',
        },
        emails: [{ value: 'nophoto@example.com', verified: true }],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: undefined,
        }),
      );
    });

    it('should handle profile with empty photos array', () => {
      const mockProfile: Profile = {
        id: 'google-222',
        displayName: 'Empty Photos',
        name: undefined,
        emails: [{ value: 'empty@example.com', verified: true }],
        photos: undefined,
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', null as any, mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: undefined,
          refreshToken: null,
        }),
      );
    });

    it('should handle error when no emails in profile', () => {
      const mockProfile: Profile = {
        id: 'google-333',
        displayName: 'No Email User',
        name: undefined,
        emails: [],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No email found in Google profile',
        }),
        undefined,
      );
    });

    it('should handle error when emails array is undefined', () => {
      const mockProfile: Profile = {
        id: 'google-444',
        displayName: 'Undefined Email User',
        name: undefined,
        emails: undefined,
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No email found in Google profile',
        }),
        undefined,
      );
    });

    it('should handle error when email value is missing', () => {
      const mockProfile: Profile = {
        id: 'google-555',
        displayName: 'Invalid Email User',
        name: undefined,
        emails: [{ value: undefined as any, verified: true }],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Invalid email in Google profile',
        }),
        undefined,
      );
    });

    it('should handle unexpected errors gracefully', () => {
      const mockProfile = null as any;

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Google authentication failed',
        }),
        undefined,
      );
    });

    it('should handle photo URL without size parameter', () => {
      const mockProfile: Profile = {
        id: 'google-666',
        displayName: 'Custom Photo',
        name: undefined,
        emails: [{ value: 'custom@example.com', verified: true }],
        photos: [{ value: 'https://example.com/photo.jpg' }],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: 'https://example.com/photo.jpg?sz=200',
        }),
      );
    });

    it('should handle photo with undefined value', () => {
      const mockProfile: Profile = {
        id: 'google-777',
        displayName: 'Undefined Photo',
        name: undefined,
        emails: [{ value: 'undefinedphoto@example.com', verified: true }],
        photos: [{ value: undefined as any }],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate('access-token', 'refresh-token', mockProfile, mockDone);

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          avatarUrl: undefined,
        }),
      );
    });

    it('should handle missing tokens gracefully', () => {
      const mockProfile: Profile = {
        id: 'google-888',
        displayName: 'No Tokens',
        name: undefined,
        emails: [{ value: 'notokens@example.com', verified: true }],
        photos: [],
        provider: 'google',
        profileUrl: 'https://plus.google.com/google-user-12345',
        _raw: '',
        _json: {
          iss: 'https://accounts.google.com',
          aud: 'test-client-id.apps.googleusercontent.com',
          sub: 'google-user-12345',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
      };

      strategy.validate(
        undefined as any,
        undefined as any,
        mockProfile,
        mockDone,
      );

      expect(mockDone).toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          accessToken: undefined,
          refreshToken: undefined,
        }),
      );
    });
  });
});
