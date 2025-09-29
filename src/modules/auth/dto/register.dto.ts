import {
  IsEmail,
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  Matches,
  IsOptional,
} from 'class-validator';
import { Transform, Expose } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';
import { IsSafeText } from '../../../common/decorators/validation.decorator';

/**
 * Data Transfer Object for user registration
 *
 * This DTO supports multiple naming conventions for improved API flexibility, including
 * camelCase (JavaScript/TypeScript), snake_case (SQL), and a convenient single name field.
 * The underlying database uses snake_case naming, with automatic transformation handled
 * by the ORM layer (Prisma).
 *
 * **Triple Format Support for Names:**
 * - `first_name` + `last_name` (snake_case) - highest precedence
 * - `firstName` + `lastName` (camelCase) - medium precedence
 * - `name` (single field, auto-split) - lowest precedence
 * - Internally normalises to camelCase for consistent processing
 *
 * **Field Mapping (API → Database):**
 * - `firstName` or `first_name` → `first_name`
 * - `lastName` or `last_name` → `last_name`
 * - `name` → split into `first_name` + `last_name`
 * - Other fields remain unchanged
 *
 * **Name Field Examples:**
 * ```json
 * // Option 1: Single name field (auto-split on first space)
 * { "name": "John Doe" }
 *
 * // Option 2: Explicit camelCase fields
 * { "firstName": "John", "lastName": "Doe" }
 *
 * // Option 3: Explicit snake_case fields (highest precedence)
 * { "first_name": "John", "last_name": "Doe" }
 * ```
 *
 * **Validation includes:**
 * - Email format and uniqueness (uniqueness checked at service level)
 * - Password strength requirements (8+ chars, mixed case, numbers, special chars)
 * - Optional username with format validation (alphanumeric + underscores)
 * - Optional personal details with length constraints
 *
 * @see {@link User} database entity for the corresponding snake_case field definitions
 */
export class RegisterDto {
  @ApiProperty({
    description: 'User email address (must be unique)',
    example: 'john.doe@example.com',
    format: 'email',
    examples: {
      valid: { value: 'user@example.com', summary: 'Valid email format' },
      corporate: {
        value: 'john.smith@company.co.uk',
        summary: 'Corporate email',
      },
    },
  })
  @IsEmail(
    {},
    {
      message: VALIDATION_MESSAGES.FIELD.EMAIL('email'),
    },
  )
  @IsNotEmpty({ message: VALIDATION_MESSAGES.FIELD.REQUIRED('email') })
  @MaxLength(254, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('email', 254),
  })
  email!: string;

  @ApiProperty({
    description:
      'User password (minimum 8 characters, must contain uppercase, lowercase, number and special character)',
    example: 'SecurePass123!',
    minLength: 8,
    maxLength: 128,
    examples: {
      strong: {
        value: 'MyP@ssw0rd123!',
        summary: 'Strong password with all required characters',
      },
      minimal: {
        value: 'Pass123!',
        summary: 'Minimum valid password (8 chars)',
      },
    },
  })
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('password') })
  @IsNotEmpty({ message: VALIDATION_MESSAGES.FIELD.REQUIRED('password') })
  @MinLength(8, {
    message: VALIDATION_MESSAGES.FIELD.MIN_LENGTH('password', 8),
  })
  @MaxLength(128, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('password', 128),
  })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/, {
    message:
      'Password must contain: uppercase letter (A-Z), lowercase letter (a-z), number (0-9), and special character (@$!%*?&)',
  })
  password!: string;

  @ApiPropertyOptional({
    description:
      'Username (3-30 characters, alphanumeric and underscores only)',
    example: 'john_doe',
    minLength: 3,
    maxLength: 30,
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('username') })
  @MinLength(3, {
    message: VALIDATION_MESSAGES.FIELD.MIN_LENGTH('username', 3),
  })
  @MaxLength(30, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('username', 30),
  })
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message:
      'Username can only contain letters, numbers, and underscores (e.g., "john_doe", "user123")',
  })
  username?: string;

  /**
   * User's full name (optional) - convenience field for single name input
   *
   * **Auto-Split Behaviour:** This field provides a convenient alternative to separate
   * `firstName`/`lastName` fields. When provided, the name is automatically split on the
   * first whitespace character, with everything before becoming `firstName` and everything
   * after becoming `lastName`.
   *
   * **Precedence Rules:** This field has the lowest precedence in the transformation chain:
   * 1. `first_name`/`last_name` (snake_case) - highest precedence
   * 2. `firstName`/`lastName` (camelCase) - medium precedence
   * 3. `name` (auto-split) - lowest precedence
   *
   * **Edge Cases:**
   * - Single word: becomes `firstName` only, `lastName` remains undefined
   * - Empty/whitespace only: both names remain undefined
   * - Multiple spaces: split occurs on first space only
   *
   * @example
   * ```json
   * // These are equivalent:
   * { "name": "John Doe" }
   * { "firstName": "John", "lastName": "Doe" }
   *
   * // Single name example:
   * { "name": "Madonna" } // firstName: "Madonna", lastName: undefined
   * ```
   */
  @ApiPropertyOptional({
    description:
      'User full name - automatically split into first and last name (alternative to firstName/lastName). NOTE: Use "name", not "fullName"',
    example: 'John Doe',
    maxLength: 100,
    examples: {
      simple: { value: 'John Doe', summary: 'Standard two-part name' },
      single: { value: 'Madonna', summary: 'Single name (no last name)' },
      multiple: {
        value: 'John Paul Smith',
        summary: 'Multiple names (Paul Smith becomes last name)',
      },
    },
  })
  @IsOptional()
  @IsString({
    message: VALIDATION_MESSAGES.FIELD.STRING('name'),
  })
  @MaxLength(100, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('name', 100),
  })
  @IsSafeText({
    message: 'Name contains potentially unsafe content',
  })
  name?: string;

  /**
   * User's first name (optional) - camelCase format
   *
   * **Dual Format Support:** Accepts both `firstName` (camelCase) and `first_name` (snake_case).
   * If both are provided, snake_case takes precedence. The field is internally normalised
   * to camelCase for consistent processing and automatically transformed to snake_case
   * (`first_name`) when stored in the database.
   *
   * @example
   * ```json
   * // Both formats are valid:
   * { "firstName": "John" }
   * { "first_name": "John" }
   * ```
   */
  @ApiPropertyOptional({
    description: 'User first name in camelCase format (firstName)',
    example: 'John',
    maxLength: 50,
  })
  @Expose()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    // Support multiple formats with clear precedence hierarchy:
    // 1. snake_case (first_name) - highest precedence
    // 2. camelCase (firstName) - medium precedence
    // 3. name field (auto-split) - lowest precedence

    // Check if snake_case version exists
    if (obj.first_name !== undefined) {
      return obj.first_name as string;
    }

    // Check if camelCase version exists
    if (obj.firstName !== undefined) {
      return obj.firstName as string;
    }

    // Auto-split name field if provided
    if (obj.name !== undefined && typeof obj.name === 'string') {
      const trimmedName = obj.name.trim();
      if (trimmedName === '') {
        return undefined;
      }

      // Split on first whitespace, everything before becomes firstName
      const firstSpaceIndex = trimmedName.indexOf(' ');
      if (firstSpaceIndex === -1) {
        // Single word becomes firstName
        return trimmedName;
      }

      return trimmedName.substring(0, firstSpaceIndex);
    }

    return undefined;
  })
  @IsOptional()
  @IsString({
    message: VALIDATION_MESSAGES.FIELD.STRING('firstName'),
  })
  @MaxLength(50, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('firstName', 50),
  })
  @IsSafeText({
    message: 'First name contains potentially unsafe content',
  })
  firstName?: string;

  /**
   * User's first name (optional) - snake_case format
   *
   * **Alternative Format:** This field accepts the same data as `firstName` but in snake_case format.
   * When both `firstName` and `first_name` are provided, this field takes precedence.
   * The data is normalised internally for consistent processing.
   */
  @ApiPropertyOptional({
    description:
      'User first name in snake_case format (first_name) - alternative to firstName',
    example: 'John',
    maxLength: 50,
  })
  @IsOptional()
  @IsString({
    message: VALIDATION_MESSAGES.FIELD.STRING('first_name'),
  })
  @MaxLength(50, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('first_name', 50),
  })
  @IsSafeText({
    message: 'First name contains potentially unsafe content',
  })
  first_name?: string;

  /**
   * User's last name (optional) - camelCase format
   *
   * **Dual Format Support:** Accepts both `lastName` (camelCase) and `last_name` (snake_case).
   * If both are provided, snake_case takes precedence. The field is internally normalised
   * to camelCase for consistent processing and automatically transformed to snake_case
   * (`last_name`) when stored in the database.
   *
   * @example
   * ```json
   * // Both formats are valid:
   * { "lastName": "Doe" }
   * { "last_name": "Doe" }
   * ```
   */
  @ApiPropertyOptional({
    description: 'User last name in camelCase format (lastName)',
    example: 'Doe',
    maxLength: 50,
  })
  @Expose()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    // Support multiple formats with clear precedence hierarchy:
    // 1. snake_case (last_name) - highest precedence
    // 2. camelCase (lastName) - medium precedence
    // 3. name field (auto-split) - lowest precedence

    // Check if snake_case version exists
    if (obj.last_name !== undefined) {
      return obj.last_name as string;
    }

    // Check if camelCase version exists
    if (obj.lastName !== undefined) {
      return obj.lastName as string;
    }

    // Auto-split name field if provided
    if (obj.name !== undefined && typeof obj.name === 'string') {
      const trimmedName = obj.name.trim();
      if (trimmedName === '') {
        return undefined;
      }

      // Split on first whitespace, everything after becomes lastName
      const firstSpaceIndex = trimmedName.indexOf(' ');
      if (firstSpaceIndex === -1) {
        // Single word: no lastName
        return undefined;
      }

      return trimmedName.substring(firstSpaceIndex + 1).trim();
    }

    return undefined;
  })
  @IsOptional()
  @IsString({
    message: VALIDATION_MESSAGES.FIELD.STRING('lastName'),
  })
  @MaxLength(50, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('lastName', 50),
  })
  @IsSafeText({
    message: 'Last name contains potentially unsafe content',
  })
  lastName?: string;

  /**
   * User's last name (optional) - snake_case format
   *
   * **Alternative Format:** This field accepts the same data as `lastName` but in snake_case format.
   * When both `lastName` and `last_name` are provided, this field takes precedence.
   * The data is normalised internally for consistent processing.
   */
  @ApiPropertyOptional({
    description:
      'User last name in snake_case format (last_name) - alternative to lastName',
    example: 'Doe',
    maxLength: 50,
  })
  @IsOptional()
  @IsString({
    message: VALIDATION_MESSAGES.FIELD.STRING('last_name'),
  })
  @MaxLength(50, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('last_name', 50),
  })
  @IsSafeText({
    message: 'Last name contains potentially unsafe content',
  })
  last_name?: string;
}
