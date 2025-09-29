import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Configuration } from '@config';
import { JwtConfigFactory, JWT_CONSTANTS } from './jwt-config.factory';

describe('JwtConfigFactory', () => {
  let configService: ConfigService<Configuration>;

  beforeEach(() => {
    configService = {
      get: jest.fn().mockReturnValue({
        secret: 'test-secret-key-that-is-32-characters-long',
        accessTokenExpiry: '15m',
        refreshTokenExpiry: '7d',
      }),
    } as any;
  });

  describe('createJwtModuleOptions', () => {
    it('should create valid JWT module options', () => {
      const options = JwtConfigFactory.createJwtModuleOptions(configService);

      expect(options).toEqual({
        secret: 'test-secret-key-that-is-32-characters-long',
        signOptions: {
          expiresIn: '15m',
          issuer: JWT_CONSTANTS.ISSUER,
          audience: JWT_CONSTANTS.AUDIENCE,
        },
      });
    });
  });

  describe('createSignOptions', () => {
    it('should create standardised sign options', () => {
      const signOptions = JwtConfigFactory.createSignOptions(configService);

      expect(signOptions).toEqual({
        expiresIn: '15m',
        issuer: JWT_CONSTANTS.ISSUER,
        audience: JWT_CONSTANTS.AUDIENCE,
      });
    });
  });

  describe('createVerifyOptions', () => {
    it('should create standardised verify options with defaults', () => {
      const verifyOptions = JwtConfigFactory.createVerifyOptions();

      expect(verifyOptions).toEqual({
        issuer: JWT_CONSTANTS.ISSUER,
        audience: JWT_CONSTANTS.AUDIENCE,
        ignoreExpiration: false,
      });
    });

    it('should allow overriding default options', () => {
      const verifyOptions = JwtConfigFactory.createVerifyOptions({
        ignoreExpiration: true,
      });

      expect(verifyOptions).toEqual({
        issuer: JWT_CONSTANTS.ISSUER,
        audience: JWT_CONSTANTS.AUDIENCE,
        ignoreExpiration: true,
      });
    });
  });

  describe('createStrategyOptions', () => {
    it('should create valid strategy options', () => {
      const strategyOptions =
        JwtConfigFactory.createStrategyOptions(configService);

      expect(strategyOptions).toEqual({
        secretOrKey: 'test-secret-key-that-is-32-characters-long',
        issuer: JWT_CONSTANTS.ISSUER,
        audience: JWT_CONSTANTS.AUDIENCE,
        ignoreExpiration: false,
      });
    });
  });

  describe('getSecret', () => {
    it('should return JWT secret from configuration', () => {
      const secret = JwtConfigFactory.getSecret(configService);

      expect(secret).toBe('test-secret-key-that-is-32-characters-long');
    });
  });

  describe('validateConfiguration', () => {
    beforeEach(() => {
      // Mock console methods for testing logging
      jest.spyOn(console, 'log').mockImplementation();
      jest.spyOn(console, 'error').mockImplementation();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should pass validation for valid configuration', () => {
      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).not.toThrow();
    });

    it('should log successful validation in development', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).not.toThrow();

      expect(console.log).toHaveBeenCalledWith(
        '[JWT Config] Configuration validation successful',
        expect.any(Object),
      );

      process.env.NODE_ENV = originalEnv;
    });

    it('should throw error if JWT configuration is missing', () => {
      (configService.get as jest.Mock).mockReturnValue(null);

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).toThrow('JWT configuration is missing');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] JWT configuration is missing from environment',
      );
    });

    it('should throw error if JWT secret is missing', () => {
      (configService.get as jest.Mock).mockReturnValue({
        accessTokenExpiry: '15m',
        refreshTokenExpiry: '7d',
      });

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).toThrow('JWT secret is required');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] JWT_SECRET environment variable is not set',
      );
    });

    it('should throw error if JWT secret is too short', () => {
      (configService.get as jest.Mock).mockReturnValue({
        secret: 'short-secret',
        accessTokenExpiry: '15m',
        refreshTokenExpiry: '7d',
      });

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).toThrow('JWT secret must be at least 32 characters long');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] JWT secret length is 12, minimum required is 32 characters',
      );
    });

    it('should throw error if access token expiry is missing', () => {
      (configService.get as jest.Mock).mockReturnValue({
        secret: 'test-secret-key-that-is-32-characters-long',
        refreshTokenExpiry: '7d',
      });

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).toThrow('JWT access token expiry is required');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] JWT access token expiry is not configured',
      );
    });

    it('should throw error if refresh token expiry is missing', () => {
      (configService.get as jest.Mock).mockReturnValue({
        secret: 'test-secret-key-that-is-32-characters-long',
        accessTokenExpiry: '15m',
      });

      expect(() => {
        JwtConfigFactory.validateConfiguration(configService);
      }).toThrow('JWT refresh token expiry is required');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] JWT refresh token expiry is not configured',
      );
    });
  });

  describe('validateConfigurationIntegrity', () => {
    beforeEach(() => {
      // Mock console methods for testing logging
      jest.spyOn(console, 'log').mockImplementation();
      jest.spyOn(console, 'error').mockImplementation();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should pass integrity validation for valid configuration', () => {
      expect(() => {
        JwtConfigFactory.validateConfigurationIntegrity(configService);
      }).not.toThrow();
    });

    it('should log successful integrity check in development', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      expect(() => {
        JwtConfigFactory.validateConfigurationIntegrity(configService);
      }).not.toThrow();

      expect(console.log).toHaveBeenCalledWith(
        '[JWT Config] Configuration integrity check passed',
      );

      process.env.NODE_ENV = originalEnv;
    });

    it('should throw error when basic configuration validation fails', () => {
      (configService.get as jest.Mock).mockReturnValue(null);

      expect(() => {
        JwtConfigFactory.validateConfigurationIntegrity(configService);
      }).toThrow('JWT configuration is missing');

      expect(console.error).toHaveBeenCalledWith(
        '[JWT Config] Configuration integrity check failed:',
        expect.any(Error),
      );
    });
  });

  describe('Token compatibility test', () => {
    it('should create and validate tokens consistently across all JWT services', () => {
      const secret = 'test-secret-key-that-is-32-characters-long';

      // Create token using module options (AuthService pattern)
      const moduleOptions =
        JwtConfigFactory.createJwtModuleOptions(configService);
      const authJwtService = new JwtService(moduleOptions);

      // Don't include iss/aud in payload - they're set by signOptions
      const payload = {
        sub: 'test-user-id',
        email: 'test@example.com',
      };

      const token = authJwtService.sign(payload);

      // Validate token using strategy options (JwtStrategy pattern)
      const strategyJwtService = new JwtService({ secret });
      const verifyOptions = JwtConfigFactory.createVerifyOptions();

      const decodedPayload = strategyJwtService.verify(token, verifyOptions);

      expect(decodedPayload.sub).toBe(payload.sub);
      expect(decodedPayload.email).toBe(payload.email);
      expect(decodedPayload.iss).toBe(JWT_CONSTANTS.ISSUER);
      expect(decodedPayload.aud).toBe(JWT_CONSTANTS.AUDIENCE);
    });
  });

  describe('Constants validation', () => {
    it('should have consistent issuer and audience constants', () => {
      expect(JWT_CONSTANTS.ISSUER).toBe('task-management-api');
      expect(JWT_CONSTANTS.AUDIENCE).toBe('task-management-app');
    });
  });
});
