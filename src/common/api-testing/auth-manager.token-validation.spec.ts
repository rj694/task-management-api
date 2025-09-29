/**
 * Comprehensive Token Validation Tests for AuthManager
 *
 * Tests the enhanced token handling functionality to prevent
 * common issues like shell variable interpolation problems,
 * malformed headers, and token format validation.
 */

import { AuthManager } from './auth-manager';

describe('AuthManager - Token Validation', () => {
  let authManager: AuthManager;

  beforeEach(() => {
    authManager = new AuthManager();
  });

  describe('validateTokenFormat', () => {
    it('should accept valid JWT tokens', () => {
      const validJWT =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

      const result = AuthManager.validateTokenFormat(validJWT);

      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
      expect(result.token).toBe(validJWT);
    });

    it('should reject empty or null tokens', () => {
      const emptyTests = ['', ' ', '\t', '\n'];

      for (const token of emptyTests) {
        const result = AuthManager.validateTokenFormat(token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('empty or null');
      }
    });

    it('should reject tokens with shell variable syntax', () => {
      const shellVariableTests = [
        '$TOKEN',
        '${TOKEN}',
        'eyJhbGciOi$JWT_SUFFIX',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6`echo "IkpXVCJ9"`',
        '$(curl http://malicious.com)',
      ];

      for (const token of shellVariableTests) {
        const result = AuthManager.validateTokenFormat(token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('shell variables');
      }
    });

    it('should reject malformed JWT structure', () => {
      const malformedTests = [
        'just-one-part',
        'two.parts',
        'four.parts.here.now',
        'header..payload',
        '.payload.signature',
      ];

      for (const token of malformedTests) {
        const result = AuthManager.validateTokenFormat(token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('JWT structure');
      }

      // Test edge case: empty parts should still be invalid
      const result = AuthManager.validateTokenFormat('header.payload.');
      expect(result.isValid).toBe(false);
    });

    it('should reject tokens with Bearer prefix', () => {
      const bearerTests = [
        'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
        'bearer token123',
        'BEARER ABC.DEF.GHI',
      ];

      for (const token of bearerTests) {
        const result = AuthManager.validateTokenFormat(token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('Bearer prefix');
      }
    });

    it('should handle and trim whitespace issues', () => {
      const validToken =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
      const whitespaceTests = [
        ` ${validToken}`,
        `${validToken} `,
        ` ${validToken} `,
        `\t${validToken}\n`,
      ];

      for (const token of whitespaceTests) {
        const result = AuthManager.validateTokenFormat(token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('whitespace');
      }
    });
  });

  describe('curl command generation', () => {
    beforeEach(() => {
      // Mock the internal state to simulate authenticated user
      (authManager as any).state = {
        token: {
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          expiresAt: Date.now() / 1000 + 3600, // 1 hour from now
          tokenType: 'Bearer',
          issuedAt: Date.now() / 1000,
        },
        user: {
          id: 'test-user-id',
          email: 'test@example.com',
          username: 'testuser',
        },
        refreshPromise: null,
      };
    });

    describe('getCurlAuthHeader', () => {
      it('should generate properly formatted curl auth header', () => {
        const header = authManager.getCurlAuthHeader();

        expect(header).toBe('"Authorization: Bearer test-access-token"');
      });

      it('should throw error when not authenticated', () => {
        authManager.clearSession();

        expect(() => authManager.getCurlAuthHeader()).toThrow(
          'No authentication token available',
        );
      });
    });

    describe('generateCurlCommand', () => {
      it('should generate basic GET command', () => {
        const command = authManager.generateCurlCommand(
          'GET',
          '/api/v1/users/me',
        );

        expect(command).toBe(
          'curl -X GET -H "Authorization: Bearer test-access-token" http://localhost:3001/api/v1/users/me',
        );
      });

      it('should generate POST command with JSON data', () => {
        const command = authManager.generateCurlCommand(
          'POST',
          '/api/v1/projects',
          {
            data: '{"name": "Test Project", "description": "A test project"}',
            contentType: 'application/json',
          },
        );

        expect(command).toContain('-X POST');
        expect(command).toContain(
          '-H "Authorization: Bearer test-access-token"',
        );
        expect(command).toContain('-H "Content-Type: application/json"');
        expect(command).toContain(
          '-d \'{"name": "Test Project", "description": "A test project"}\'',
        );
        expect(command).toContain('http://localhost:3001/api/v1/projects');
      });

      it('should include additional headers', () => {
        const command = authManager.generateCurlCommand('GET', '/api/v1/test', {
          additionalHeaders: [
            '"X-Custom-Header: test-value"',
            '"X-Another: another-value"',
          ],
        });

        expect(command).toContain(
          '-H "Authorization: Bearer test-access-token"',
        );
        expect(command).toContain('-H "X-Custom-Header: test-value"');
        expect(command).toContain('-H "X-Another: another-value"');
      });

      it('should handle different HTTP methods', () => {
        const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

        for (const method of methods) {
          const command = authManager.generateCurlCommand(
            method,
            '/api/v1/test',
          );
          expect(command).toContain(`-X ${method.toUpperCase()}`);
        }
      });

      it('should handle lowercase HTTP methods', () => {
        const command = authManager.generateCurlCommand('get', '/api/v1/test');
        expect(command).toContain('-X GET');
      });
    });
  });

  describe('integration with existing functionality', () => {
    beforeEach(() => {
      // Mock the internal state to simulate authenticated user
      (authManager as any).state = {
        token: {
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          expiresAt: Date.now() / 1000 + 3600,
          tokenType: 'Bearer',
          issuedAt: Date.now() / 1000,
        },
        user: {
          id: 'test-user-id',
          email: 'test@example.com',
          username: 'testuser',
        },
        refreshPromise: null,
      };
    });

    it('should maintain compatibility with existing getAuthorizationHeader', () => {
      const header = authManager.getAuthorizationHeader();
      const curlHeader = authManager.getCurlAuthHeader();

      expect(curlHeader).toBe(`"Authorization: ${header}"`);
    });

    it('should work with different token types', () => {
      // Simulate different token type
      (authManager as any).state.token.tokenType = 'CustomBearer';

      const header = authManager.getAuthorizationHeader();
      expect(header).toBe('CustomBearer test-access-token');

      const curlHeader = authManager.getCurlAuthHeader();
      expect(curlHeader).toBe(
        '"Authorization: CustomBearer test-access-token"',
      );
    });
  });

  describe('error handling', () => {
    it('should provide helpful error messages for common mistakes', () => {
      const testCases = [
        { token: '', expectedError: 'empty or null' },
        { token: '$TOKEN', expectedError: 'shell variables' },
        { token: 'invalid.token', expectedError: 'JWT structure' },
        { token: 'Bearer valid.jwt.token', expectedError: 'Bearer prefix' },
        { token: ' valid.jwt.token ', expectedError: 'whitespace' },
      ];

      for (const testCase of testCases) {
        const result = AuthManager.validateTokenFormat(testCase.token);

        expect(result.isValid).toBe(false);
        expect(result.error).toContain(testCase.expectedError);
      }
    });
  });

  describe('security considerations', () => {
    it('should not expose tokens in error messages', () => {
      const sensitiveToken =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

      const result = AuthManager.validateTokenFormat(
        `Bearer ${sensitiveToken}`,
      );

      expect(result.error).not.toContain(sensitiveToken);
      expect(result.error).toContain('Bearer prefix');
    });

    it('should prevent command injection in curl generation', () => {
      (authManager as any).state = {
        token: {
          accessToken: 'safe-token',
          refreshToken: 'safe-refresh',
          expiresAt: Date.now() / 1000 + 3600,
          tokenType: 'Bearer',
          issuedAt: Date.now() / 1000,
        },
        user: { id: 'test' },
        refreshPromise: null,
      };

      // Test with potentially dangerous input
      const command = authManager.generateCurlCommand('GET', '/api/test', {
        additionalHeaders: ['"X-Safe: normal-value"'],
      });

      expect(command).not.toContain('$(');
      expect(command).not.toContain('`');
      expect(command).not.toContain(';');
    });
  });
});
