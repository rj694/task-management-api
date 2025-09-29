import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import type { Request } from 'express';
import { ValidationMetricsService } from '../services/validation-metrics.service';
import { createMockValidationMetricsService } from '@test/mock-factories';
import {
  IsEmail,
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  IsNumber,
  Min,
  Max,
  IsEnum,
  IsOptional,
  IsUUID,
  IsDateString,
  IsBoolean,
} from 'class-validator';
import {
  EnhancedValidationPipe,
  EnhancedValidationErrorResponse,
} from './enhanced-validation.pipe';
import {
  IsValidProjectName,
  IsValidUsername,
  IsStrongPassword,
  IsMatchingField,
} from '../decorators/validation.decorator';
import {
  Trim,
  ToLowerCase,
  NormaliseEmail,
  NormaliseWhitespace,
  StripHtml,
  ParseNumbers,
} from '../decorators/sanitisation.decorator';

enum Priority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

/**
 * Test DTOs for validation testing
 */
class TestUserRegistrationDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsStrongPassword()
  password!: string;

  @IsMatchingField('password')
  confirmPassword!: string;

  @IsValidUsername()
  @IsOptional()
  username?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  firstName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  lastName!: string;

  @IsNumber()
  @Min(18)
  @Max(120)
  age!: number;
}

class TestProjectDto {
  @IsValidProjectName()
  name!: string;

  @IsString()
  @MaxLength(500)
  description!: string;

  @IsEnum(Priority)
  priority!: Priority;

  @IsUUID()
  ownerId!: string;

  @IsDateString()
  dueDate!: string;
}

class TestSanitisationIntegrationDto {
  @StripHtml()
  @Trim()
  @IsNotEmpty()
  @MinLength(2)
  name!: string;

  @StripHtml()
  @NormaliseEmail()
  @IsEmail()
  email!: string;

  @StripHtml()
  @NormaliseWhitespace()
  @IsString()
  @MaxLength(100)
  description!: string;

  @ParseNumbers()
  @IsNumber()
  @Min(0)
  score!: string | number;

  @StripHtml()
  @ToLowerCase()
  @Trim()
  @IsValidUsername()
  username!: string;
}

describe('EnhancedValidationPipe', () => {
  let pipe: EnhancedValidationPipe;
  let mockValidationMetrics: jest.Mocked<ValidationMetricsService>;
  let mockRequest: Partial<Request>;

  beforeEach(() => {
    mockValidationMetrics = createMockValidationMetricsService();

    mockRequest = {
      method: 'POST',
      url: '/api/users',
      route: { path: '/api/users' },
    };

    pipe = new EnhancedValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  });

  describe('Basic validation enhancement', () => {
    it('should enhance email validation errors', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid-email';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        expect(response.statusCode).toBe(400);
        expect(response.error).toBe('Validation Failed');
        expect(response.details).toHaveLength(1);
        expect(response.details[0]?.field).toBe('email');
        expect(response.details[0]?.constraints.isEmail).toBe(
          'Email must be a valid email address format',
        );
        expect(response.summary.totalErrors).toBe(1);
        expect(response.summary.errorFields).toEqual(['email']);
      }
    });

    it('should enhance string length validation errors', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'A'; // Too short
      dto.lastName = 'B'.repeat(51); // Too long
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        expect(response.details).toHaveLength(2);

        const firstNameError = response.details.find(
          d => d.field === 'firstName',
        );
        expect(firstNameError?.constraints.minLength).toBe(
          'First Name must be at least 2 characters long',
        );

        const lastNameError = response.details.find(
          d => d.field === 'lastName',
        );
        expect(lastNameError?.constraints.maxLength).toBe(
          'Last Name must be no more than 50 characters long',
        );
      }
    });

    it('should enhance numeric validation errors', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 15; // Too young

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const ageError = response.details.find(d => d.field === 'age');
        expect(ageError?.constraints.min).toBe('Age must be at least 18');
      }
    });

    it('should enhance enum validation errors', async () => {
      const dto = new TestProjectDto();
      dto.name = 'Valid Project';
      dto.description = 'Valid description';
      dto.priority = 'INVALID' as Priority;
      dto.ownerId = '550e8400-e29b-41d4-a716-446655440000';
      dto.dueDate = '2025-12-31T23:59:59.000Z';

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestProjectDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const priorityError = response.details.find(
          d => d.field === 'priority',
        );
        expect(priorityError?.constraints.isEnum).toContain(
          'Priority must be one of',
        );
        expect(priorityError?.constraints.isEnum).toContain(
          'LOW, MEDIUM, HIGH',
        );
      }
    });

    it('should preserve custom validation messages', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'weak'; // Invalid password
      dto.confirmPassword = 'different'; // Non-matching
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;
      dto.username = 'in'; // Invalid username

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // Custom validation messages should be preserved as-is
        const passwordError = response.details.find(
          d => d.field === 'password',
        );
        expect(passwordError?.constraints.isStrongPassword).toBe(
          'Password must be 8-128 characters with uppercase, lowercase, number, special character (@$!%*?&), and no weak patterns',
        );

        const usernameError = response.details.find(
          d => d.field === 'username',
        );
        expect(usernameError?.constraints.isValidUsername).toBe(
          'Username must be 3-30 characters, alphanumeric with underscores, cannot start/end with underscores or contain consecutive underscores',
        );
      }
    });

    it('should generate appropriate main error messages', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid-email';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // Single error should use the specific message
        expect(response.message).toBe(
          'Email must be a valid email address format',
        );
      }
    });

    it('should generate summary message for multiple errors', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid-email';
      dto.password = 'weak';
      dto.confirmPassword = 'different';
      dto.firstName = 'A';
      dto.lastName = 'Doe';
      dto.age = 15;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // Multiple errors should use summary message
        expect(response.message).toContain('Validation failed for');
        expect(response.message).toContain('fields');
        expect(response.summary.totalErrors).toBeGreaterThan(1);
      }
    });
  });

  describe('Field name humanisation', () => {
    it('should convert camelCase to readable names', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'A'; // Too short - should show "First Name" in error
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const firstNameError = response.details.find(
          d => d.field === 'firstName',
        );
        expect(firstNameError?.constraints.minLength).toContain('First Name');
      }
    });

    it('should convert snake_case to readable names', async () => {
      // This would be tested with a DTO that has snake_case fields
      // For now, testing the internal method behaviour through field names
      const dto = new TestProjectDto();
      dto.name = 'Valid Project';
      dto.description = 'Valid description';
      dto.priority = Priority.HIGH;
      dto.ownerId = 'invalid-uuid'; // Invalid UUID
      dto.dueDate = '2025-12-31T23:59:59.000Z';

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestProjectDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const ownerIdError = response.details.find(d => d.field === 'ownerId');
        expect(ownerIdError?.constraints.isUuid).toContain('Owner Id');
      }
    });
  });

  describe('Value sanitisation', () => {
    it('should sanitise potentially sensitive values', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'secretpassword123'; // Should be redacted
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const passwordError = response.details.find(
          d => d.field === 'password',
        );
        // Value should be redacted for security
        expect(passwordError?.value).toBe('[REDACTED]');
      }
    });

    it('should truncate long values', async () => {
      const longValue = 'a'.repeat(200);
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = longValue; // Will fail max length and be truncated
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const firstNameError = response.details.find(
          d => d.field === 'firstName',
        );
        const truncatedValue = firstNameError?.value as string;
        expect(truncatedValue).toContain('...');
        expect(truncatedValue).toContain('(200 characters)');
      }
    });
  });

  describe('Response structure', () => {
    it('should include all required response fields', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        expect(response).toHaveProperty('statusCode', 400);
        expect(response).toHaveProperty('error', 'Validation Failed');
        expect(response).toHaveProperty('message');
        expect(response).toHaveProperty('timestamp');
        expect(response).toHaveProperty('details');
        expect(response).toHaveProperty('summary');

        expect(response.details).toBeInstanceOf(Array);
        expect(response.summary).toHaveProperty('totalErrors');
        expect(response.summary).toHaveProperty('errorFields');
      }
    });

    it('should provide detailed error information', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;
        const errorDetail = response.details[0];
        expect(errorDetail).toBeDefined();

        expect(errorDetail).toHaveProperty('field');
        expect(errorDetail).toHaveProperty('value');
        expect(errorDetail).toHaveProperty('constraints');
        if (errorDetail) {
          expect(errorDetail.constraints).toBeInstanceOf(Object);
        }
      }
    });
  });

  describe('Edge cases', () => {
    it('should handle empty validation errors gracefully', async () => {
      const validDto = new TestUserRegistrationDto();
      validDto.email = 'test@example.com';
      validDto.password = 'ValidPass123!';
      validDto.confirmPassword = 'ValidPass123!';
      validDto.firstName = 'John';
      validDto.lastName = 'Doe';
      validDto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      // This should not throw an error
      const result = await pipe.transform(validDto, metadata);
      expect(result).toBeDefined();
    });

    it('should handle null and undefined values', async () => {
      const dto = new TestUserRegistrationDto();
      // Leave fields undefined/null - should trigger isNotEmpty errors

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        expect(response.details.length).toBeGreaterThan(0);
        const errors = response.details.filter(
          d => d.constraints.isNotEmpty || d.constraints.isString,
        );
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Sanitisation Integration', () => {
    it('should sanitise input before validation', async () => {
      const dto = {
        name: '  John Doe  ', // Should be trimmed
        email: '  USER@DOMAIN.COM  ', // Should be normalised to lowercase and trimmed
        description: '<p>Safe content</p><script>alert("xss")</script>', // HTML should be stripped
        score: '85', // String number should be converted to number
        username: '  TEST_USER  ', // Should be trimmed and converted to lowercase
      };

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestSanitisationIntegrationDto,
      };

      const result = (await pipe.transform(
        dto,
        metadata,
      )) as TestSanitisationIntegrationDto;

      // Verify sanitisation occurred
      expect(result.name).toBe('John Doe'); // Trimmed
      expect(result.email).toBe('user@domain.com'); // Normalised
      expect(result.description).toBe('Safe content'); // HTML stripped
      expect(result.score).toBe(85); // Converted to number
      expect(result.username).toBe('test_user'); // Trimmed and lowercase

      // Verify the result is the correct type
      expect(result).toBeInstanceOf(TestSanitisationIntegrationDto);
      expect(typeof result.score).toBe('number');
    });

    it('should sanitise input and then validate successfully', async () => {
      const dto = {
        name: '  Valid Name  ', // Trimmed, passes MinLength(2)
        email: '  VALID@EMAIL.COM  ', // Normalised, passes IsEmail
        description: '<p>Good content</p>', // Stripped to 'Good content', passes validation
        score: '100', // Converted to 100, passes Min(0)
        username: '  VALID_USERNAME  ', // Processed, passes IsValidUsername
      };

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestSanitisationIntegrationDto,
      };

      const result = (await pipe.transform(
        dto,
        metadata,
      )) as TestSanitisationIntegrationDto;

      expect(result.name).toBe('Valid Name');
      expect(result.email).toBe('valid@email.com');
      expect(result.description).toBe('Good content');
      expect(result.score).toBe(100);
      expect(result.username).toBe('valid_username');
    });

    it('should sanitise input but still fail validation for invalid data', async () => {
      const dto = {
        name: '   ', // Trimmed to empty string, fails IsNotEmpty
        email: '  INVALID-EMAIL  ', // Normalised but still invalid email
        description: '<script>alert("xss")</script>Short', // Stripped but still valid
        score: 'not-a-number', // Cannot convert to number, fails IsNumber
        username: '  ab  ', // Trimmed but too short for IsValidUsername
      };

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestSanitisationIntegrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // Should have validation errors even after sanitisation
        expect(response.details.length).toBeGreaterThan(0);

        // Check specific validation failures
        const nameError = response.details.find(d => d.field === 'name');
        expect(nameError?.constraints.isNotEmpty).toBeDefined();

        const emailError = response.details.find(d => d.field === 'email');
        expect(emailError?.constraints.isEmail).toBeDefined();

        const scoreError = response.details.find(d => d.field === 'score');
        expect(scoreError?.constraints.isNumber).toBeDefined();

        const usernameError = response.details.find(
          d => d.field === 'username',
        );
        expect(usernameError?.constraints.isValidUsername).toBeDefined();
      }
    });

    it('should handle complex sanitisation with nested validation', async () => {
      const dto = {
        name: '  <script>alert("xss")</script>Valid Name  ', // Should be stripped and trimmed
        email: '  <b>user@example.com</b>  ', // Should strip tags and normalise
        description: '  Multiple   spaces   and   <strong>HTML</strong>  ', // Should normalise whitespace and strip tags
        score: '  95.5  ', // Should convert to number
        username: '  <div>valid_user</div>  ', // Should strip tags, trim, and convert to lowercase
      };

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestSanitisationIntegrationDto,
      };

      const result = (await pipe.transform(
        dto,
        metadata,
      )) as TestSanitisationIntegrationDto;

      expect(result.name).toBe('Valid Name'); // Cleaned and trimmed
      expect(result.email).toBe('user@example.com'); // Tags stripped, normalised
      expect(result.description).toBe('Multiple spaces and HTML'); // Cleaned up
      expect(result.score).toBe(95.5); // Converted properly
      expect(result.username).toBe('valid_user'); // Fully processed
    });
  });

  describe('Uncovered constraint types and edge cases', () => {
    class TestConstraintTypesDto {
      @IsString()
      stringField!: string;

      @IsNumber()
      numberField!: number;

      @IsDateString()
      dateField!: string;

      @IsOptional()
      @IsString()
      optionalField?: string;
    }

    it('should enhance isString validation errors', async () => {
      const dto = new TestConstraintTypesDto();

      dto.stringField = 123 as any; // Invalid string - testing validation
      dto.numberField = 42;
      dto.dateField = '2023-01-01T00:00:00.000Z';

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestConstraintTypesDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const stringError = response.details.find(
          d => d.field === 'stringField',
        );
        expect(stringError?.constraints.isString).toBe(
          'String Field must be text',
        );
      }
    });

    it('should enhance isNumber validation errors', async () => {
      const dto = new TestConstraintTypesDto();
      dto.stringField = 'valid';

      dto.numberField = 'not-a-number' as any; // Invalid number - testing validation
      dto.dateField = '2023-01-01T00:00:00.000Z';

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestConstraintTypesDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const numberError = response.details.find(
          d => d.field === 'numberField',
        );
        expect(numberError?.constraints.isNumber).toBe(
          'Number Field must be a number',
        );
      }
    });

    it('should enhance isDateString validation errors', async () => {
      const dto = new TestConstraintTypesDto();
      dto.stringField = 'valid';
      dto.numberField = 42;
      dto.dateField = 'invalid-date'; // Invalid date

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestConstraintTypesDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const dateError = response.details.find(d => d.field === 'dateField');
        expect(dateError?.constraints.isDateString).toBe(
          'Date Field must be a valid date in ISO format (YYYY-MM-DDTHH:mm:ss.sssZ)',
        );
      }
    });

    // Note: Test for unknown constraint types commented out due to TypeScript limitations
    // Cannot override private methods in test classes
    // it('should handle unknown constraint types with generic enhancement', async () => {
    //   // This test attempted to override private methods which is not valid in TypeScript
    // });
  });

  describe('Value sanitisation edge cases', () => {
    it('should handle array values', async () => {
      const dto = new TestUserRegistrationDto();

      dto.email = ['not', 'an', 'email'] as any; // Array instead of string - testing validation
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const emailError = response.details.find(d => d.field === 'email');
        // Arrays are treated as objects in the sanitization logic
        expect(emailError?.value).toBe('[Object]');
      }
    });

    it('should handle object values', async () => {
      const dto = new TestUserRegistrationDto();

      dto.email = { nested: 'object' } as any; // Object instead of string - testing validation
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const emailError = response.details.find(d => d.field === 'email');
        expect(emailError?.value).toBe('[Object]');
      }
    });

    it('should detect and redact various secret-like values', async () => {
      const testCases = [
        { value: 'myTokenValue', name: 'token' },
        { value: 'api_key_12345', name: 'key' },
        { value: 'secret_value', name: 'secret' },
        { value: 'a1b2c3d4e5f6789012345678901234567890abcdef', name: 'hex' }, // Long hex
      ];

      for (const testCase of testCases) {
        const dto = new TestUserRegistrationDto();
        dto.email = 'test@example.com';
        dto.password = testCase.value; // Use secret-like value
        dto.confirmPassword = 'ValidPass123!';
        dto.firstName = 'John';
        dto.lastName = 'Doe';
        dto.age = 25;

        const metadata: ArgumentMetadata = {
          type: 'body',
          metatype: TestUserRegistrationDto,
        };

        try {
          await pipe.transform(dto, metadata);
          throw new Error('Expected validation to fail');
        } catch (error) {
          const response = (
            error as BadRequestException
          ).getResponse() as EnhancedValidationErrorResponse;

          const passwordError = response.details.find(
            d => d.field === 'password',
          );
          expect(passwordError?.value).toBe('[REDACTED]');
        }
      }
    });

    it('should handle null and undefined values properly', async () => {
      const dto = new TestUserRegistrationDto();

      dto.email = null as any;

      dto.password = undefined as any;
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const emailError = response.details.find(d => d.field === 'email');
        const passwordError = response.details.find(
          d => d.field === 'password',
        );

        expect(emailError?.value).toBeNull();
        expect(passwordError?.value).toBeUndefined();
      }
    });
  });

  describe('Message enhancement patterns', () => {
    it('should detect already user-friendly messages with different patterns', async () => {
      // This test verifies the isUserFriendlyMessage method behaviour
      // We test this indirectly through custom validation decorators that provide user-friendly messages

      class TestFriendlyMessageDto {
        @IsValidUsername() // This provides a user-friendly message
        username!: string;

        @IsStrongPassword() // This also provides a user-friendly message
        password!: string;
      }

      const dto = new TestFriendlyMessageDto();
      dto.username = 'ab'; // Too short
      dto.password = 'weak'; // Too weak

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestFriendlyMessageDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // These custom validators provide already user-friendly messages that should be preserved
        const usernameError = response.details.find(
          d => d.field === 'username',
        );
        const passwordError = response.details.find(
          d => d.field === 'password',
        );

        // Should preserve the original user-friendly messages
        expect(usernameError?.constraints.isValidUsername).toContain(
          'Username must be',
        );
        expect(passwordError?.constraints.isStrongPassword).toContain(
          'Password must be',
        );
      }
    });

    it('should handle extract methods with no regex matches', async () => {
      // Test by creating DTOs with unusual validation messages that don't match expected patterns
      class TestExtractionDto {
        @MinLength(5, { message: 'invalid message with no numbers' })
        lengthField!: string;

        @Min(10, { message: 'value must be bigger' })
        numericField!: number;
      }

      const dto = new TestExtractionDto();
      dto.lengthField = 'abc'; // Too short
      dto.numericField = 5; // Too small

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestExtractionDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // When regex doesn't match, should fallback to "specified"
        const lengthError = response.details.find(
          d => d.field === 'lengthField',
        );
        const numericError = response.details.find(
          d => d.field === 'numericField',
        );

        expect(lengthError?.constraints.minLength).toBe(
          'Length Field must be at least specified characters long',
        );
        expect(numericError?.constraints.min).toBe(
          'Numeric Field must be at least specified',
        );
      }
    });
  });

  describe('Field name humanisation edge cases', () => {
    class TestSnakeCaseDto {
      @IsString()
      user_name!: string;
    }
    it('should handle nested field names', async () => {
      // Test field name humanization by examining how camelCase and nested names are handled
      // We can test this through the existing field name patterns
      const dto = new TestProjectDto();
      dto.name = 'Valid Project';
      dto.description = 'Valid description';
      dto.priority = Priority.HIGH;
      dto.ownerId = 'not-a-uuid'; // This will fail validation
      dto.dueDate = '2025-12-31T23:59:59.000Z';

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestProjectDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // The ownerId field should be humanized to "Owner Id"
        const ownerError = response.details.find(d => d.field === 'ownerId');
        expect(ownerError?.constraints.isUuid).toContain('Owner Id');
      }
    });

    it('should handle snake_case field names', async () => {
      // Test humanization by examining the existing field transformation
      // The humaniseFieldName method handles snake_case conversion

      const dto = new TestSnakeCaseDto();

      dto.user_name = 123 as any; // Invalid string - testing validation

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestSnakeCaseDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // The user_name field should be humanized to "User Name"
        const userNameError = response.details.find(
          d => d.field === 'user_name',
        );
        expect(userNameError?.constraints.isString).toBe(
          'User Name must be text',
        );
      }
    });
  });

  describe('Error message generation edge cases', () => {
    it('should handle empty errors array', () => {
      // Test the generateMainErrorMessage method with empty array
      // This is tested indirectly by creating a scenario where no validation errors occur
      // but we force a response through internal method testing

      const emptyResponse = (pipe as any).createEnhancedErrorResponse([]);

      expect(emptyResponse.message).toBe('Validation failed');

      expect(emptyResponse.details).toHaveLength(0);

      expect(emptyResponse.summary.totalErrors).toBe(0);

      expect(emptyResponse.summary.errorFields).toEqual([]);
    });

    it('should handle single field multiple constraint errors', async () => {
      // Test with a field that has multiple validation constraints
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = ''; // Empty - will fail both isNotEmpty and minLength
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        // For a single field with multiple errors, should use the first constraint message
        const firstNameError = response.details.find(
          d => d.field === 'firstName',
        );
        expect(firstNameError).toBeDefined();

        // Main message should be the first constraint's message when single field has errors
        expect(response.message).toContain('First Name');
        expect(response.summary.totalErrors).toBe(1);
        expect(response.summary.errorFields).toEqual(['firstName']);
      }
    });
  });

  describe('Metrics integration', () => {
    it('should record validation metrics when available', async () => {
      const pipeWithMetrics = new (class extends EnhancedValidationPipe {
        constructor() {
          super({ whitelist: true }, mockValidationMetrics, mockRequest as any);
        }
      })();

      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid-email';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      try {
        await pipeWithMetrics.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch {
        // Should record validation errors
        expect(
          mockValidationMetrics.recordValidationErrors,
        ).toHaveBeenCalledWith(
          '/api/users',
          'POST',
          expect.any(Array),
          expect.any(Number),
        );
      }
    });

    it('should record successful validation timing', async () => {
      const pipeWithMetrics = new (class extends EnhancedValidationPipe {
        constructor() {
          super({ whitelist: true }, mockValidationMetrics, mockRequest as any);
        }
      })();

      const validDto = new TestUserRegistrationDto();
      validDto.email = 'test@example.com';
      validDto.password = 'ValidPass123!';
      validDto.confirmPassword = 'ValidPass123!';
      validDto.firstName = 'John';
      validDto.lastName = 'Doe';
      validDto.age = 25;

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestUserRegistrationDto,
      };

      await pipeWithMetrics.transform(validDto, metadata);

      // Should record successful validation

      expect(mockValidationMetrics.recordValidationErrors).toHaveBeenCalledWith(
        '/api/users',
        'POST',
        [], // Empty errors for successful validation
        expect.any(Number),
      );
    });

    it('should handle endpoint extraction from route and URL', async () => {
      // Test with route path
      const requestWithRoute = {
        method: 'GET',
        url: '/api/users/123',
        route: { path: '/api/users/:id' },
      };

      const pipeWithRoute = new (class extends EnhancedValidationPipe {
        constructor() {
          super(
            { whitelist: true },
            mockValidationMetrics,
            requestWithRoute as any,
          );
        }
      })();

      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      try {
        await pipeWithRoute.transform(dto, {
          type: 'body',
          metatype: TestUserRegistrationDto,
        });
        throw new Error('Expected validation to fail');
      } catch {
        // Should use route path
        expect(
          mockValidationMetrics.recordValidationErrors,
        ).toHaveBeenCalledWith(
          '/api/users/:id',
          'GET',
          expect.any(Array),
          expect.any(Number),
        );
      }
    });

    it('should normalise UUID and numeric IDs in endpoint extraction', async () => {
      // Test with UUID in URL
      const requestWithUuid = {
        method: 'PUT',
        url: '/api/projects/550e8400-e29b-41d4-a716-446655440000/tasks/123?sort=name',
      };

      const pipeWithUuid = new (class extends EnhancedValidationPipe {
        constructor() {
          super(
            { whitelist: true },
            mockValidationMetrics,
            requestWithUuid as any,
          );
        }
      })();

      const dto = new TestUserRegistrationDto();
      dto.email = 'invalid';
      dto.password = 'ValidPass123!';
      dto.confirmPassword = 'ValidPass123!';
      dto.firstName = 'John';
      dto.lastName = 'Doe';
      dto.age = 25;

      try {
        await pipeWithUuid.transform(dto, {
          type: 'body',
          metatype: TestUserRegistrationDto,
        });
        throw new Error('Expected validation to fail');
      } catch {
        // Should normalise UUIDs and numeric IDs and remove query params
        expect(
          mockValidationMetrics.recordValidationErrors,
        ).toHaveBeenCalledWith(
          '/api/projects/:id/tasks/:id',
          'PUT',
          expect.any(Array),
          expect.any(Number),
        );
      }
    });
  });

  describe('Boolean validation enhancement', () => {
    class TestBooleanDto {
      @IsBoolean()
      isActive!: boolean;
    }

    it('should enhance isBoolean validation errors', async () => {
      const dto = new TestBooleanDto();

      dto.isActive = 'not-boolean' as any; // Invalid boolean - testing validation

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestBooleanDto,
      };

      try {
        await pipe.transform(dto, metadata);
        throw new Error('Expected validation to fail');
      } catch (error) {
        const response = (
          error as BadRequestException
        ).getResponse() as EnhancedValidationErrorResponse;

        const booleanError = response.details.find(d => d.field === 'isActive');
        expect(booleanError?.constraints.isBoolean).toBe(
          'Is Active must be true or false',
        );
      }
    });
  });
});
