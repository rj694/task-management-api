import { plainToClass } from 'class-transformer';
import {
  Trim,
  ToLowerCase,
  ToUpperCase,
  StripHtml,
  EscapeHtml,
  StripScripts,
  NormaliseEmail,
  NormaliseWhitespace,
  SanitiseFilename,
  ParseNumbers,
  ParseBoolean,
  ParseArray,
  NormalisePath,
  SanitiseSearchQuery,
} from './sanitisation.decorator';

/**
 * Test DTOs for sanitisation decorator testing
 */

class TestTrimDto {
  @Trim()
  name!: string;
}

class TestCaseTransformDto {
  @ToLowerCase()
  lowercase!: string;

  @ToUpperCase()
  uppercase!: string;
}

class TestHtmlSanitisationDto {
  @StripHtml()
  content!: string;

  @EscapeHtml()
  display!: string;

  @StripScripts()
  richContent!: string;
}

class TestDataNormalisationDto {
  @NormaliseEmail()
  email!: string;

  @NormaliseWhitespace()
  description!: string;

  @SanitiseFilename()
  filename!: string;
}

class TestDataTypeTransformDto {
  @ParseNumbers()
  score!: string | number;

  @ParseBoolean()
  active!: string | boolean;

  @ParseArray()
  tags!: string | string[];

  @ParseArray({ separator: ';', trimElements: false })
  categories!: string | string[];
}

class TestSecurityTransformDto {
  @NormalisePath()
  filePath!: string;

  @SanitiseSearchQuery()
  searchQuery!: string;
}

describe('SanitisationDecorator', () => {
  describe('Core String Sanitisation', () => {
    describe('Trim', () => {
      it('should trim leading and trailing whitespace', () => {
        const input = { name: '  John Doe  ' };
        const result = plainToClass(TestTrimDto, input);
        expect(result.name).toBe('John Doe');
      });

      it('should handle various whitespace types', () => {
        const inputs = [
          { input: '\t\n  John  \r\n\t', expected: 'John' },
          { input: '   ', expected: '' },
          { input: 'NoSpaces', expected: 'NoSpaces' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestTrimDto, { name: input });
          expect(result.name).toBe(expected);
        });
      });

      it('should handle non-string values gracefully', () => {
        const inputs = [
          { name: null },
          { name: undefined },
          { name: 123 },
          { name: true },
          { name: {} },
        ];

        inputs.forEach(input => {
          const result = plainToClass(TestTrimDto, input);
          expect(result.name).toEqual(input.name);
        });
      });
    });

    describe('ToLowerCase', () => {
      it('should convert strings to lowercase', () => {
        const input = { lowercase: 'HELLO WORLD' };
        const result = plainToClass(TestCaseTransformDto, input);
        expect(result.lowercase).toBe('hello world');
      });

      it('should handle mixed case and special characters', () => {
        const inputs = [
          { input: 'MiXeD cAsE', expected: 'mixed case' },
          { input: 'EMAIL@DOMAIN.COM', expected: 'email@domain.com' },
          { input: 'Numbers123!@#', expected: 'numbers123!@#' },
          { input: '', expected: '' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestCaseTransformDto, {
            lowercase: input,
          });
          expect(result.lowercase).toBe(expected);
        });
      });

      it('should handle non-string values gracefully', () => {
        const result = plainToClass(TestCaseTransformDto, { lowercase: 123 });
        expect(result.lowercase).toBe(123);
      });
    });

    describe('ToUpperCase', () => {
      it('should convert strings to uppercase', () => {
        const input = { uppercase: 'hello world' };
        const result = plainToClass(TestCaseTransformDto, input);
        expect(result.uppercase).toBe('HELLO WORLD');
      });

      it('should handle mixed case and special characters', () => {
        const inputs = [
          { input: 'MiXeD cAsE', expected: 'MIXED CASE' },
          { input: 'email@domain.com', expected: 'EMAIL@DOMAIN.COM' },
          { input: 'numbers123!@#', expected: 'NUMBERS123!@#' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestCaseTransformDto, {
            uppercase: input,
          });
          expect(result.uppercase).toBe(expected);
        });
      });
    });
  });

  describe('HTML and Security Sanitisation', () => {
    describe('StripHtml', () => {
      it('should remove all HTML tags', () => {
        const input = { content: '<p>Hello <strong>World</strong></p>' };
        const result = plainToClass(TestHtmlSanitisationDto, input);
        expect(result.content).toBe('Hello World');
      });

      it('should remove dangerous HTML content', () => {
        const dangerousInputs = [
          {
            input: '<script>alert("xss")</script>Normal text',
            expected: 'Normal text',
          },
          {
            input: '<img src="x" onerror="alert(1)">',
            expected: '',
          },
          {
            input: '<div onclick="malicious()">Content</div>',
            expected: 'Content',
          },
        ];

        dangerousInputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestHtmlSanitisationDto, {
            content: input,
          });
          expect(result.content).toBe(expected);
        });
      });

      it('should handle malformed HTML', () => {
        const inputs = [
          { input: '<p>Unclosed tag', expected: 'Unclosed tag' },
          { input: '<>Empty tags</>', expected: '&lt;&gt;Empty tags' }, // DOMPurify escapes empty tags
          {
            input: '<<>>Broken syntax',
            expected: '&lt;&lt;&gt;&gt;Broken syntax',
          }, // DOMPurify escapes broken syntax
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestHtmlSanitisationDto, {
            content: input,
          });
          expect(result.content).toBe(expected);
        });
      });
    });

    describe('EscapeHtml', () => {
      it('should escape HTML entities', () => {
        const input = { display: '<script>alert("xss")</script>' };
        const result = plainToClass(TestHtmlSanitisationDto, input);
        expect(result.display).toBe(
          '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
        );
      });

      it('should escape all dangerous HTML characters', () => {
        const inputs = [
          { input: '&', expected: '&amp;' },
          { input: '<', expected: '&lt;' },
          { input: '>', expected: '&gt;' },
          { input: '"', expected: '&quot;' },
          { input: "'", expected: '&#x27;' },
          {
            input: 'A & B < C > "D" \'E\'',
            expected: 'A &amp; B &lt; C &gt; &quot;D&quot; &#x27;E&#x27;',
          },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestHtmlSanitisationDto, {
            display: input,
          });
          expect(result.display).toBe(expected);
        });
      });
    });

    describe('StripScripts', () => {
      it('should remove script tags but preserve safe HTML', () => {
        const input = {
          richContent: '<p>Safe content</p><script>alert("xss")</script>',
        };
        const result = plainToClass(TestHtmlSanitisationDto, input);
        expect(result.richContent).toBe('<p>Safe content</p>');
      });

      it('should remove event handlers but preserve content', () => {
        const inputs = [
          {
            input: '<div onclick="alert(1)">Content</div>',
            expected: '<div>Content</div>',
          },
          {
            input: '<span onmouseover="hack()">Text</span>',
            expected: '<span>Text</span>',
          },
          {
            input: '<p class="safe">Good content</p>',
            expected: '<p class="safe">Good content</p>',
          },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestHtmlSanitisationDto, {
            richContent: input,
          });
          expect(result.richContent).toBe(expected);
        });
      });

      it('should remove dangerous tags completely', () => {
        const dangerousTags = [
          '<iframe src="malicious.com">',
          '<object data="evil.swf">',
          '<embed src="virus.exe">',
          '<style>body{display:none}</style>',
        ];

        dangerousTags.forEach(tag => {
          const result = plainToClass(TestHtmlSanitisationDto, {
            richContent: tag,
          });
          expect(result.richContent).toBe('');
        });
      });
    });
  });

  describe('Data Normalisation', () => {
    describe('NormaliseEmail', () => {
      it('should normalise email addresses', () => {
        const inputs = [
          { input: '  USER@DOMAIN.COM  ', expected: 'user@domain.com' },
          { input: 'Test@Example.Org', expected: 'test@example.org' },
          { input: 'user+tag@domain.co.uk', expected: 'user+tag@domain.co.uk' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            email: input,
          });
          expect(result.email).toBe(expected);
        });
      });

      it('should handle invalid email formats gracefully', () => {
        const invalidEmails = ['not-an-email', '@domain.com', 'user@', ''];

        invalidEmails.forEach(email => {
          const result = plainToClass(TestDataNormalisationDto, { email });
          expect(typeof result.email).toBe('string');
          expect(result.email.trim().toLowerCase()).toBe(result.email);
        });
      });
    });

    describe('NormaliseWhitespace', () => {
      it('should collapse multiple spaces to single space', () => {
        const inputs = [
          { input: 'Hello    world', expected: 'Hello world' },
          {
            input: '  Multiple   spaces   everywhere  ',
            expected: 'Multiple spaces everywhere',
          },
          { input: 'Single space', expected: 'Single space' },
          { input: '\t\nMixed\r\nwhitespace\t', expected: 'Mixed whitespace' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            description: input,
          });
          expect(result.description).toBe(expected);
        });
      });

      it('should handle edge cases', () => {
        const inputs = [
          { input: '', expected: '' },
          { input: '   ', expected: '' },
          { input: 'NoSpaces', expected: 'NoSpaces' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            description: input,
          });
          expect(result.description).toBe(expected);
        });
      });
    });

    describe('SanitiseFilename', () => {
      it('should remove dangerous filename characters', () => {
        const inputs = [
          { input: 'file<name>.txt', expected: 'filename.txt' },
          { input: 'path/to/file.doc', expected: 'pathtofile.doc' },
          {
            input: 'file|with*forbidden?chars',
            expected: 'filewithforbiddenchars',
          },
          { input: 'normal_file-name.pdf', expected: 'normal_file-name.pdf' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            filename: input,
          });
          expect(result.filename).toBe(expected);
        });
      });

      it('should handle edge cases and provide fallbacks', () => {
        const inputs = [
          { input: '...', expected: 'unnamed' }, // Only dots
          { input: '', expected: 'unnamed' }, // Empty
          { input: '   ', expected: 'unnamed' }, // Only spaces
          { input: '<>:"/\\|?*', expected: 'unnamed' }, // Only forbidden chars
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            filename: input,
          });
          expect(result.filename).toBe(expected);
        });
      });

      it('should limit filename length', () => {
        const longName = 'a'.repeat(300);
        const result = plainToClass(TestDataNormalisationDto, {
          filename: longName,
        });
        expect(result.filename).toHaveLength(255);
      });

      it('should remove leading dots', () => {
        const inputs = [
          { input: '.hidden', expected: 'hidden' },
          { input: '..parent', expected: 'parent' },
          { input: '...multiple', expected: 'multiple' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataNormalisationDto, {
            filename: input,
          });
          expect(result.filename).toBe(expected);
        });
      });
    });
  });

  describe('Data Type Transforms', () => {
    describe('ParseNumbers', () => {
      it('should convert numeric strings to numbers', () => {
        const inputs = [
          { input: '123', expected: 123 },
          { input: '45.67', expected: 45.67 },
          { input: '-89', expected: -89 },
          { input: '0', expected: 0 },
          { input: '0.001', expected: 0.001 },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataTypeTransformDto, {
            score: input,
          });
          expect(result.score).toBe(expected);
          expect(typeof result.score).toBe('number');
        });
      });

      it('should leave non-numeric strings unchanged', () => {
        const inputs = ['not-a-number', 'abc123', '123abc', '', '  '];

        inputs.forEach(input => {
          const result = plainToClass(TestDataTypeTransformDto, {
            score: input,
          });
          expect(result.score).toBe(input);
          expect(typeof result.score).toBe('string');
        });
      });

      it('should handle edge cases', () => {
        const inputs = [
          { input: 'Infinity', expected: Infinity },
          { input: '-Infinity', expected: -Infinity },
          { input: 'NaN', expected: 'NaN' }, // NaN string stays as string
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataTypeTransformDto, {
            score: input,
          });
          if (expected === 'NaN') {
            expect(result.score).toBe(input);
          } else {
            expect(result.score).toBe(expected);
          }
        });
      });
    });

    describe('ParseBoolean', () => {
      it('should convert string booleans to boolean values', () => {
        const trueInputs = ['true', 'TRUE', '1', 'yes', 'YES', 'True', 'Yes'];
        const falseInputs = ['false', 'FALSE', '0', 'no', 'NO', 'False', 'No'];

        trueInputs.forEach(input => {
          const result = plainToClass(TestDataTypeTransformDto, {
            active: input,
          });
          expect(result.active).toBe(true);
        });

        falseInputs.forEach(input => {
          const result = plainToClass(TestDataTypeTransformDto, {
            active: input,
          });
          expect(result.active).toBe(false);
        });
      });

      it('should handle whitespace in boolean strings', () => {
        const inputs = [
          { input: '  true  ', expected: true },
          { input: '\tfalse\n', expected: false },
          { input: ' 1 ', expected: true },
          { input: ' 0 ', expected: false },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataTypeTransformDto, {
            active: input,
          });
          expect(result.active).toBe(expected);
        });
      });

      it('should leave unrecognised values unchanged', () => {
        const inputs = ['maybe', '2', 'invalid', '', 'null'];

        inputs.forEach(input => {
          const result = plainToClass(TestDataTypeTransformDto, {
            active: input,
          });
          expect(result.active).toBe(input);
        });
      });
    });

    describe('ParseArray', () => {
      it('should convert comma-separated strings to arrays', () => {
        const inputs = [
          { input: 'tag1,tag2,tag3', expected: ['tag1', 'tag2', 'tag3'] },
          { input: 'single', expected: ['single'] },
          { input: '', expected: [] },
          { input: 'a,b,c,d', expected: ['a', 'b', 'c', 'd'] },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataTypeTransformDto, {
            tags: input,
          });
          expect(result.tags).toEqual(expected);
        });
      });

      it('should trim elements by default', () => {
        const input = { tags: ' tag1 , tag2  ,  tag3 ' };
        const result = plainToClass(TestDataTypeTransformDto, input);
        expect(result.tags).toEqual(['tag1', 'tag2', 'tag3']);
      });

      it('should filter out empty elements', () => {
        const inputs = [
          { input: 'a,,b,', expected: ['a', 'b'] },
          { input: ',,,', expected: [] },
          { input: 'start,,middle,,end', expected: ['start', 'middle', 'end'] },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestDataTypeTransformDto, {
            tags: input,
          });
          expect(result.tags).toEqual(expected);
        });
      });

      it('should support custom separators and options', () => {
        const input = { categories: 'cat1; cat2 ; cat3;' };
        const result = plainToClass(TestDataTypeTransformDto, input);
        expect(result.categories).toEqual(['cat1', ' cat2 ', ' cat3']);
      });
    });
  });

  describe('Security-Focused Transforms', () => {
    describe('NormalisePath', () => {
      it('should prevent directory traversal attacks', () => {
        const maliciousPaths = [
          '../../etc/passwd',
          '../../../windows/system32',
          'folder/../../secret.txt',
          '..\\..\\windows\\system32',
        ];

        maliciousPaths.forEach(path => {
          const result = plainToClass(TestSecurityTransformDto, {
            filePath: path,
          });
          expect(result.filePath).not.toContain('..');
          expect(result.filePath).not.toMatch(/^\.\.[\\/]/);
        });
      });

      it('should normalise legitimate paths', () => {
        const inputs = [
          {
            input: 'folder/subfolder/file.txt',
            expected: 'folder/subfolder/file.txt',
          },
          {
            input: 'folder//double//slash.txt',
            expected: 'folder/double/slash.txt',
          },
          { input: '/absolute/path.txt', expected: 'absolute/path.txt' },
          { input: 'simple.txt', expected: 'simple.txt' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestSecurityTransformDto, {
            filePath: input,
          });
          expect(result.filePath).toBe(expected);
        });
      });

      it('should handle edge cases safely', () => {
        const edgeCases = ['', '   ', '...', '../', '..\\', '/'];

        edgeCases.forEach(input => {
          const result = plainToClass(TestSecurityTransformDto, {
            filePath: input,
          });
          expect(typeof result.filePath).toBe('string');
          expect(result.filePath).not.toMatch(/^\.\.[\\/]/);
        });
      });
    });

    describe('SanitiseSearchQuery', () => {
      it('should remove SQL injection patterns', () => {
        const sqlInjectionAttempts = [
          "'; DROP TABLE users; --",
          "1' OR 1=1 --",
          "admin' --",
          "' UNION SELECT password FROM users --",
          "1'; DELETE FROM products; --",
        ];

        sqlInjectionAttempts.forEach(query => {
          const result = plainToClass(TestSecurityTransformDto, {
            searchQuery: query,
          });
          expect(result.searchQuery).not.toMatch(/['"`;]/);
          expect(result.searchQuery).not.toMatch(/-{2}/);
          expect(result.searchQuery).not.toMatch(/\/\*/);
        });
      });

      it('should remove XSS patterns', () => {
        const xssAttempts = [
          '<script>alert("xss")</script>',
          'javascript:alert(1)',
          'onclick="alert(1)"',
          'onload="hack()"',
          'vbscript:malicious()',
        ];

        xssAttempts.forEach(query => {
          const result = plainToClass(TestSecurityTransformDto, {
            searchQuery: query,
          });
          expect(result.searchQuery).not.toMatch(/<script/i);
          expect(result.searchQuery).not.toMatch(/javascript:/i);
          expect(result.searchQuery).not.toMatch(/on\w+=/i);
          expect(result.searchQuery).not.toMatch(/vbscript:/i);
        });
      });

      it('should preserve legitimate search terms', () => {
        const legitimateQueries = [
          'search term',
          'product name with spaces',
          'user@domain.com',
          'phone: 123-456-7890',
          'price $100-$200',
        ];

        legitimateQueries.forEach(query => {
          const result = plainToClass(TestSecurityTransformDto, {
            searchQuery: query,
          });
          expect(result.searchQuery).toBeTruthy();
          expect(typeof result.searchQuery).toBe('string');
        });
      });

      it('should normalise whitespace in search queries', () => {
        const inputs = [
          { input: '  search   term  ', expected: 'search term' },
          { input: 'multiple    spaces', expected: 'multiple spaces' },
          { input: '\t\nquery\r\n', expected: 'query' },
        ];

        inputs.forEach(({ input, expected }) => {
          const result = plainToClass(TestSecurityTransformDto, {
            searchQuery: input,
          });
          expect(result.searchQuery).toBe(expected);
        });
      });
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle null and undefined values gracefully', () => {
      const testCases = [
        { class: TestTrimDto, prop: 'name' },
        { class: TestCaseTransformDto, prop: 'lowercase' },
        { class: TestHtmlSanitisationDto, prop: 'content' },
        { class: TestDataNormalisationDto, prop: 'email' },
        { class: TestDataTypeTransformDto, prop: 'score' },
        { class: TestSecurityTransformDto, prop: 'filePath' },
      ];

      testCases.forEach(({ class: TestClass, prop }) => {
        const nullInput = { [prop]: null };
        const undefinedInput = { [prop]: undefined };

        const nullResult = plainToClass(TestClass as any, nullInput);
        const undefinedResult = plainToClass(TestClass as any, undefinedInput);

        expect((nullResult as any)[prop]).toBe(null);
        expect((undefinedResult as any)[prop]).toBe(undefined);
      });
    });

    it('should handle non-string values for string transforms', () => {
      const nonStringValues = [123, true, {}, [], new Date()];

      nonStringValues.forEach(value => {
        const trimResult = plainToClass(TestTrimDto, { name: value });
        const caseResult = plainToClass(TestCaseTransformDto, {
          lowercase: value,
        });

        expect(trimResult.name).toEqual(value);
        expect(caseResult.lowercase).toEqual(value);
      });
    });

    it('should not throw errors on malformed input', () => {
      const malformedInputs = [
        { filename: Symbol('test') },
        { filePath: new Error('test') },
        { searchQuery: () => 'test' },
      ];

      malformedInputs.forEach(input => {
        expect(() => {
          const result1 = plainToClass(TestDataNormalisationDto, input);
          const result2 = plainToClass(TestSecurityTransformDto, input);
          // Should not throw, just return the original value
          expect(result1).toBeDefined();
          expect(result2).toBeDefined();
        }).not.toThrow();
      });
    });
  });
});
