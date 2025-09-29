import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  ValidationPipe,
  Inject,
  Optional,
} from '@nestjs/common';
import type { ValidationPipeOptions } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { REQUEST } from '@nestjs/core';
import type { Request } from 'express';
import type { ValidationMetricsService } from '../services/validation-metrics.service';

/**
 * Enhanced validation error details
 */
export interface EnhancedValidationErrorDetails {
  field: string;
  value: unknown;
  constraints: Record<string, string>;
  contexts?: Record<string, unknown>;
}

/**
 * Enhanced validation error response
 */
export interface EnhancedValidationErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  timestamp: string;
  path?: string;
  details: EnhancedValidationErrorDetails[];
  summary: {
    totalErrors: number;
    errorFields: string[];
  };
}

/**
 * Enhanced Validation Pipe
 *
 * Extends the default NestJS ValidationPipe to provide more detailed,
 * user-friendly validation error responses with contextual information.
 *
 * Features:
 * - Detailed field-level error information
 * - Human-readable error messages
 * - Error categorisation and summary
 * - Security-conscious error details (no sensitive data exposure)
 */
@Injectable()
export class EnhancedValidationPipe extends ValidationPipe {
  constructor(
    options?: ValidationPipeOptions,
    @Optional() private readonly validationMetrics?: ValidationMetricsService,
    @Optional() @Inject(REQUEST) private readonly request?: Request,
  ) {
    super({
      transform: true, // Enable class-transformer integration for sanitisation
      ...options,
      // Enhanced error message generation
      exceptionFactory: (errors: ValidationError[]) => {
        const enhancedResponse = this.createEnhancedErrorResponse(errors);

        // Record validation errors in metrics if available
        if (this.validationMetrics && this.request) {
          const startTime = Date.now();
          this.recordValidationMetrics(enhancedResponse.details, startTime);
        }

        return new BadRequestException(enhancedResponse);
      },
    });
  }

  /**
   * Creates enhanced error response from validation errors
   */
  private createEnhancedErrorResponse(
    errors: ValidationError[],
  ): EnhancedValidationErrorResponse {
    const enhancedErrors = this.transformValidationErrors(errors);
    const errorFields = [...new Set(enhancedErrors.map(err => err.field))];

    return {
      statusCode: 400,
      error: 'Validation Failed',
      message: this.generateMainErrorMessage(enhancedErrors),
      timestamp: new Date().toISOString(),
      details: enhancedErrors,
      summary: {
        totalErrors: enhancedErrors.length,
        errorFields,
      },
    };
  }

  /**
   * Transforms validation errors into enhanced format
   */
  private transformValidationErrors(
    errors: ValidationError[],
    parentField = '',
  ): EnhancedValidationErrorDetails[] {
    const result: EnhancedValidationErrorDetails[] = [];

    for (const error of errors) {
      const fieldPath = parentField
        ? `${parentField}.${error.property}`
        : error.property;

      // Handle nested validation errors
      if (error.children && error.children.length > 0) {
        result.push(
          ...this.transformValidationErrors(error.children, fieldPath),
        );
      }

      // Handle direct constraints
      if (error.constraints) {
        const enhancedConstraints = this.enhanceConstraintMessages(
          error.constraints,
          fieldPath,
          error.value,
        );

        result.push({
          field: fieldPath,
          value: this.sanitiseValue(error.value),
          constraints: enhancedConstraints,
          contexts: error.contexts,
        });
      }
    }

    return result;
  }

  /**
   * Enhances constraint messages to be more user-friendly
   */
  private enhanceConstraintMessages(
    constraints: Record<string, string>,
    field: string,
    value: unknown,
  ): Record<string, string> {
    const enhanced: Record<string, string> = {};
    const fieldName = this.humaniseFieldName(field);

    for (const [type, message] of Object.entries(constraints)) {
      enhanced[type] = this.enhanceMessage(type, message, fieldName, value);
    }

    return enhanced;
  }

  /**
   * Enhances individual constraint messages
   */
  private enhanceMessage(
    constraintType: string,
    originalMessage: string,
    fieldName: string,
    _value: unknown,
  ): string {
    // If the message already looks user-friendly, use it as is
    if (this.isUserFriendlyMessage(originalMessage)) {
      return originalMessage;
    }

    // Provide enhanced messages for common constraint types
    switch (constraintType) {
      case 'isEmail':
        return `${fieldName} must be a valid email address format`;

      case 'isString':
        return `${fieldName} must be text`;

      case 'isNumber':
        return `${fieldName} must be a number`;

      case 'isBoolean':
        return `${fieldName} must be true or false`;

      case 'isNotEmpty':
        return `${fieldName} is required and cannot be empty`;

      case 'minLength':
        return this.extractLengthMessage(
          originalMessage,
          fieldName,
          'at least',
        );

      case 'maxLength':
        return this.extractLengthMessage(
          originalMessage,
          fieldName,
          'no more than',
        );

      case 'min':
        return this.extractNumericMessage(
          originalMessage,
          fieldName,
          'at least',
        );

      case 'max':
        return this.extractNumericMessage(
          originalMessage,
          fieldName,
          'no more than',
        );

      case 'isEnum':
        return this.extractEnumMessage(originalMessage, fieldName);

      case 'isUUID':
      case 'isUUIDv4':
        return `${fieldName} must be a valid identifier format`;

      case 'isDateString':
        return `${fieldName} must be a valid date in ISO format (YYYY-MM-DDTHH:mm:ss.sssZ)`;

      case 'matches':
        return `${fieldName} format is invalid`;

      case 'isOptional':
        return originalMessage; // This shouldn't normally appear in errors

      // Custom validation messages (these should already be user-friendly)
      case 'isValidProjectName':
      case 'isValidTaskTitle':
      case 'isValidUsername':
      case 'isStrongPassword':
      case 'isFutureDate':
      case 'isSafeText':
      case 'isSafeSQLText':
      case 'isMatchingField':
      case 'isAfterDate':
      case 'customValidation':
        return originalMessage;

      default:
        // For unknown constraint types, try to make the message more user-friendly
        return this.genericMessageEnhancement(originalMessage, fieldName);
    }
  }

  /**
   * Checks if a message already looks user-friendly
   */
  private isUserFriendlyMessage(message: string): boolean {
    const friendlyPatterns = [
      /^[A-Z][a-z].*must be/, // Starts with capital letter and contains "must be"
      /^[A-Z][a-z].*should be/, // Starts with capital letter and contains "should be"
      /^[A-Z][a-z].*is required/, // Starts with capital letter and contains "is required"
      /^[A-Z][a-z].*cannot be/, // Starts with capital letter and contains "cannot be"
    ];

    return friendlyPatterns.some(pattern => pattern.test(message));
  }

  /**
   * Extracts length information from validation messages
   */
  private extractLengthMessage(
    message: string,
    fieldName: string,
    comparison: string,
  ): string {
    const lengthMatch = message.match(/(\d+)/);
    const length = lengthMatch ? lengthMatch[1] : 'specified';
    return `${fieldName} must be ${comparison} ${length} characters long`;
  }

  /**
   * Extracts numeric constraint information from validation messages
   */
  private extractNumericMessage(
    message: string,
    fieldName: string,
    comparison: string,
  ): string {
    const numericMatch = message.match(/(\d+(?:\.\d+)?)/);
    const value = numericMatch ? numericMatch[1] : 'specified';
    return `${fieldName} must be ${comparison} ${value}`;
  }

  /**
   * Extracts enum values from validation messages
   */
  private extractEnumMessage(message: string, fieldName: string): string {
    const enumMatch = message.match(/one of the following values?:?\s*(.+)$/i);
    if (enumMatch) {
      const values = enumMatch[1];
      return `${fieldName} must be one of: ${values}`;
    }
    return `${fieldName} must be a valid option`;
  }

  /**
   * Generic message enhancement for unknown constraint types
   */
  private genericMessageEnhancement(
    message: string,
    fieldName: string,
  ): string {
    // Extract the original field name from the message (usually at the start)
    const originalFieldPattern = /^(\w+)\s+/;
    const match = message.match(originalFieldPattern);

    if (match && match[1]) {
      const originalField = match[1];
      // Replace with human-readable field name and capitalise
      const enhanced = message.replace(originalField, fieldName);
      return enhanced.charAt(0).toUpperCase() + enhanced.slice(1);
    }

    // If no pattern match, just capitalise the first letter
    return message.charAt(0).toUpperCase() + message.slice(1);
  }

  /**
   * Converts field names to human-readable format
   */
  private humaniseFieldName(field: string): string {
    // Handle nested fields (e.g., "user.firstName" -> "User First Name")
    const parts = field.split('.');
    const humanised = parts.map(part => {
      // Convert camelCase/snake_case to Title Case
      return part
        .replace(/_/g, ' ') // Replace underscores with spaces
        .replace(/([a-z])([A-Z])/g, '$1 $2') // Add space before capital letters
        .replace(/\b\w/g, (letter: string) => letter.toUpperCase()); // Capitalise first letter of each word
    });

    return humanised.join(' ');
  }

  /**
   * Generates main error message for the response
   */
  private generateMainErrorMessage(
    errors: EnhancedValidationErrorDetails[],
  ): string {
    if (errors.length === 0) {
      return 'Validation failed';
    }

    if (errors.length === 1) {
      const error = errors[0];
      if (error) {
        const messages = Object.values(error.constraints || {});
        return messages[0] || `Validation failed for ${error.field}`;
      }
    }

    const fieldCount = new Set(errors.map(e => e.field)).size;
    return `Validation failed for ${fieldCount} field${fieldCount === 1 ? '' : 's'}. Please check the details below.`;
  }

  /**
   * Sanitises values to prevent sensitive data exposure
   */
  private sanitiseValue(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value;
    }

    if (typeof value === 'string') {
      // Don't expose potentially sensitive string values in full
      if (value.length > 100) {
        return `${value.substring(0, 20)}... (${value.length} characters)`;
      }

      // Mask potential passwords/tokens
      if (this.looksLikeSecret(value)) {
        return '[REDACTED]';
      }

      return value;
    }

    if (typeof value === 'object') {
      return '[Object]';
    }

    if (Array.isArray(value)) {
      return `[Array with ${value.length} items]`;
    }

    return value;
  }

  /**
   * Checks if a string value looks like it might be sensitive
   */
  private looksLikeSecret(value: string): boolean {
    const secretPatterns = [
      /password/i,
      /token/i,
      /secret/i,
      /key/i,
      /^[A-Za-z0-9+/]={0,2}$/, // Base64-like
      /^[a-f0-9]{32,}$/i, // Hex string (32+ chars)
    ];

    return secretPatterns.some(pattern => pattern.test(value));
  }

  async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    const startTime = Date.now();

    // Perform validation
    const transformed: unknown = await super.transform(value, metadata);

    // Record successful validation timing
    if (this.validationMetrics && this.request) {
      const validationTime = Date.now() - startTime;
      this.recordValidationTiming([], validationTime);
    }

    return transformed;
  }

  /**
   * Records validation metrics for analysis
   */
  private recordValidationMetrics(
    errors: EnhancedValidationErrorDetails[],
    startTime: number,
  ): void {
    if (!this.validationMetrics || !this.request) return;

    const validationTime = Date.now() - startTime;
    const endpoint = this.extractEndpoint();
    const { method } = this.request;

    this.validationMetrics.recordValidationErrors(
      endpoint,
      method,
      errors,
      validationTime,
    );
  }

  /**
   * Records validation timing for successful validations
   */
  private recordValidationTiming(
    errors: EnhancedValidationErrorDetails[],
    validationTime: number,
  ): void {
    if (!this.validationMetrics || !this.request) return;

    const endpoint = this.extractEndpoint();
    const { method } = this.request;

    this.validationMetrics.recordValidationErrors(
      endpoint,
      method,
      errors, // Empty for successful validation
      validationTime,
    );
  }

  /**
   * Extracts endpoint information from request
   */
  private extractEndpoint(): string {
    if (!this.request) return 'unknown';

    // Try to get the route pattern if available
    const { route } = this.request as { route?: { path?: string } };
    if (route?.path) {
      return route.path;
    }

    // Fallback to URL with path parameters normalised
    let endpoint = this.request.url;

    // Normalise common ID patterns
    endpoint = endpoint
      .replace(
        /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
        '/:id',
      ) // UUIDs
      .replace(/\/\d+/g, '/:id') // Numeric IDs
      .replace(/\?.*$/, ''); // Remove query parameters

    return endpoint;
  }
}
