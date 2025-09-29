import { BadRequestException } from '@nestjs/common';

/**
 * Interface for content-type validation error details
 */
export interface ContentTypeErrorDetails {
  receivedContentType: string | undefined;
  expectedContentTypes: string[];
  endpoint: string;
  method: string;
  isFileUploadEndpoint?: boolean;
  suggestions: string[];
}

/**
 * Exception thrown when request Content-Type header is invalid or missing
 * for endpoints that require specific content types.
 *
 * This exception is part of the security enhancement to prevent
 * content-type confusion attacks and ensure proper API usage.
 */
export class InvalidContentTypeException extends BadRequestException {
  /**
   * Creates a new InvalidContentTypeException with structured error details
   *
   * @param details - Detailed information about the content-type validation failure
   */
  constructor(details: ContentTypeErrorDetails) {
    const {
      receivedContentType,
      expectedContentTypes,
      endpoint,
      method,
      isFileUploadEndpoint = false,
      suggestions,
    } = details;

    // Create user-friendly error message
    const receivedType = receivedContentType || 'missing';
    const expectedList = expectedContentTypes.join(', ');

    const baseMessage = `Invalid Content-Type header for ${method} ${endpoint}`;
    const detailMessage = `Received: ${receivedType}, Expected: ${expectedList}`;

    // Add specific guidance based on endpoint type
    let guidanceMessage = '';
    if (isFileUploadEndpoint) {
      guidanceMessage =
        'For file uploads, use Content-Type: multipart/form-data';
    } else {
      guidanceMessage = 'For JSON data, use Content-Type: application/json';
    }

    const fullMessage = `${baseMessage}. ${detailMessage}. ${guidanceMessage}`;

    // Create structured error response matching existing format
    const errorResponse = {
      statusCode: 400,
      error: 'Invalid Content-Type',
      message: fullMessage,
      details: {
        receivedContentType: receivedType,
        expectedContentTypes,
        endpoint,
        method,
        isFileUploadEndpoint,
        suggestions,
        guidance: guidanceMessage,
      },
      // Mark this as a content-type validation error for filters
      isContentTypeValidationError: true,
    };

    super(errorResponse);
  }

  /**
   * Creates exception for missing Content-Type header
   */
  static missingContentType(
    endpoint: string,
    method: string,
  ): InvalidContentTypeException {
    return new InvalidContentTypeException({
      receivedContentType: undefined,
      expectedContentTypes: ['application/json'],
      endpoint,
      method,
      suggestions: [
        'Add Content-Type: application/json header to your request',
        'Ensure your HTTP client is configured to send proper headers',
        'Check that JSON data is being sent in the request body',
      ],
    });
  }

  /**
   * Creates exception for wrong Content-Type on JSON endpoints
   */
  static wrongContentTypeForJson(
    receivedContentType: string,
    endpoint: string,
    method: string,
  ): InvalidContentTypeException {
    return new InvalidContentTypeException({
      receivedContentType,
      expectedContentTypes: ['application/json'],
      endpoint,
      method,
      suggestions: [
        'Change Content-Type header to application/json',
        'Ensure request body contains valid JSON',
        'Verify your HTTP client is sending JSON data correctly',
      ],
    });
  }

  /**
   * Creates exception for wrong Content-Type on file upload endpoints
   */
  static wrongContentTypeForFileUpload(
    receivedContentType: string,
    endpoint: string,
    method: string,
  ): InvalidContentTypeException {
    return new InvalidContentTypeException({
      receivedContentType,
      expectedContentTypes: ['multipart/form-data'],
      endpoint,
      method,
      isFileUploadEndpoint: true,
      suggestions: [
        'Change Content-Type header to multipart/form-data',
        'Use form-data encoding for file uploads',
        'Ensure your HTTP client supports file upload functionality',
      ],
    });
  }

  /**
   * Creates exception for unsupported Content-Type
   */
  static unsupportedContentType(
    receivedContentType: string,
    supportedTypes: string[],
    endpoint: string,
    method: string,
  ): InvalidContentTypeException {
    return new InvalidContentTypeException({
      receivedContentType,
      expectedContentTypes: supportedTypes,
      endpoint,
      method,
      suggestions: [
        `Use one of the supported content types: ${supportedTypes.join(', ')}`,
        'Check the API documentation for endpoint requirements',
        'Verify your request format matches the expected input',
      ],
    });
  }
}
