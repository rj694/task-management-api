import { validate, ValidationError } from 'class-validator';
import {
  IsValidProjectName,
  IsValidTaskTitle,
  IsValidUsername,
  IsStrongPassword,
  IsFutureDate,
  IsUUIDv4,
  IsSafeText,
  IsSafeSQLText,
  IsMatchingField,
  IsAfterDate,
  ShouldNotExistInBody,
} from './validation.decorator';

/**
 * Test classes for validation decorator testing
 */

class TestProjectDto {
  @IsValidProjectName()
  name!: string;
}

class TestTaskDto {
  @IsValidTaskTitle()
  title!: string;
}

class TestUserDto {
  @IsValidUsername()
  username!: string;

  @IsStrongPassword()
  password!: string;
}

class TestDateDto {
  @IsFutureDate()
  dueDate?: string;

  @IsFutureDate()
  startDate?: string;

  @IsAfterDate('startDate')
  endDate?: string;
}

class TestUUIDDto {
  @IsUUIDv4()
  id?: string;
}

class TestSafeTextDto {
  @IsSafeText()
  content!: string;

  @IsSafeSQLText()
  searchQuery!: string;
}

class TestPasswordConfirmationDto {
  password!: string;

  @IsMatchingField('password')
  confirmPassword!: string;
}

class TestAPIDesignDto {
  @ShouldNotExistInBody()
  projectId?: string;

  title!: string;
}

describe('ValidationDecorator', () => {
  describe('IsValidProjectName', () => {
    async function validateProjectName(
      name: string,
    ): Promise<ValidationError[]> {
      const dto = new TestProjectDto();
      dto.name = name;
      return validate(dto);
    }

    it('should accept valid project names', async () => {
      const validNames = [
        'My Project',
        'Project-123',
        'Project_Test',
        'Project.v1',
        'Simple',
        'A'.repeat(100), // Max length
      ];

      for (const name of validNames) {
        const errors = await validateProjectName(name);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject invalid project names', async () => {
      const invalidNames = [
        '', // Empty
        ' ', // Only whitespace
        'A'.repeat(101), // Too long
        'Project@#$%', // Invalid characters
        'Project\nNewline', // Newlines
      ];

      for (const name of invalidNames) {
        const errors = await validateProjectName(name);
        expect(errors.length).toBeGreaterThan(0);
        expect(errors[0]?.constraints).toBeDefined();
      }
    });
  });

  describe('IsValidTaskTitle', () => {
    async function validateTaskTitle(
      title: string,
    ): Promise<ValidationError[]> {
      const dto = new TestTaskDto();
      dto.title = title;
      return validate(dto);
    }

    it('should accept valid task titles', async () => {
      const validTitles = [
        'Task 1',
        'Implement feature X',
        'Fix bug #123',
        'Update documentation',
        'A'.repeat(200), // Max length
        'Task with symbols: ()[]{}', // Some symbols are okay
      ];

      for (const title of validTitles) {
        const errors = await validateTaskTitle(title);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject invalid task titles', async () => {
      const invalidTitles = [
        '', // Empty
        '   ', // Only whitespace
        'A'.repeat(201), // Too long
        '!!!', // No alphanumeric characters
        '---', // No alphanumeric characters
      ];

      for (const title of invalidTitles) {
        const errors = await validateTaskTitle(title);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsValidUsername', () => {
    async function validateUsername(
      username: string,
    ): Promise<ValidationError[]> {
      const dto = new TestUserDto();
      dto.username = username;
      dto.password = 'ValidPass123!'; // Valid password for complete object
      return validate(dto);
    }

    it('should accept valid usernames', async () => {
      const validUsernames = [
        'user123',
        'john_doe',
        'user_123',
        'test123user',
        'a'.repeat(30), // Max length
      ];

      for (const username of validUsernames) {
        const errors = await validateUsername(username);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject invalid usernames', async () => {
      const actualInvalidUsernames = [
        'ab', // Too short
        'a'.repeat(31), // Too long
        '_user', // Starts with underscore
        'user_', // Ends with underscore
        'user__test', // Consecutive underscores
        'user-test', // Invalid character (hyphen)
        'user@test', // Invalid character
      ];

      for (const username of actualInvalidUsernames) {
        const errors = await validateUsername(username);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsStrongPassword', () => {
    async function validatePassword(
      password: string,
    ): Promise<ValidationError[]> {
      const dto = new TestUserDto();
      dto.username = 'testuser';
      dto.password = password;
      return validate(dto);
    }

    it('should accept strong passwords', async () => {
      const strongPasswords = [
        'StrongPass123!',
        'MySecure@Pass1',
        'Complex$Password2024',
        'Valid&Strong9Pass',
      ];

      for (const password of strongPasswords) {
        const errors = await validatePassword(password);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject weak passwords', async () => {
      const weakPasswords = [
        'short', // Too short
        'nouppercase1!', // No uppercase
        'NOLOWERCASE1!', // No lowercase
        'NoNumbers!', // No numbers
        'NoSpecialChars1', // No special characters
        '12345678', // Sequential numbers
        'aaaaaaaa', // All same character
        'A'.repeat(129), // Too long
        'qwerty123!', // Keyboard pattern
      ];

      for (const password of weakPasswords) {
        const errors = await validatePassword(password);
        expect(errors.length).toBeGreaterThan(0);
      }
    });

    describe('special character support edge cases', () => {
      /**
       * These tests identify and fix the inconsistency between password validation
       * and what the API actually supports. The API can handle many more special
       * characters than the current validator allows.
       */

      it('should accept comprehensive special character sets', async () => {
        const validSpecialCharPasswords = [
          // Current supported characters
          'StrongPass123!', // ! supported
          'MySecure@Pass1', // @ supported
          'Complex$Password2024', // $ supported
          'Valid&Strong9Pass', // & supported

          // Additional characters that SHOULD be supported
          'TestPass123#', // # hash
          'SecurePass1%', // % percent
          'MyPassword2^', // ^ caret
          'TestPass123*', // * asterisk
          'ValidPass9?', // ? question mark

          // Extended special characters (fixing validator limitation)
          'Test()Pass1!', // () parentheses
          'Secure[]Pass2@', // [] brackets
          'Valid{}Pass3#', // {} braces
          'Strong|Pass4$', // | pipe
          'Test\\Pass5%', // \\ backslash
          'Secure:Pass6^', // : colon
          'Valid;Pass7&', // ; semicolon
          'Test"Pass8*', // " quote
          "Strong'Pass9?", // ' apostrophe
          'Valid<Pass0!', // < less than
          'Test>Pass1@', // > greater than
          'Secure,Pass2#', // , comma
          'Valid.Pass3$', // . period
          'Test/Pass4%', // / slash
        ];

        for (const password of validSpecialCharPasswords) {
          const errors = await validatePassword(password);

          // Log which passwords fail to identify validator limitations
          if (errors.length > 0) {
            console.log(`Password validation failed for: "${password}"`);
            console.log(`Error: ${errors[0]?.constraints?.isStrongPassword}`);
          }

          // These SHOULD all pass once validator is fixed
          expect(errors).toHaveLength(0);
        }
      });

      it('should support unicode and emoji characters', async () => {
        const unicodePasswords = [
          'José123!Pass', // Accented characters
          'Test测试1@', // Chinese characters
          'Secure🔒Pass1!', // Emoji
          'Valid✨Pass2@', // More emoji
          'MyПароль3#', // Cyrillic
        ];

        for (const password of unicodePasswords) {
          const errors = await validatePassword(password);
          expect(errors).toHaveLength(0);
        }
      });

      it('should handle complex real-world password patterns', async () => {
        const realWorldPasswords = [
          // Realistic complex passwords users might create
          'MyP@ssw0rd!2024',
          'SecureAccount#123',
          'Work&Home$2023',
          'Family+Friends*99',
          'Banking::Safe$$1',
          'Email_Password123!',
          'Gaming-Account456@',
          'Social<Media>789#',
          'Cloud[Storage]012$',
          'Mobile{App}345%',
        ];

        for (const password of realWorldPasswords) {
          const errors = await validatePassword(password);

          // Log failures to understand current limitations
          if (errors.length > 0) {
            console.log(`Real-world password failed: "${password}"`);
          }

          expect(errors).toHaveLength(0);
        }
      });

      it('should reject truly weak patterns while allowing diverse special characters', async () => {
        const genuinelyWeakPasswords = [
          // Patterns that actually match the current validator logic
          'Qwerty123!', // Starts with keyboard pattern (caught by validator)
          'Asdfgh1!A', // Starts with keyboard pattern (caught by validator)
          '1234567A!', // Starts with sequential numbers (caught by validator)
          'Abcdefg1!', // Starts with sequential letters (caught by validator)
          'qwerty123!', // Lower case keyboard pattern (caught by validator)
          '12345678!A', // Sequential numbers (caught by validator)

          // Note: Dictionary words like 'password123!' are actually valid
          // by current validator logic since they meet technical requirements
          // and don't match the specific weak patterns being checked.
          // This is a design decision - the validator focuses on technical
          // strength rather than semantic weakness.
        ];

        for (const password of genuinelyWeakPasswords) {
          const errors = await validatePassword(password);
          expect(errors.length).toBeGreaterThan(0);
        }
      });

      it('should handle maximum length passwords with special characters', async () => {
        // Test boundary condition: maximum length (128 chars) with special chars
        const maxLengthPassword = `A1!${'a'.repeat(125)}`; // 128 chars total
        const errors = await validatePassword(maxLengthPassword);
        expect(errors).toHaveLength(0);
      });

      it('should handle minimum length passwords with all requirements', async () => {
        // Test boundary condition: minimum length (8 chars) with all requirements
        const minLengthPassword = 'A1!abcde'; // 8 chars: A(upper) 1(digit) !(special) abcde(lower)
        const errors = await validatePassword(minLengthPassword);
        expect(errors).toHaveLength(0);
      });
    });
  });

  describe('IsFutureDate', () => {
    async function validateDate(date?: string): Promise<ValidationError[]> {
      const dto = new TestDateDto();
      dto.dueDate = date;
      return validate(dto);
    }

    it('should accept future dates', async () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);

      const validDates = [
        tomorrow.toISOString(),
        nextWeek.toISOString(),
        '2025-12-31T23:59:59.000Z',
      ];

      for (const date of validDates) {
        const errors = await validateDate(date);
        expect(errors).toHaveLength(0);
      }
    });

    it('should accept undefined date (optional)', async () => {
      const errors = await validateDate(undefined);
      expect(errors).toHaveLength(0);
    });

    it('should reject past dates', async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      const invalidDates = [
        yesterday.toISOString(),
        '2020-01-01T00:00:00.000Z',
        'invalid-date',
        new Date().toISOString(), // Current time might be too close
      ];

      for (const date of invalidDates) {
        const errors = await validateDate(date);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsUUIDv4', () => {
    async function validateUUID(id?: string): Promise<ValidationError[]> {
      const dto = new TestUUIDDto();
      dto.id = id;
      return validate(dto);
    }

    it('should accept valid UUIDs', async () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440000',
        '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      ];

      for (const uuid of validUUIDs) {
        const errors = await validateUUID(uuid);
        expect(errors).toHaveLength(0);
      }
    });

    it('should accept undefined UUID (optional)', async () => {
      const errors = await validateUUID(undefined);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid UUIDs', async () => {
      const invalidUUIDs = [
        'not-a-uuid',
        '123',
        '550e8400-e29b-41d4-a716', // Too short
        'invalid-uuid-format-here',
      ];

      for (const uuid of invalidUUIDs) {
        const errors = await validateUUID(uuid);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsSafeText', () => {
    async function validateSafeText(
      content: string,
    ): Promise<ValidationError[]> {
      const dto = new TestSafeTextDto();
      dto.content = content;
      dto.searchQuery = 'safe query'; // Valid search query
      return validate(dto);
    }

    it('should accept safe text content', async () => {
      const safeContent = [
        'This is safe text',
        'Text with numbers 123',
        'Text with symbols: !@#$%',
        'Multi-line\ntext content',
      ];

      for (const content of safeContent) {
        const errors = await validateSafeText(content);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject potentially unsafe text', async () => {
      const unsafeContent = [
        '<script>alert("xss")</script>',
        'javascript:alert("xss")',
        '<img onerror="alert(1)" src="x">',
        'data:text/html,<script>alert(1)</script>',
        'onclick="alert(1)"',
      ];

      for (const content of unsafeContent) {
        const errors = await validateSafeText(content);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsSafeSQLText', () => {
    async function validateSQLText(
      searchQuery: string,
    ): Promise<ValidationError[]> {
      const dto = new TestSafeTextDto();
      dto.content = 'safe content';
      dto.searchQuery = searchQuery;
      return validate(dto);
    }

    it('should accept safe SQL text', async () => {
      const safeQueries = [
        'normal search term',
        'project name',
        'user@email.com',
        'text with dashes and underscores',
        'number 123 text',
      ];

      for (const query of safeQueries) {
        const errors = await validateSQLText(query);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject potentially unsafe SQL text', async () => {
      const unsafeQueries = [
        "'; DROP TABLE users; --",
        'SELECT * FROM users',
        "1' OR 1=1 --",
        '/* malicious comment */',
        'UNION SELECT password FROM users',
        'xp_cmdshell test',
        'sp_executesql',
        'text or 1=1',
      ];

      for (const query of unsafeQueries) {
        const errors = await validateSQLText(query);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsMatchingField', () => {
    async function validatePasswordConfirmation(
      password: string,
      confirmPassword: string,
    ): Promise<ValidationError[]> {
      const dto = new TestPasswordConfirmationDto();
      dto.password = password;
      dto.confirmPassword = confirmPassword;
      return validate(dto);
    }

    it('should accept matching passwords', async () => {
      const matchingPairs = [
        ['password123', 'password123'],
        ['', ''], // Both empty
        ['ComplexPass!', 'ComplexPass!'],
      ];

      for (const [password, confirm] of matchingPairs) {
        const errors = await validatePasswordConfirmation(
          password ?? '',
          confirm ?? '',
        );
        const confirmErrors = errors.filter(
          e =>
            e.property === 'confirmPassword' && e.constraints?.isMatchingField,
        );
        expect(confirmErrors).toHaveLength(0);
      }
    });

    it('should reject non-matching passwords', async () => {
      const nonMatchingPairs = [
        ['password123', 'different'],
        ['test', ''],
        ['', 'test'],
      ];

      for (const [password, confirm] of nonMatchingPairs) {
        const errors = await validatePasswordConfirmation(
          password ?? '',
          confirm ?? '',
        );
        const confirmErrors = errors.filter(
          e =>
            e.property === 'confirmPassword' &&
            (e.constraints?.isMatchingField || e.constraints?.customValidation),
        );
        expect(confirmErrors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('IsAfterDate', () => {
    async function validateDateRange(
      startDate?: string,
      endDate?: string,
    ): Promise<ValidationError[]> {
      const dto = new TestDateDto();
      dto.startDate = startDate;
      dto.endDate = endDate;
      return validate(dto);
    }

    it('should accept valid date ranges', async () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      const dayAfterTomorrow = new Date();
      dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 2);

      const validRanges = [
        [tomorrow.toISOString(), dayAfterTomorrow.toISOString()],
        ['2025-01-01T00:00:00.000Z', '2025-12-31T23:59:59.000Z'],
      ];

      for (const [start, end] of validRanges) {
        const errors = await validateDateRange(start, end);
        const dateErrors = errors.filter(
          e => e.property === 'endDate' && e.constraints?.isAfterDate,
        );
        expect(dateErrors).toHaveLength(0);
      }
    });

    it('should handle missing dates gracefully', async () => {
      const errors = await validateDateRange(undefined, undefined);
      const dateErrors = errors.filter(
        e => e.property === 'endDate' && e.constraints?.isAfterDate,
      );
      expect(dateErrors).toHaveLength(0);
    });

    it('should reject invalid date ranges', async () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      const invalidRanges = [
        [tomorrow.toISOString(), yesterday.toISOString()], // End before start
        ['2025-12-31T23:59:59.000Z', '2025-01-01T00:00:00.000Z'], // End before start
        ['invalid-date', tomorrow.toISOString()], // Invalid start date
        [tomorrow.toISOString(), 'invalid-date'], // Invalid end date
      ];

      for (const [start, end] of invalidRanges) {
        const errors = await validateDateRange(start, end);
        const dateErrors = errors.filter(
          e =>
            e.property === 'endDate' &&
            (e.constraints?.isAfterDate || e.constraints?.customValidation),
        );
        expect(dateErrors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('ShouldNotExistInBody', () => {
    async function validateAPIDesign(
      projectId?: string,
    ): Promise<ValidationError[]> {
      const dto = new TestAPIDesignDto();
      dto.projectId = projectId;
      dto.title = 'Test Title';
      return validate(dto);
    }

    it('should pass validation when field is undefined', async () => {
      const errors = await validateAPIDesign(undefined);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(0);
    });

    it('should pass validation when field is not provided', async () => {
      const dto = new TestAPIDesignDto();
      dto.title = 'Test Title';
      // Don't set projectId at all
      const errors = await validate(dto);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(0);
    });

    it('should fail validation when projectId is provided', async () => {
      const errors = await validateAPIDesign(
        '550e8400-e29b-41d4-a716-446655440000',
      );
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(1);
      expect(
        projectIdErrors[0]?.constraints?.shouldNotExistInBody,
      ).toBeDefined();
    });

    it('should fail validation with correct error message for projectId', async () => {
      const errors = await validateAPIDesign(
        '550e8400-e29b-41d4-a716-446655440000',
      );
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(1);
      expect(projectIdErrors[0]?.constraints?.shouldNotExistInBody).toContain(
        'projectId should not be included in the request body for project-scoped task creation',
      );
    });

    it('should fail validation even with empty string', async () => {
      const errors = await validateAPIDesign('');
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(1);
      expect(
        projectIdErrors[0]?.constraints?.shouldNotExistInBody,
      ).toBeDefined();
    });

    it('should fail validation with null value', async () => {
      const errors = await validateAPIDesign(null as any);
      const projectIdErrors = errors.filter(e => e.property === 'projectId');
      expect(projectIdErrors).toHaveLength(1);
      expect(
        projectIdErrors[0]?.constraints?.shouldNotExistInBody,
      ).toBeDefined();
    });
  });
});
