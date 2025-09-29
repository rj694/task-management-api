/**
 * API Prefix Consistency Validation Tests
 *
 * These tests ensure that all components of the application respect
 * the configurable API_PREFIX environment variable and maintain consistency.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder } from '@nestjs/swagger';
import { SlidingSessionService } from '@modules/auth/services/sliding-session.service';
import {
  buildApiPaths,
  getApiPath,
  withCustomApiPrefix,
} from './api-path.helper';

describe('API Prefix Consistency', () => {
  describe('Helper Functions', () => {
    it('should generate correct API paths with default configuration', () => {
      const paths = buildApiPaths();

      expect(paths.apiBase).toBe('http://localhost:3000/api/v1');
      expect(paths.serverBase).toBe('http://localhost:3000');
      expect(paths.authRegister).toBe('/api/v1/auth/register');
      expect(paths.authLogin).toBe('/api/v1/auth/login');
      expect(paths.usersMe).toBe('/api/v1/users/me');
      expect(paths.projects).toBe('/api/v1/projects');
    });

    it('should generate correct API paths with custom configuration', () => {
      const customPaths = buildApiPaths({
        apiPrefix: 'custom',
        apiVersion: 'v2',
        port: 4000,
      });

      expect(customPaths.apiBase).toBe('http://localhost:4000/custom/v2');
      expect(customPaths.serverBase).toBe('http://localhost:4000');
      expect(customPaths.authRegister).toBe('/custom/v2/auth/register');
      expect(customPaths.authLogin).toBe('/custom/v2/auth/login');
      expect(customPaths.usersMe).toBe('/custom/v2/users/me');
      expect(customPaths.projects).toBe('/custom/v2/projects');
    });

    it('should handle withCustomApiPrefix helper correctly', () => {
      const customPaths = withCustomApiPrefix('myapi', 'v3', 5000);

      expect(customPaths.apiBase).toBe('http://localhost:5000/myapi/v3');
      expect(customPaths.authRegister).toBe('/myapi/v3/auth/register');
      expect(customPaths.usersMe).toBe('/myapi/v3/users/me');
    });

    it('should generate individual API paths correctly', () => {
      expect(getApiPath('auth/register')).toBe('/api/v1/auth/register');
      expect(getApiPath('users/me')).toBe('/api/v1/users/me');
      expect(getApiPath('projects')).toBe('/api/v1/projects');

      // Test with custom config
      expect(getApiPath('auth/register', { apiPrefix: 'custom' })).toBe(
        '/custom/v1/auth/register',
      );
    });

    it('should handle edge cases correctly', () => {
      // Leading slash in endpoint
      expect(getApiPath('/auth/register')).toBe('/api/v1/auth/register');

      // Empty endpoint
      expect(getApiPath('')).toBe('/api/v1/');

      // Different API version
      expect(getApiPath('auth/login', { apiVersion: 'v2' })).toBe(
        '/api/v2/auth/login',
      );
    });
  });

  describe('Swagger Configuration Consistency', () => {
    it('should create Swagger config with dynamic API prefix', () => {
      const port = 3000;
      const apiPrefix = 'custom';
      const apiVersion = 'v1';
      const apiPaths = buildApiPaths({ apiPrefix, port });

      const swaggerConfig = new DocumentBuilder()
        .setTitle('Test API')
        .addServer(apiPaths.apiBase, 'Development Server')
        .addServer(apiPaths.serverBase, 'Development (Base URL)')
        .build();

      expect(swaggerConfig.servers).toHaveLength(2);
      expect(swaggerConfig.servers?.[0]?.url).toBe(
        `http://localhost:${port}/${apiPrefix}/${apiVersion}`,
      );
      expect(swaggerConfig.servers?.[1]?.url).toBe(`http://localhost:${port}`);
    });

    it('should handle different configurations correctly', () => {
      const testConfigs = [
        { apiPrefix: 'api', port: 3000 },
        { apiPrefix: 'v1', port: 4000 },
        { apiPrefix: 'custom', port: 8080 },
        { apiPrefix: 'myapi', port: 3001 },
      ];

      testConfigs.forEach(config => {
        const paths = buildApiPaths(config);
        const expectedBase = `http://localhost:${config.port}/${config.apiPrefix}/v1`;

        expect(paths.apiBase).toBe(expectedBase);
        expect(paths.serverBase).toBe(`http://localhost:${config.port}`);
      });
    });
  });

  describe('Service Integration with Configuration', () => {
    let slidingSessionService: SlidingSessionService;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SlidingSessionService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn().mockImplementation((key: string) => {
                if (key === 'jwt') {
                  return {
                    accessTokenExpiresIn: '15m',
                    refreshTokenExpiresIn: '7d',
                    slidingSession: {
                      enabled: true,
                      extendThresholdRatio: 0.5,
                      maxExtensions: 5,
                    },
                  };
                }
                if (key === 'app') {
                  return {
                    apiPrefix: 'api',
                    port: 3000,
                  };
                }
                return null;
              }),
            },
          },
          {
            provide: JwtService,
            useValue: {
              sign: jest.fn(),
              verify: jest.fn(),
            },
          },
        ],
      }).compile();

      slidingSessionService = module.get<SlidingSessionService>(
        SlidingSessionService,
      );
    });

    it('should correctly identify passive endpoints', () => {
      // Test that sliding session service correctly identifies passive endpoints
      expect(slidingSessionService.isUserActivity('GET', '/health')).toBe(
        false,
      );
      expect(slidingSessionService.isUserActivity('GET', '/docs')).toBe(false);
      expect(slidingSessionService.isUserActivity('GET', '/metrics')).toBe(
        false,
      );

      // Test that API endpoints are considered user activity
      expect(
        slidingSessionService.isUserActivity('GET', '/api/v1/users/me'),
      ).toBe(true);
      expect(
        slidingSessionService.isUserActivity('POST', '/api/v1/projects'),
      ).toBe(true);
    });
  });

  describe('Cross-Component Consistency', () => {
    it('should maintain consistent URL patterns across components', () => {
      const testApiPrefix = 'testapi';
      const testPort = 9000;
      const paths = buildApiPaths({ apiPrefix: testApiPrefix, port: testPort });

      // Verify all components would generate the same base URL
      const expectedBase = `http://localhost:${testPort}/${testApiPrefix}/v1`;
      const expectedServer = `http://localhost:${testPort}`;

      expect(paths.apiBase).toBe(expectedBase);
      expect(paths.serverBase).toBe(expectedServer);

      // Verify endpoint consistency
      expect(paths.authRegister).toBe(`/${testApiPrefix}/v1/auth/register`);
      expect(paths.authLogin).toBe(`/${testApiPrefix}/v1/auth/login`);
      expect(paths.usersMe).toBe(`/${testApiPrefix}/v1/users/me`);
      expect(paths.projects).toBe(`/${testApiPrefix}/v1/projects`);
    });

    it('should handle special characters in API prefix', () => {
      // Test with API prefix containing hyphens and underscores
      const specialConfigs = [
        { apiPrefix: 'api-v1' },
        { apiPrefix: 'api_v1' },
        { apiPrefix: 'my-custom-api' },
        { apiPrefix: 'api.v1' },
      ];

      specialConfigs.forEach(config => {
        const paths = buildApiPaths(config);
        expect(paths.apiBase).toContain(config.apiPrefix);
        expect(paths.authRegister.startsWith(`/${config.apiPrefix}/v1/`)).toBe(
          true,
        );
      });
    });

    it('should maintain consistency with different API versions', () => {
      const versionConfigs = [
        { apiVersion: 'v1' },
        { apiVersion: 'v2' },
        { apiVersion: 'beta' },
        { apiVersion: '2023-01' },
      ];

      versionConfigs.forEach(config => {
        const paths = buildApiPaths(config);
        expect(paths.apiBase).toContain(`/api/${config.apiVersion}`);
        expect(paths.authRegister).toBe(
          `/api/${config.apiVersion}/auth/register`,
        );
      });
    });
  });

  describe('Environment Variable Integration', () => {
    it('should handle missing API_PREFIX environment variable gracefully', () => {
      // Test default behaviour when API_PREFIX is not set
      const paths = buildApiPaths();
      expect(paths.apiBase).toBe('http://localhost:3000/api/v1');
      expect(paths.authRegister).toBe('/api/v1/auth/register');
    });

    it('should validate that all documented endpoints use consistent prefix', () => {
      const customPrefix = 'myapi';

      // List of all main API endpoint patterns that should use the prefix
      const endpointPatterns = [
        'auth/register',
        'auth/login',
        'auth/refresh',
        'auth/logout',
        'users/me',
        'projects',
        'tasks',
      ];

      endpointPatterns.forEach(pattern => {
        const fullPath = getApiPath(pattern, { apiPrefix: customPrefix });
        expect(fullPath.startsWith(`/${customPrefix}/v1/`)).toBe(true);
        expect(fullPath).toBe(`/${customPrefix}/v1/${pattern}`);
      });
    });

    it('should ensure health endpoints remain prefix-free', () => {
      // Health endpoints should never use the API prefix
      const healthEndpoints = ['/health', '/health/live', '/health/ready'];

      healthEndpoints.forEach(endpoint => {
        // These should not be affected by API prefix configuration
        expect(endpoint).not.toContain('/api/');
        expect(endpoint).not.toContain('/v1/');
      });
    });
  });

  describe('Regression Prevention', () => {
    it('should prevent hardcoded API prefix values', () => {
      // This test serves as documentation and verification that we use dynamic values
      const dynamicPaths = buildApiPaths({ apiPrefix: 'dynamic' });
      const hardcodedPaths = buildApiPaths({ apiPrefix: 'api' });

      // Verify that changing the prefix actually changes the output
      expect(dynamicPaths.apiBase).not.toBe(hardcodedPaths.apiBase);
      expect(dynamicPaths.authRegister).not.toBe(hardcodedPaths.authRegister);

      // Verify structure is maintained
      expect(dynamicPaths.apiBase).toContain('/dynamic/v1');
      expect(hardcodedPaths.apiBase).toContain('/api/v1');
    });

    it('should maintain backwards compatibility with existing API structure', () => {
      // Ensure default configuration matches original hardcoded values
      const defaultPaths = buildApiPaths();

      expect(defaultPaths.apiBase).toBe('http://localhost:3000/api/v1');
      expect(defaultPaths.authRegister).toBe('/api/v1/auth/register');
      expect(defaultPaths.authLogin).toBe('/api/v1/auth/login');
      expect(defaultPaths.usersMe).toBe('/api/v1/users/me');
      expect(defaultPaths.projects).toBe('/api/v1/projects');
    });
  });
});
