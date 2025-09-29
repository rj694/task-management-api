import {
  safeJsonParse,
  safeJsonStringify,
  validateJsonFormat,
  createShellSafeJson,
  generateNodeJsonCommand,
  sanitiseJsonForLogging,
  validateJsonStructure,
  diagnoseJsonIssues,
  JsonPerformanceHelper,
} from './json-helpers';

describe('JSON Helpers Utilities', () => {
  describe('safeJsonParse', () => {
    it('should successfully parse valid JSON', () => {
      const jsonString = '{"name": "test", "value": 123}';
      const result = safeJsonParse(jsonString);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ name: 'test', value: 123 });
      expect(result.error).toBeUndefined();
    });

    it('should handle invalid JSON with error information', () => {
      const jsonString = '{"name": "test", "value":}';
      const result = safeJsonParse(jsonString);

      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
      expect(result.error).toContain('Unexpected token');
    });

    it('should extract position information from errors', () => {
      const jsonString = '{"name": "test" "value": 123}'; // Missing comma
      const result = safeJsonParse(jsonString);

      expect(result.success).toBe(false);
      expect(result.position).toBeDefined();
    });

    it('should handle empty strings', () => {
      const result = safeJsonParse('');

      expect(result.success).toBe(false);
      expect(result.error).toBe('JSON string is empty');
    });

    it('should handle non-string input', () => {
      const result = safeJsonParse(123 as any);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Input must be a string');
    });

    it('should work with custom reviver function', () => {
      const jsonString = '{"date": "2023-01-01T00:00:00.000Z"}';
      const reviver = (key: string, value: any) => {
        if (key === 'date') return new Date(value);
        return value;
      };

      const result = safeJsonParse(jsonString, reviver);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        date: expect.any(Date),
      });
    });
  });

  describe('safeJsonStringify', () => {
    it('should successfully stringify valid objects', () => {
      const obj = { name: 'test', value: 123, nested: { array: [1, 2, 3] } };
      const result = safeJsonStringify(obj);

      expect(result.success).toBe(true);
      expect(result.data).toBe(
        '{"name":"test","value":123,"nested":{"array":[1,2,3]}}',
      );
    });

    it('should handle circular references', () => {
      const obj: any = { name: 'test' };
      obj.self = obj; // Create circular reference

      const result = safeJsonStringify(obj);

      expect(result.success).toBe(false);
      expect(result.error).toContain('circular');
    });

    it('should handle undefined values', () => {
      const result = safeJsonStringify(undefined);

      expect(result.success).toBe(false);
      expect(result.error).toContain('undefined result');
    });

    it('should work with replacer and space parameters', () => {
      const obj = { name: 'test', secret: 'hidden', value: 123 };
      const replacer = (key: string, value: any) => {
        if (key === 'secret') return '[REDACTED]';
        return value;
      };

      const result = safeJsonStringify(obj, replacer, 2);

      expect(result.success).toBe(true);
      expect(result.data).toContain('[REDACTED]');
      expect(result.data).toContain('\n'); // Pretty-printed with spaces
    });
  });

  describe('validateJsonFormat', () => {
    it('should validate correct JSON format', () => {
      const jsonString = '{"name": "test", "items": [1, 2, 3]}';
      const result = validateJsonFormat(jsonString);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should reject non-string input', () => {
      const result = validateJsonFormat(123 as any);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Input must be a string');
    });

    it('should reject strings exceeding maximum length', () => {
      const longString = 'x'.repeat(2000);
      const result = validateJsonFormat(`"${longString}"`, { maxLength: 1000 });

      expect(result.success).toBe(false);
      expect(result.error).toContain('exceeds maximum length');
    });

    it('should validate JSON structure in strict mode', () => {
      const result = validateJsonFormat('"just a string"', {
        strictMode: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('must start with { or [');
    });

    it('should allow primitive JSON in non-strict mode', () => {
      const result = validateJsonFormat('"just a string"', {
        strictMode: false,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('createShellSafeJson', () => {
    const testObject = {
      email: 'user@example.com',
      password: 'SecurePass123!',
    };

    it('should create single-quote format by default', () => {
      const result = createShellSafeJson(testObject);

      expect(result).toContain("curl -d '");
      expect(result).toContain('"email":"user@example.com"');
      expect(result).toContain('-H "Content-Type: application/json"');
    });

    it('should create double-quote format with proper escaping', () => {
      const result = createShellSafeJson(testObject, {
        outputFormat: 'double-quote',
      });

      expect(result).toContain('curl -d "');
      expect(result).toContain('\\"email\\":\\"user@example.com\\"');
    });

    it('should create heredoc format', () => {
      const result = createShellSafeJson(testObject, {
        outputFormat: 'heredoc',
      });

      expect(result).toContain("curl -d \"$(cat <<'EOF'");
      expect(result).toContain('EOF');
    });

    it('should create file format', () => {
      const result = createShellSafeJson(testObject, { outputFormat: 'file' });

      expect(result).toContain("echo '");
      expect(result).toContain('> data.json');
      expect(result).toContain('curl -d @data.json');
    });

    it('should optionally exclude Content-Type header', () => {
      const result = createShellSafeJson(testObject, {
        includeContentType: false,
      });

      expect(result).not.toContain('Content-Type');
    });
  });

  describe('generateNodeJsonCommand', () => {
    it('should generate proper Node.js command', () => {
      const obj = { email: 'user@example.com', password: 'SecurePass123!' };
      const result = generateNodeJsonCommand(obj);

      expect(result).toContain('JSON_DATA=$(node -e');
      expect(result).toContain('console.log(JSON.stringify(');
      expect(result).toContain('email');
    });

    it('should use custom variable name', () => {
      const obj = { test: 'data' };
      const result = generateNodeJsonCommand(obj, 'CUSTOM_VAR');

      expect(result).toContain('CUSTOM_VAR=$(node -e');
    });

    it('should handle complex objects', () => {
      const obj = { nested: { array: [1, 2, { inner: 'value' }] } };

      expect(() => {
        const result = generateNodeJsonCommand(obj);
        expect(result).toContain('JSON_DATA=');
      }).not.toThrow();
    });
  });

  describe('sanitiseJsonForLogging', () => {
    it('should redact sensitive keys', () => {
      const jsonString =
        '{"email":"user@example.com","password":"secret","token":"abc123"}';
      const result = sanitiseJsonForLogging(jsonString);

      expect(result).toContain('"password":"[REDACTED]"');
      expect(result).toContain('"token":"[REDACTED]"');
      expect(result).not.toContain('secret');
      expect(result).not.toContain('abc123');
    });

    it('should redact email addresses', () => {
      const jsonString =
        '{"contact":"user@example.com","backup":"admin@test.org"}';
      const result = sanitiseJsonForLogging(jsonString);

      expect(result).toContain('[EMAIL-REDACTED]');
      expect(result).not.toContain('user@example.com');
      expect(result).not.toContain('admin@test.org');
    });

    it('should redact credit card numbers', () => {
      const jsonString =
        '{"card":"1234-5678-9012-3456","card2":"1234567890123456"}';
      const result = sanitiseJsonForLogging(jsonString);

      expect(result).toContain('[CARD-REDACTED]');
      expect(result).not.toContain('1234-5678-9012-3456');
      expect(result).not.toContain('1234567890123456');
    });

    it('should truncate long strings', () => {
      const longJson = `{"data":"${'x'.repeat(1000)}"}`;
      const result = sanitiseJsonForLogging(longJson, { maxLength: 100 });

      expect(result.length).toBeLessThanOrEqual(103); // 100 + '...'
      expect(result).toMatch(/\.\.\.$/);
    });

    it('should apply custom redaction patterns', () => {
      const jsonString = '{"id":"ID-12345","reference":"REF-67890"}';
      const customPatterns = [
        { pattern: /ID-\d+/g, replacement: 'ID-REDACTED' },
        { pattern: /REF-\d+/g, replacement: 'REF-REDACTED' },
      ];

      const result = sanitiseJsonForLogging(jsonString, {
        redactPatterns: customPatterns,
      });

      expect(result).toContain('ID-REDACTED');
      expect(result).toContain('REF-REDACTED');
      expect(result).not.toContain('12345');
      expect(result).not.toContain('67890');
    });
  });

  describe('validateJsonStructure', () => {
    it('should validate simple objects', () => {
      const data = { name: 'test', value: 123, active: true };
      const result = validateJsonStructure(data);

      expect(result.success).toBe(true);
    });

    it('should reject functions by default', () => {
      const data = { name: 'test', func: () => 'hello' };
      const result = validateJsonStructure(data);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Functions are not allowed');
    });

    it('should allow functions when configured', () => {
      const data = { name: 'test', func: () => 'hello' };
      const result = validateJsonStructure(data, { allowFunctions: true });

      expect(result.success).toBe(true);
    });

    it('should reject undefined values by default', () => {
      const data = { name: 'test', value: undefined };
      const result = validateJsonStructure(data);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Undefined values are not allowed');
    });

    it('should reject objects exceeding max depth', () => {
      const deepObject: any = {};
      let current = deepObject;
      for (let i = 0; i < 15; i++) {
        current.next = {};
        current = current.next;
      }

      const result = validateJsonStructure(deepObject, { maxDepth: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Maximum depth');
    });

    it('should validate arrays', () => {
      const data = [1, 'test', { nested: true }, [1, 2, 3]];
      const result = validateJsonStructure(data);

      expect(result.success).toBe(true);
    });

    it('should reject symbols', () => {
      const data = { symbol: Symbol('test') };
      const result = validateJsonStructure(data);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Symbols are not allowed');
    });
  });

  describe('diagnoseJsonIssues', () => {
    it('should identify single quote issues', () => {
      const jsonString = "{'name': 'test', 'value': 123}";
      const result = diagnoseJsonIssues(jsonString);

      expect(result.isValid).toBe(false);
      expect(result.issues).toContain(
        'Contains single quotes (JSON requires double quotes)',
      );
      expect(result.suggestions).toContain(
        'Replace single quotes with double quotes for property names and string values',
      );
    });

    it('should identify trailing comma issues', () => {
      const jsonString = '{"name": "test", "value": 123,}';
      const result = diagnoseJsonIssues(jsonString);

      expect(result.isValid).toBe(false);
      expect(result.issues).toContain('Contains trailing commas');
    });

    it('should identify unquoted property names', () => {
      const jsonString = '{name: "test", value: 123}';
      const result = diagnoseJsonIssues(jsonString);

      expect(result.isValid).toBe(false);
      expect(result.issues).toContain('Contains unquoted property names');
    });

    it('should provide metadata about the JSON', () => {
      const jsonString =
        '{"password": "secret", "nested": {"array": [1, 2, 3]}}';
      const result = diagnoseJsonIssues(jsonString);

      expect(result.metadata.length).toBe(jsonString.length);
      expect(result.metadata.containsSensitiveData).toBe(true);
      expect(result.metadata.estimatedDepth).toBeGreaterThan(0);
    });

    it('should handle valid JSON', () => {
      const jsonString =
        '{"name": "test", "value": 123, "nested": {"array": [1, 2, 3]}}';
      const result = diagnoseJsonIssues(jsonString);

      expect(result.isValid).toBe(true);
      expect(result.issues).toHaveLength(0);
      expect(result.suggestions).toHaveLength(0);
    });
  });

  describe('JsonPerformanceHelper', () => {
    describe('parseJsonInChunks', () => {
      it('should parse JSON asynchronously', async () => {
        const jsonString = '{"large": "data", "numbers": [1, 2, 3, 4, 5]}';
        const result =
          await JsonPerformanceHelper.parseJsonInChunks(jsonString);

        expect(result.success).toBe(true);
        expect(result.data).toEqual({
          large: 'data',
          numbers: [1, 2, 3, 4, 5],
        });
      });

      it('should handle parse errors asynchronously', async () => {
        const jsonString = '{"invalid": json}';
        const result =
          await JsonPerformanceHelper.parseJsonInChunks(jsonString);

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      });
    });

    describe('parseWithProgress', () => {
      it('should parse with progress callbacks', async () => {
        const jsonString = '{"test": "data"}';
        const progressUpdates: number[] = [];

        const result = await JsonPerformanceHelper.parseWithProgress(
          jsonString,
          progress => {
            progressUpdates.push(progress);
          },
        );

        expect(result.success).toBe(true);
        expect(progressUpdates.length).toBeGreaterThan(0);
        expect(progressUpdates[progressUpdates.length - 1]).toBe(100);
      });

      it('should work without progress callback', async () => {
        const jsonString = '{"test": "data"}';
        const result =
          await JsonPerformanceHelper.parseWithProgress(jsonString);

        expect(result.success).toBe(true);
        expect(result.data).toEqual({ test: 'data' });
      });
    });
  });
});
