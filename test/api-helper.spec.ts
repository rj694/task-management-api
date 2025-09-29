import {
  ShellDetector,
  JsonValidator,
  JsonEscaper,
  ApiHelperCli,
} from '../scripts/api-helper.js';

describe('API Helper Utilities', () => {
  describe('ShellDetector', () => {
    let shellDetector: any;

    beforeEach(() => {
      shellDetector = new (ShellDetector as any)();
    });

    describe('constructor', () => {
      it('should detect platform and shell', () => {
        const info = shellDetector.getShellInfo();
        expect(info.platform).toBeDefined();
        expect(info.shell).toBeDefined();
        expect(info.shell.name).toBeDefined();
        expect(info.shell.type).toMatch(/^(unix|windows)$/);
      });

      it('should detect shell capabilities', () => {
        const info = shellDetector.getShellInfo();
        expect(typeof info.shell.supportsDoubleQuotes).toBe('boolean');
        expect(typeof info.shell.supportsEscaping).toBe('boolean');
      });
    });

    describe('getShellInfo', () => {
      it('should return comprehensive shell information', () => {
        const info = shellDetector.getShellInfo();

        expect(info).toMatchObject({
          platform: expect.any(String),
          shell: expect.objectContaining({
            name: expect.any(String),
            type: expect.stringMatching(/^(unix|windows)$/),
            supportsDoubleQuotes: expect.any(Boolean),
            supportsEscaping: expect.any(Boolean),
          }),
          isWindows: expect.any(Boolean),
          isUnix: expect.any(Boolean),
          canEscapeJson: expect.any(Boolean),
        });
      });

      it('should correctly identify Windows vs Unix', () => {
        const info = shellDetector.getShellInfo();
        expect(info.isWindows).toBe(!info.isUnix);
      });
    });
  });

  describe('JsonValidator', () => {
    describe('validate', () => {
      it('should validate correct JSON strings', () => {
        const validJsons = [
          '{"email":"test@example.com","password":"SecurePassword123!"}',
          '{"name":"Test Project","description":"A test project"}',
          '{"array":[1,2,3],"object":{"nested":true}}',
          '{"unicode":"José María 🌟","special":"chars!@#$%"}',
        ];

        validJsons.forEach(json => {
          const result = (JsonValidator as any).validate(json);
          expect(result.valid).toBe(true);
          expect(result.parsed).toBeDefined();
          expect(result.originalLength).toBe(json.length);
          expect(result.formattedLength).toBeGreaterThan(0);
        });
      });

      it('should identify invalid JSON strings', () => {
        const invalidJsons = [
          // Single quotes instead of double quotes
          "{'email':'test@example.com','password':'test123'}",
          // Unescaped quotes
          '{"password":"test"quote"}',
          // Trailing comma
          '{"name":"test","age":25,}',
          // Unquoted property names
          '{email:"test@example.com",password:"test123"}',
          // Incomplete JSON
          '{"email":"test@example.com","password":"test123"',
          // Invalid escape sequences
          '{"name":"test\\x","email":"test@example.com"}',
        ];

        invalidJsons.forEach(json => {
          const result = (JsonValidator as any).validate(json);
          expect(result.valid).toBe(false);
          expect(result.error).toBeDefined();
          expect(result.suggestion).toBeDefined();
        });
      });

      it('should provide helpful error positions', () => {
        const jsonWithError =
          '{"email":"test@example.com","password":"bad"quote"}';
        const result = (JsonValidator as any).validate(jsonWithError);

        expect(result.valid).toBe(false);
        expect(result.position).toBeGreaterThan(0);
      });

      it('should provide contextual problem areas', () => {
        const jsonWithError = '{"test": malformed}';
        const result = (JsonValidator as any).validate(jsonWithError);

        expect(result.valid).toBe(false);
        expect(result.problemArea).toContain('>>>');
        expect(result.problemArea).toContain('<<<');
      });
    });

    describe('getSuggestionForError', () => {
      it('should suggest fixes for single quote errors', () => {
        const errorMessage = 'Unexpected token in JSON';
        const jsonString = "{'email': 'test@example.com'}";
        const suggestion = (JsonValidator as any).getSuggestionForError(
          errorMessage,
          jsonString,
          1,
        );

        expect(suggestion).toContain('double quotes');
        expect(suggestion).toContain('single quotes');
      });

      it('should suggest fixes for escaped character errors', () => {
        const errorMessage = 'Bad escaped character in JSON';
        const jsonString = '{"password":"test!"}';
        const suggestion = (JsonValidator as any).getSuggestionForError(
          errorMessage,
          jsonString,
          15,
        );

        expect(suggestion).toContain('JSON.stringify');
        expect(suggestion).toContain('escaping');
      });

      it('should suggest fixes for trailing comma errors', () => {
        const errorMessage = 'Trailing comma in object';
        const jsonString = '{"name":"test",}';
        const suggestion = (JsonValidator as any).getSuggestionForError(
          errorMessage,
          jsonString,
          14,
        );

        expect(suggestion).toContain('trailing comma');
        expect(suggestion).toContain('Remove');
      });
    });
  });

  describe('JsonEscaper', () => {
    let shellDetector: any;
    let jsonEscaper: any;

    beforeEach(() => {
      shellDetector = new (ShellDetector as any)();
      jsonEscaper = new (JsonEscaper as any)(shellDetector);
    });

    describe('escapeForShell', () => {
      it('should successfully escape valid JSON', () => {
        const validJson =
          '{"email":"admin@taskmanager.com","password":"SecurePassword123!"}';
        const result = jsonEscaper.escapeForShell(validJson);

        expect(result.success).toBe(true);
        expect(result.original).toBe(validJson);
        expect(result.escaped).toBeDefined();
        expect(result.method).toMatch(/^(unix|windows)$/);
        expect(result.shell).toBeDefined();
        expect(result.platform).toBeDefined();
        expect(result.validation.valid).toBe(true);
      });

      it('should reject invalid JSON', () => {
        const invalidJson = '{email: "test@example.com"}';
        const result = jsonEscaper.escapeForShell(invalidJson);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid JSON provided');
        expect(result.validation.valid).toBe(false);
        expect(result.recommendation).toBe('Fix JSON syntax before escaping');
      });

      it('should handle special characters in passwords', () => {
        const jsonWithSpecialChars = JSON.stringify({
          email: 'test@example.com',
          password: 'P@ssw0rd!#$%',
        });

        const result = jsonEscaper.escapeForShell(jsonWithSpecialChars);

        expect(result.success).toBe(true);
        expect(result.escaped).toBeDefined();
        expect(result.escaped).not.toBe(jsonWithSpecialChars); // Should be escaped
      });

      it('should handle Unicode characters correctly', () => {
        const jsonWithUnicode = JSON.stringify({
          name: 'José María 🌟',
          email: 'jose@example.com',
        });

        const result = jsonEscaper.escapeForShell(jsonWithUnicode);

        expect(result.success).toBe(true);
        expect(result.escaped).toBeDefined();
      });
    });

    describe('escapeForUnix', () => {
      it('should escape double quotes and backslashes for Unix shells', () => {
        const json = '{"message":"Hello \\"World\\"","path":"C:\\\\test"}';
        const escaped = jsonEscaper.escapeForUnix(json);

        expect(escaped).toContain('\\"');
        expect(escaped).toMatch(/^"/);
        expect(escaped).toMatch(/"$/);
      });
    });

    describe('escapeForWindows', () => {
      it('should handle PowerShell escaping', () => {
        // Mock PowerShell shell by creating a new shell detector
        const mockShellDetector = {
          getShellInfo: () => ({
            platform: 'win32',
            shell: {
              name: 'powershell',
              type: 'windows',
              supportsDoubleQuotes: true,
              supportsEscaping: true,
            },
            isWindows: true,
            isUnix: false,
            canEscapeJson: true,
          }),
          shell: {
            name: 'powershell',
            type: 'windows',
            supportsDoubleQuotes: true,
            supportsEscaping: true,
          },
        };

        const mockJsonEscaper = new (JsonEscaper as any)(mockShellDetector);
        const json = '{"email":"test@example.com","password":"SecurePass123!"}';
        const escaped = mockJsonEscaper.escapeForWindows(json);

        expect(escaped).toMatch(/^'/);
        expect(escaped).toMatch(/'$/);
      });

      it('should handle cmd.exe escaping', () => {
        // Mock cmd.exe shell by creating a new shell detector
        const mockShellDetector = {
          getShellInfo: () => ({
            platform: 'win32',
            shell: {
              name: 'cmd',
              type: 'windows',
              supportsDoubleQuotes: true,
              supportsEscaping: false,
            },
            isWindows: true,
            isUnix: false,
            canEscapeJson: false,
          }),
          shell: {
            name: 'cmd',
            type: 'windows',
            supportsDoubleQuotes: true,
            supportsEscaping: false,
          },
        };

        const mockJsonEscaper = new (JsonEscaper as any)(mockShellDetector);
        const json = '{"email":"test@example.com"}';
        const escaped = mockJsonEscaper.escapeForWindows(json);

        expect(escaped).toContain('""');
        expect(escaped).toMatch(/^"/);
        expect(escaped).toMatch(/"$/);
      });
    });

    describe('generateCurlCommand', () => {
      it('should generate GET curl commands', () => {
        const result = jsonEscaper.generateCurlCommand('GET', '/projects');

        expect(result.success).toBe(true);
        expect(result.command).toContain('curl');
        expect(result.command).toContain('GET');
        expect(result.command).toContain('/projects');
        expect(result.method).toBe('GET');
        expect(result.url).toContain('http://localhost:3000/api/projects');
      });

      it('should generate POST curl commands with JSON data', () => {
        const jsonData =
          '{"name":"Test Project","description":"A test project"}';
        const result = jsonEscaper.generateCurlCommand(
          'POST',
          '/projects',
          jsonData,
        );

        expect(result.success).toBe(true);
        expect(result.command).toContain('curl');
        expect(result.command).toContain('-X POST');
        expect(result.command).toContain('-H "Content-Type: application/json"');
        expect(result.command).toContain('-d');
        expect(result.data).toBe(jsonData);
      });

      it('should include authorization header when token is provided', () => {
        const options = { token: 'test-jwt-token' };
        const result = jsonEscaper.generateCurlCommand(
          'GET',
          '/projects',
          null,
          options,
        );

        expect(result.success).toBe(true);
        expect(result.command).toContain(
          'Authorization: Bearer test-jwt-token',
        );
      });

      it('should handle invalid JSON data', () => {
        const invalidJson = '{invalid: json}';
        const result = jsonEscaper.generateCurlCommand(
          'POST',
          '/auth/login',
          invalidJson,
        );

        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid JSON data provided');
        expect(result.validation).toBeDefined();
        expect(result.validation.valid).toBe(false);
      });

      it('should accept object data and convert to JSON', () => {
        const objectData = {
          email: 'test@example.com',
          password: 'SecurePass123!',
        };
        const result = jsonEscaper.generateCurlCommand(
          'POST',
          '/auth/login',
          objectData,
        );

        expect(result.success).toBe(true);
        expect(result.data).toBe(JSON.stringify(objectData));
      });

      it('should support custom base URLs', () => {
        const options = { baseUrl: 'https://api.example.com/v1' };
        const result = jsonEscaper.generateCurlCommand(
          'GET',
          '/health',
          null,
          options,
        );

        expect(result.success).toBe(true);
        expect(result.url).toBe('https://api.example.com/v1/health');
      });

      it('should support custom headers', () => {
        const options = {
          headers: {
            'X-API-Key': 'test-api-key',
            'User-Agent': 'test-agent',
          },
        };
        const result = jsonEscaper.generateCurlCommand(
          'GET',
          '/projects',
          null,
          options,
        );

        expect(result.success).toBe(true);
        expect(result.command).toContain('X-API-Key: test-api-key');
        expect(result.command).toContain('User-Agent: test-agent');
      });

      it('should support verbose mode', () => {
        const options = { verbose: true };
        const result = jsonEscaper.generateCurlCommand(
          'GET',
          '/projects',
          null,
          options,
        );

        expect(result.success).toBe(true);
        expect(result.command).toContain('-v');
      });
    });
  });

  describe('ApiHelperCli', () => {
    let cli: any; // Use any type to bypass TypeScript checking for JS imports
    let consoleSpy: jest.SpyInstance;

    beforeEach(() => {
      cli = new (ApiHelperCli as any)();
      consoleSpy = jest.spyOn(console, 'log').mockImplementation();
    });

    afterEach(() => {
      consoleSpy.mockRestore();
    });

    describe('print methods', () => {
      it('should print messages with colors', () => {
        cli.print('test message', 'green');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('test message'),
        );
      });

      it('should print error messages', () => {
        cli.printError('error message');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('❌ error message'),
        );
      });

      it('should print success messages', () => {
        cli.printSuccess('success message');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('✅ success message'),
        );
      });

      it('should print warning messages', () => {
        cli.printWarning('warning message');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('⚠️  warning message'),
        );
      });

      it('should print info messages', () => {
        cli.printInfo('info message');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('ℹ️  info message'),
        );
      });
    });

    describe('handleEscape', () => {
      it('should handle valid JSON escaping', () => {
        const validJson =
          '{"email":"test@example.com","password":"SecurePass123!"}';
        cli.handleEscape(validJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('JSON successfully escaped!'),
        );
      });

      it('should handle invalid JSON gracefully', () => {
        const invalidJson = '{email: "test@example.com"}';
        cli.handleEscape(invalidJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Failed to escape JSON'),
        );
      });
    });

    describe('handleTestJson', () => {
      it('should validate correct JSON', () => {
        const validJson =
          '{"email":"test@example.com","password":"SecurePass123!"}';
        cli.handleTestJson(validJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('JSON is valid!'),
        );
      });

      it('should identify invalid JSON', () => {
        const invalidJson = '{email: "test@example.com"}';
        cli.handleTestJson(invalidJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('JSON is invalid!'),
        );
      });

      it('should show error details for invalid JSON', () => {
        const invalidJson = '{"test": }';
        cli.handleTestJson(invalidJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Error:'),
        );
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Suggestion:'),
        );
      });
    });

    describe('handleCurl', () => {
      it('should generate GET curl commands', () => {
        cli.handleCurl('GET', '/projects');

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Curl command generated!'),
        );
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('curl'),
        );
      });

      it('should generate POST curl commands with JSON', () => {
        const jsonData = '{"name":"Test Project"}';
        cli.handleCurl('POST', '/projects', jsonData);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Curl command generated!'),
        );
      });

      it('should warn about missing authentication token', () => {
        // Ensure TOKEN is not set
        delete process.env.TOKEN;

        cli.handleCurl('POST', '/projects', '{"name":"Test"}');

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('No authentication token found'),
        );
      });

      it('should handle invalid JSON in curl generation', () => {
        const invalidJson = '{name: "test"}';
        cli.handleCurl('POST', '/projects', invalidJson);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Failed to generate curl command'),
        );
      });
    });

    describe('command line parsing', () => {
      it('should show help when no arguments provided', () => {
        cli.run([]);
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Task Management API'),
        );
      });

      it('should show help with --help flag', () => {
        cli.run(['--help']);
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('USAGE:'),
        );
      });

      it('should show examples with --examples flag', () => {
        cli.run(['--examples']);
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('API Helper Examples'),
        );
      });

      it('should show shell info with --shell-info flag', () => {
        cli.run(['--shell-info']);
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Shell Environment Information'),
        );
      });

      it('should handle escape command', () => {
        const validJson = '{"email":"test@example.com"}';
        cli.run(['--escape', validJson]);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Escaping JSON'),
        );
      });

      it('should handle test-json command', () => {
        const validJson = '{"email":"test@example.com"}';
        cli.run(['--test-json', validJson]);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Testing JSON validity'),
        );
      });

      it('should handle curl-post command', () => {
        const endpoint = '/auth/login';
        const jsonData = '{"email":"test@example.com","password":"test123"}';
        cli.run(['--curl-post', endpoint, jsonData]);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Generating POST curl command'),
        );
      });

      it('should handle unknown commands gracefully', () => {
        cli.run(['--unknown-command']);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Unknown command'),
        );
      });
    });
  });

  describe('Integration tests', () => {
    it('should handle complete workflow: validate -> escape -> generate curl', () => {
      const cli = new (ApiHelperCli as any)();
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      const testJson = JSON.stringify({
        email: 'admin@taskmanager.com',
        password: 'SecurePassword123!',
      });

      // Test JSON validation
      cli.handleTestJson(testJson);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('JSON is valid!'),
      );

      // Test JSON escaping
      cli.handleEscape(testJson);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('JSON successfully escaped!'),
      );

      // Test curl generation
      cli.handleCurl('POST', '/auth/login', testJson);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Curl command generated!'),
      );

      consoleSpy.mockRestore();
    });

    it('should handle edge cases with special characters', () => {
      const cli = new (ApiHelperCli as any)();
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      const specialCharsJson = JSON.stringify({
        email: 'test@example.com',
        password: 'P@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./',
        name: 'José María 🌟',
        description: 'Special chars: "quotes" & \'apostrophes\'',
      });

      // Should handle all special characters correctly
      cli.handleTestJson(specialCharsJson);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('JSON is valid!'),
      );

      cli.handleEscape(specialCharsJson);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('JSON successfully escaped!'),
      );

      consoleSpy.mockRestore();
    });

    it('should provide helpful error messages for common mistakes', () => {
      const cli = new (ApiHelperCli as any)();
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

      const commonMistakes = [
        "{'email': 'test@example.com'}", // Single quotes
        '{"email": test@example.com}', // Missing quotes around value
        '{email: "test@example.com"}', // Missing quotes around key
        '{"email": "test@example.com",}', // Trailing comma
      ];

      commonMistakes.forEach(json => {
        cli.handleTestJson(json);
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('JSON is invalid!'),
        );
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Suggestion:'),
        );
      });

      consoleSpy.mockRestore();
    });
  });

  describe('Error handling', () => {
    it('should gracefully handle null and undefined inputs', () => {
      expect(() => {
        (JsonValidator as any).validate(null as any);
      }).not.toThrow();

      expect(() => {
        (JsonValidator as any).validate(undefined as any);
      }).not.toThrow();
    });

    it('should handle empty strings', () => {
      const result = (JsonValidator as any).validate('');
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle very large JSON strings', () => {
      const largeObject = {
        data: 'x'.repeat(10000),
        array: Array(1000).fill('test'),
      };
      const largeJson = JSON.stringify(largeObject);

      const result = (JsonValidator as any).validate(largeJson);
      expect(result.valid).toBe(true);
    });

    it('should handle malformed Unicode sequences', () => {
      const invalidUnicodeJson = '{"name": "test\\uXXXX"}';
      const result = (JsonValidator as any).validate(invalidUnicodeJson);

      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Performance tests', () => {
    it('should validate JSON quickly', () => {
      const testJson = JSON.stringify({
        email: 'test@example.com',
        password: 'SecurePassword123!',
      });

      const startTime = Date.now();
      (JsonValidator as any).validate(testJson);
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(100); // Should complete in under 100ms
    });

    it('should handle multiple validations efficiently', () => {
      const testJsons = Array(100)
        .fill(null)
        .map((_, i) =>
          JSON.stringify({
            email: `test${i}@example.com`,
            password: `Password${i}!`,
          }),
        );

      const startTime = Date.now();
      testJsons.forEach(json => (JsonValidator as any).validate(json));
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(1000); // Should complete 100 validations in under 1 second
    });
  });
});
