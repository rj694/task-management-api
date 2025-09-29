/**
 * JWT Configuration Integration Tests
 *
 * Tests the complete JWT configuration lifecycle to ensure that tokens
 * generated during registration can be immediately used for API calls.
 * This addresses the specific issue where JWT signature verification
 * failed for tokens generated during registration.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { DatabaseModule } from '@database';
import type { Configuration } from '@config';
import { JwtConfigFactory } from '@common/config/jwt-config.factory';
import { AuthService, type JwtPayload } from './services/auth.service';
import { AuthModule } from './auth.module';
import { appConfigFactory } from '@config';

describe('JWT Configuration Integration', () => {
  let module: TestingModule;
  let authService: AuthService;
  let jwtService: JwtService;
  let configService: ConfigService<Configuration>;

  beforeAll(async () => {
    // Set up test environment variables
    process.env.DATABASE_URL =
      'postgresql://user:password@localhost:5432/testdb';
    process.env.JWT_SECRET =
      'test-jwt-secret-key-that-is-at-least-32-characters-long';
    process.env.JWT_REFRESH_SECRET =
      'test-refresh-secret-key-that-is-at-least-32-characters-long';
    process.env.SESSION_SECRET =
      'test-session-secret-key-that-is-at-least-32-characters-long';
    process.env.EMAIL_ENABLED = 'false';
    process.env.AUTO_VERIFY_WHEN_EMAIL_DISABLED = 'true';
    process.env.NODE_ENV = 'test';

    module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [appConfigFactory],
          envFilePath: '.env.test',
        }),
        // Use the same JWT configuration as the actual AuthModule
        JwtModule.registerAsync({
          inject: [ConfigService],
          useFactory: (configService: ConfigService<Configuration>) => {
            JwtConfigFactory.validateConfigurationIntegrity(configService);
            return JwtConfigFactory.createJwtModuleOptions(configService);
          },
        }),
        DatabaseModule,
        AuthModule,
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);
    configService = module.get<ConfigService<Configuration>>(ConfigService);
  });

  afterAll(async () => {
    await module.close();
  });

  describe('JWT Configuration Integrity', () => {
    it('should have consistent JWT configuration across all services', () => {
      // Validate that configuration integrity checks pass
      expect(() => {
        JwtConfigFactory.validateConfigurationIntegrity(configService);
      }).not.toThrow();

      const jwtConfig = configService.get('jwt', { infer: true });
      expect(jwtConfig).toBeDefined();
      expect(jwtConfig!.secret.length).toBeGreaterThanOrEqual(32);
    });

    it('should use the same JWT secret for token generation and verification', () => {
      const moduleOptions =
        JwtConfigFactory.createJwtModuleOptions(configService);
      const strategyOptions =
        JwtConfigFactory.createStrategyOptions(configService);

      expect(moduleOptions.secret).toBe(strategyOptions.secretOrKey);
    });
  });

  describe('Token Generation and Immediate Verification', () => {
    it('should generate tokens that can be immediately verified', () => {
      const payload: JwtPayload = {
        sub: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
        username: 'testuser',
      };

      // Generate token using the same configuration as AuthService
      const token = jwtService.sign(payload);
      expect(token).toBeDefined();

      // Verify token using the same configuration
      const decodedPayload = jwtService.verify(token);
      expect(decodedPayload.sub).toBe(payload.sub);
      expect(decodedPayload.email).toBe(payload.email);
      expect(decodedPayload.username).toBe(payload.username);
    });

    it('should handle token verification with standard options', () => {
      const payload: JwtPayload = {
        sub: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
      };

      const token = jwtService.sign(payload);

      // Verify using explicit verify options like the JWT strategy would
      const verifyOptions = JwtConfigFactory.createVerifyOptions();
      const decodedPayload = jwtService.verify(token, verifyOptions);

      expect(decodedPayload.sub).toBe(payload.sub);
      expect(decodedPayload.email).toBe(payload.email);
      expect(decodedPayload.iss).toBe('task-management-api');
      expect(decodedPayload.aud).toBe('task-management-app');
    });
  });

  describe('Configuration Loading Timing', () => {
    it('should load JWT configuration consistently during module initialization', () => {
      // Test that we can access JWT configuration immediately after module loading
      const jwtConfig = configService.get('jwt', { infer: true });

      expect(jwtConfig).toBeDefined();
      expect(jwtConfig!.secret).toBe(
        'test-jwt-secret-key-that-is-at-least-32-characters-long',
      );
      expect(jwtConfig!.refreshSecret).toBe(
        'test-refresh-secret-key-that-is-at-least-32-characters-long',
      );
      expect(jwtConfig!.accessTokenExpiry).toBeDefined();
      expect(jwtConfig!.refreshTokenExpiry).toBeDefined();
    });

    it('should handle rapid consecutive token operations', () => {
      const payload: JwtPayload = {
        sub: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
      };

      // Simulate rapid token generation and verification like in registration flows
      const tokens: string[] = [];
      for (let i = 0; i < 5; i++) {
        const token = jwtService.sign({
          ...payload,
          email: `test${i}@example.com`,
        });
        tokens.push(token);
      }

      // Verify all tokens can be decoded immediately
      tokens.forEach((token, index) => {
        const decodedPayload = jwtService.verify(token);
        expect(decodedPayload.email).toBe(`test${index}@example.com`);
      });
    });
  });

  describe('Environment Variable Integration', () => {
    it('should properly load AUTO_VERIFY_WHEN_EMAIL_DISABLED configuration', () => {
      const emailConfig = configService.get('email', { infer: true });

      expect(emailConfig).toBeDefined();
      expect(emailConfig!.enabled).toBe(false);
      expect(emailConfig!.autoVerifyWhenDisabled).toBe(true);
    });

    it('should validate all required JWT environment variables are loaded', () => {
      const jwtConfig = configService.get('jwt', { infer: true });

      expect(jwtConfig!.secret).toBeTruthy();
      expect(jwtConfig!.refreshSecret).toBeTruthy();
      expect(jwtConfig!.accessTokenExpiry).toBeTruthy();
      expect(jwtConfig!.refreshTokenExpiry).toBeTruthy();

      // Validate secret length requirement
      expect(jwtConfig!.secret.length).toBeGreaterThanOrEqual(32);
      expect(jwtConfig!.refreshSecret.length).toBeGreaterThanOrEqual(32);
    });
  });

  describe('Error Scenarios', () => {
    it('should handle invalid tokens gracefully', () => {
      const invalidToken = 'invalid.jwt.token';

      expect(() => {
        jwtService.verify(invalidToken);
      }).toThrow();
    });

    it('should handle tokens with mismatched signatures', () => {
      // Create a token with different secret
      const otherJwtService = new JwtService({
        secret: 'different-secret-key-for-testing-purposes-only',
      });
      const payload: JwtPayload = {
        sub: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
      };

      const tokenWithDifferentSecret = otherJwtService.sign(payload);

      expect(() => {
        jwtService.verify(tokenWithDifferentSecret);
      }).toThrow();
    });

    it('should handle expired tokens when expiration is checked', () => {
      const payload: JwtPayload = {
        sub: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
      };

      // Create a token that expires immediately
      const expiredToken = jwtService.sign(payload, { expiresIn: '0s' });

      // Wait a moment to ensure expiration
      return new Promise(resolve => {
        setTimeout(() => {
          expect(() => {
            jwtService.verify(expiredToken);
          }).toThrow();
          resolve(undefined);
        }, 10);
      });
    });
  });

  describe('Real-world Scenario: Registration to API Access', () => {
    it('should simulate the complete registration-to-API-access flow', async () => {
      // This test simulates the exact scenario described in the original issue:
      // 1. User registers
      // 2. Token is generated during registration
      // 3. User immediately makes an API call with that token

      const mockUser = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        email: 'integration.test@example.com',
        username: 'integrationtest',
        first_name: 'Integration',
        last_name: 'Test',
        is_verified: true,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
        avatar_url: null,
        password: null,
        oauth_accounts: [],
        projects: [],
        projectMemberships: [],
        taskAssignments: [],
        createdTasks: [],
        refreshTokens: [],
        loginAttempts: [],
        emailVerificationTokens: [],
      };

      // Step 1: Simulate token generation (like in AuthService.generateAuthResponse)
      const payload: JwtPayload = {
        sub: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
      };

      const accessToken = jwtService.sign(payload);
      expect(accessToken).toBeDefined();

      // Step 2: Immediately verify token (like JWT strategy would do)
      const verifyOptions = JwtConfigFactory.createVerifyOptions();
      let decodedPayload: any;

      expect(() => {
        decodedPayload = jwtService.verify(accessToken, verifyOptions);
      }).not.toThrow();

      // Step 3: Validate token contains expected data
      expect(decodedPayload.sub).toBe(mockUser.id);
      expect(decodedPayload.email).toBe(mockUser.email);
      expect(decodedPayload.username).toBe(mockUser.username);
      expect(decodedPayload.iss).toBe('task-management-api');
      expect(decodedPayload.aud).toBe('task-management-app');
      expect(decodedPayload.iat).toBeDefined();
      expect(decodedPayload.exp).toBeDefined();

      // Step 4: Verify timing constraints (token should be valid for at least 14 minutes)
      const now = Math.floor(Date.now() / 1000);
      expect(decodedPayload.exp - decodedPayload.iat).toBeGreaterThan(14 * 60); // At least 14 minutes
    });
  });
});
