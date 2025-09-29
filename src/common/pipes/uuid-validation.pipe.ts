import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
} from '@nestjs/common';

/**
 * UUID Validation Pipe
 *
 * Validates that a parameter is a valid UUID format according to RFC 4122 specification.
 * Uses regex-based validation to ensure compatibility with all valid UUID patterns,
 * including those with repetitive digits that may be rejected by stricter libraries.
 * Returns a 400 Bad Request error if the UUID format is invalid.
 */
@Injectable()
export class UuidValidationPipe implements PipeTransform<string> {
  /**
   * RFC 4122 compliant UUID v4 regex pattern that matches:
   * - 8 hexadecimal digits
   * - hyphen
   * - 4 hexadecimal digits
   * - hyphen
   * - version digit (4) followed by 3 hexadecimal digits
   * - hyphen
   * - variant bits (8, 9, a, b) followed by 3 hexadecimal digits
   * - hyphen
   * - 12 hexadecimal digits
   *
   * Only accepts UUID version 4 for consistency with body validation.
   * Case insensitive to accept both uppercase and lowercase hex characters.
   */
  private readonly UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  /**
   * Validates UUID format using regex pattern matching.
   *
   * @param value - The string value to validate as UUID
   * @returns The original value if valid
   * @throws BadRequestException if value is missing or invalid UUID format
   */
  private isValidUuid(value: string): boolean {
    return this.UUID_REGEX.test(value);
  }

  transform(value: string, metadata: ArgumentMetadata): string {
    if (!value) {
      throw new BadRequestException(
        `${metadata.data || 'Parameter'} is required`,
      );
    }

    if (!this.isValidUuid(value)) {
      throw new BadRequestException(
        `${metadata.data || 'Parameter'} must be a valid UUID version 4`,
      );
    }

    return value;
  }
}
