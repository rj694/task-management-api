/**
 * Type definitions for structured validation error responses
 *
 * These types provide industry-standard validation error formats that include
 * field-level granularity, constraint details, and structured error information
 * to improve developer experience and API usability.
 *
 * @see https://jsonapi.org/format/#error-objects JSON:API Error Objects specification
 * @see https://tools.ietf.org/html/rfc7807 RFC 7807 - Problem Details for HTTP APIs
 */

/**
 * Interface for individual field validation error details
 *
 * Provides granular information about validation failures for a specific field,
 * including the field name, violated constraints, and the invalid value that
 * caused the validation failure.
 */
export interface ValidationErrorDetail {
  /** The name of the field that failed validation */
  readonly field: string;

  /** Array of human-readable constraint violation messages */
  readonly messages: readonly string[];

  /** The invalid value that was provided (null if not provided or sensitive) */
  readonly value: unknown;

  /** Optional nested path for deep object validation (e.g., "user.address.postcode") */
  readonly path?: string;
}

/**
 * Interface for structured validation error response from ValidationPipe
 *
 * This matches the format created by the ValidationPipe's exceptionFactory
 * in main.ts, ensuring proper type safety when handling validation errors.
 */
export interface StructuredValidationError {
  /** HTTP status code (typically 400 for validation errors) */
  readonly statusCode: number;

  /** Error type identifier */
  readonly error: string;

  /** General error message */
  readonly message: string;

  /** Array of detailed field-level validation errors */
  readonly details: readonly ValidationErrorDetail[];

  /** Summary of all validation errors in a single string */
  readonly summary: string;
}

/**
 * Enhanced error response that includes structured validation details
 *
 * Extends the existing ErrorResponse interface to include validation-specific
 * information whilst maintaining backward compatibility with existing clients.
 */
export interface EnhancedErrorResponse {
  /** HTTP status code */
  readonly statusCode: number;

  /** ISO 8601 timestamp when the error occurred */
  readonly timestamp: string;

  /** Request path that triggered the error */
  readonly path: string;

  /** HTTP method used in the request */
  readonly method: string;

  /** Primary error message (maintains backward compatibility) */
  readonly message: string | readonly string[];

  /** Error type or category */
  readonly error?: string;

  /** Additional error details (development environment only) */
  readonly details?: unknown;

  /** Request correlation ID for tracking */
  readonly requestId?: string;

  /** Structured validation errors (present for validation failures only) */
  readonly validationErrors?: readonly ValidationErrorDetail[];

  /** Human-readable summary of validation errors */
  readonly summary?: string;
}

/**
 * Type guard to check if an error response contains structured validation errors
 *
 * Enhanced to handle both direct validation error objects and those wrapped by BadRequestException
 *
 * @param response - Error response object to check
 * @returns True if the response contains structured validation error details
 */
export function hasValidationErrors(
  response: unknown,
): response is StructuredValidationError {
  // Check direct validation error structure
  if (
    typeof response === 'object' &&
    response !== null &&
    'details' in response &&
    Array.isArray((response as StructuredValidationError).details) &&
    'summary' in response &&
    typeof (response as StructuredValidationError).summary === 'string'
  ) {
    return true;
  }

  // Check for wrapped validation errors
  if (isValidationPipeError(response)) {
    return true;
  }

  return false;
}

/**
 * Extracts structured validation errors from potentially wrapped error responses
 *
 * Handles both direct validation error objects and those wrapped by NestJS exceptions
 *
 * @param response - Error response that may contain validation errors
 * @returns Extracted validation error structure or null if not found
 */
export function extractValidationErrors(
  response: unknown,
): StructuredValidationError | null {
  // Handle direct validation error structure
  if (hasValidationErrors(response)) {
    return response;
  }

  // Handle wrapped validation errors from BadRequestException
  if (
    typeof response === 'object' &&
    response !== null &&
    'message' in response
  ) {
    const wrappedResponse = response as Record<string, unknown>;
    const messageContent = wrappedResponse.message;

    if (hasValidationErrors(messageContent)) {
      return messageContent;
    }
  }

  // Handle nested response wrapper (common with HttpException)
  if (
    typeof response === 'object' &&
    response !== null &&
    'response' in response
  ) {
    const wrappedResponse = response as Record<string, unknown>;
    const responseContent = wrappedResponse.response;

    const nestedResult = extractValidationErrors(responseContent);
    if (nestedResult) {
      return nestedResult;
    }
  }

  return null;
}

/**
 * Type guard to check if an error response object has the validation error structure
 * that comes from the ValidationPipe's exceptionFactory
 *
 * Enhanced to handle both direct validation error objects and those wrapped by BadRequestException
 *
 * @param response - Exception response to check
 * @returns True if the response matches ValidationPipe error format
 */
export function isValidationPipeError(response: unknown): boolean {
  // Handle direct validation error response structure
  if (
    typeof response === 'object' &&
    response !== null &&
    'statusCode' in response &&
    'error' in response &&
    'message' in response &&
    'details' in response &&
    'summary' in response &&
    'isValidationError' in response
  ) {
    const candidateResponse = response as Record<string, unknown>;
    if (
      candidateResponse.isValidationError === true &&
      Array.isArray(candidateResponse.details)
    ) {
      return true;
    }
  }

  // Handle BadRequestException wrapped validation errors
  // NestJS may wrap the error response in additional structure
  if (
    typeof response === 'object' &&
    response !== null &&
    'message' in response
  ) {
    const wrappedResponse = response as Record<string, unknown>;
    const messageContent = wrappedResponse.message;

    // Check if the message contains our structured validation error
    if (
      typeof messageContent === 'object' &&
      messageContent !== null &&
      'details' in messageContent &&
      'summary' in messageContent &&
      'isValidationError' in messageContent
    ) {
      const candidateMessage = messageContent as Record<string, unknown>;
      if (
        candidateMessage.isValidationError === true &&
        Array.isArray(candidateMessage.details)
      ) {
        return true;
      }
    }
  }

  // New: Handle potential additional wrapper layers from NestJS
  if (
    typeof response === 'object' &&
    response !== null &&
    'response' in response
  ) {
    const wrappedResponse = response as Record<string, unknown>;
    const responseContent = wrappedResponse.response;

    // Recursively check the nested response
    if (isValidationPipeError(responseContent)) {
      return true;
    }
  }

  return false;
}

/**
 * Type guard for legacy class-validator error format
 *
 * Checks if the response contains the older format of validation errors
 * that may still exist in some parts of the application.
 *
 * @param response - Error response to check
 * @returns True if response contains legacy validation error format
 */
export function isLegacyValidationError(response: unknown): boolean {
  return (
    typeof response === 'object' &&
    response !== null &&
    'error' in response &&
    Array.isArray((response as { error: unknown }).error) &&
    (response as { error: unknown[] }).error.every(
      item =>
        typeof item === 'object' &&
        item !== null &&
        'constraints' in item &&
        typeof (item as { constraints: unknown }).constraints === 'object',
    )
  );
}

/**
 * Interface representing validation constraints from class-validator
 *
 * Each constraint key represents a validation rule name (e.g., 'isEmail', 'isNotEmpty')
 * and the value is the human-readable error message for that constraint.
 */
export interface ValidationConstraints {
  readonly [constraintName: string]: string | undefined;
}

/**
 * Interface representing a validation error from class-validator
 *
 * This matches the structure of ValidationError from the class-validator library,
 * providing type safety when working with validation error objects.
 */
export interface ClassValidatorError {
  /** The property name that failed validation */
  readonly property: string;

  /** The invalid value that was provided */
  readonly value?: unknown;

  /** Map of constraint violations for this field */
  readonly constraints?: ValidationConstraints;

  /** Nested validation errors for complex objects */
  readonly children?: readonly ClassValidatorError[];

  /** Additional context information (rarely used) */
  readonly contexts?: Record<string, unknown>;
}

/**
 * Safely extracts constraint messages from a validation constraints object
 *
 * This function provides type-safe extraction of error messages from class-validator
 * constraints whilst handling edge cases like undefined values and empty strings.
 * It's designed to work with TypeScript's strict mode and noUncheckedIndexedAccess.
 *
 * @param constraints - The constraints object from a class-validator error
 * @returns Array of non-empty constraint message strings
 *
 * @example
 * const constraints = { isEmail: 'email must be valid', isNotEmpty: 'field is required' };
 * const messages = extractConstraintMessages(constraints);
 * // Result: ['email must be valid', 'field is required']
 */
export function extractConstraintMessages(
  constraints: ValidationConstraints,
): string[] {
  // Extract all values, filter out undefined/null, and ensure they're non-empty strings
  return Object.values(constraints).filter(
    (message): message is string =>
      typeof message === 'string' && message.length > 0,
  );
}

/**
 * Type guard to verify if an object has the structure of class-validator constraints
 *
 * @param constraints - Object to check
 * @returns True if the object appears to be a valid ValidationConstraints object
 */
export function isValidationConstraints(
  constraints: unknown,
): constraints is ValidationConstraints {
  return (
    typeof constraints === 'object' &&
    constraints !== null &&
    Object.values(constraints).every(
      value =>
        value === undefined || (typeof value === 'string' && value.length > 0),
    )
  );
}

/**
 * Safely extracts constraint messages with fallback error message
 *
 * This function provides additional safety by including a fallback message
 * when no valid constraint messages are found, ensuring that validation
 * errors always have meaningful feedback for developers.
 *
 * @param constraints - The constraints object from a class-validator error
 * @param fieldName - Name of the field for fallback message
 * @returns Array of constraint messages (never empty)
 */
export function extractConstraintMessagesWithFallback(
  constraints: ValidationConstraints | undefined,
  fieldName: string,
): string[] {
  if (!constraints || !isValidationConstraints(constraints)) {
    return [`${fieldName} validation failed`];
  }

  const messages = extractConstraintMessages(constraints);

  // Ensure we always have at least one message
  return messages.length > 0 ? messages : [`${fieldName} validation failed`];
}
