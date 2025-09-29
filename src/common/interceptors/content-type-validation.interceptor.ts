import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable } from 'rxjs';
import { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { InvalidContentTypeException } from '../exceptions/invalid-content-type.exception';
import type { Configuration } from '@config';

/**
 * Interface for content-type validation configuration
 */
interface ContentTypeValidationConfig {
  strict: boolean;
  allowedTypes: string[];
  exemptPaths: string[];
  developmentMode: boolean;
}

/**
 * Interface for endpoint analysis result
 */
interface EndpointAnalysis {
  requiresValidation: boolean;
  expectedContentTypes: string[];
  isFileUploadEndpoint: boolean;
  isExemptPath: boolean;
  endpoint: string;
  method: string;
}

/**
 * Content-Type Validation Interceptor
 *
 * Validates HTTP Content-Type headers before request processing to prevent
 * content-type confusion attacks and ensure proper API usage following
 * industry security best practices.
 *
 * Features:
 * - Early validation before JSON parsing occurs
 * - Configurable strictness for different environments
 * - Support for file upload endpoints (multipart/form-data)
 * - Exemption paths for health checks and special endpoints
 * - Integration with existing error handling infrastructure
 * - Comprehensive logging for security monitoring
 *
 * Security benefits:
 * - Prevents content-type confusion attacks
 * - Ensures consistent API contract enforcement
 * - Provides clear error messages for developers
 * - Maintains backward compatibility through configuration
 */
@Injectable()
export class ContentTypeValidationInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ContentTypeValidationInterceptor.name);

  /**
   * Cached configuration for content-type validation
   * Loaded from ConfigService on first access
   */
  private cachedConfig: ContentTypeValidationConfig | null = null;

  /**
   * File upload endpoint patterns
   * These endpoints expect multipart/form-data instead of application/json
   */
  private readonly fileUploadPatterns = [
    /\/attachments$/,
    /\/upload$/,
    /\/avatar$/,
    /\/profile-picture$/,
    /\/files$/,
  ];

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService<Configuration>,
  ) {}

  /**
   * Intercepts incoming requests to validate Content-Type headers
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const config = this.getConfiguration();

    // Analyse the endpoint to determine validation requirements
    const analysis = this.analyseEndpoint(request, config);

    // Skip validation if not required
    if (!analysis.requiresValidation) {
      this.logValidationSkipped(analysis);
      return next.handle();
    }

    // Validate Content-Type header
    const validationResult = this.validateContentType(request, analysis);

    if (!validationResult.valid) {
      this.logValidationFailure(request, analysis, validationResult);

      // In development mode, log warning but allow request to proceed
      if (config.developmentMode && !config.strict) {
        this.logger.warn(
          `Content-Type validation failed but allowing in development mode: ${validationResult.error}`,
          {
            endpoint: analysis.endpoint,
            method: analysis.method,
            receivedContentType: request.headers['content-type'],
            expectedTypes: analysis.expectedContentTypes,
          },
        );
        return next.handle();
      }

      // Throw validation exception
      if (!validationResult.exception) {
        throw new Error('Validation failed but no exception was provided');
      }
      throw validationResult.exception;
    }

    this.logValidationSuccess(request, analysis);
    return next.handle();
  }

  /**
   * Gets the current configuration for content-type validation
   * Loads from ConfigService and caches the result for performance
   */
  private getConfiguration(): ContentTypeValidationConfig {
    if (this.cachedConfig) {
      return this.cachedConfig;
    }

    const securityConfig = this.configService.get('security', { infer: true });

    if (!securityConfig || !securityConfig.contentTypeValidation) {
      // Fallback to default configuration if not available
      this.cachedConfig = {
        strict: process.env.NODE_ENV === 'production',
        allowedTypes: ['application/json', 'multipart/form-data'],
        exemptPaths: [
          '/health',
          '/health/live',
          '/health/ready',
          '/health/detailed',
          '/metrics',
          '/docs',
          '/favicon.ico',
        ],
        developmentMode: process.env.NODE_ENV === 'development',
      };
    } else {
      this.cachedConfig = {
        strict: securityConfig.contentTypeValidation.strict,
        allowedTypes: securityConfig.contentTypeValidation.allowedTypes,
        exemptPaths: securityConfig.contentTypeValidation.exemptPaths,
        developmentMode: securityConfig.contentTypeValidation.developmentMode,
      };
    }

    return this.cachedConfig;
  }

  /**
   * Analyses the incoming request to determine validation requirements
   */
  private analyseEndpoint(
    request: Request,
    config: ContentTypeValidationConfig,
  ): EndpointAnalysis {
    const method = request.method.toUpperCase();
    const path = request.url || '/';

    // Check if this is an exempt path
    const isExemptPath = config.exemptPaths.some(exemptPath =>
      path.startsWith(exemptPath),
    );

    // Check if this is a file upload endpoint
    const isFileUploadEndpoint = this.fileUploadPatterns.some(pattern =>
      pattern.test(path),
    );

    // Determine expected content types
    let expectedContentTypes: string[] = [];
    if (isFileUploadEndpoint) {
      expectedContentTypes = ['multipart/form-data'];
    } else if (this.requiresJsonContentType(method, path)) {
      expectedContentTypes = ['application/json'];
    }

    // Determine if validation is required
    const requiresValidation =
      !isExemptPath &&
      expectedContentTypes.length > 0 &&
      this.hasRequestBody(method);

    return {
      requiresValidation,
      expectedContentTypes,
      isFileUploadEndpoint,
      isExemptPath,
      endpoint: path,
      method,
    };
  }

  /**
   * Validates the Content-Type header against expected types
   */
  private validateContentType(
    request: Request,
    analysis: EndpointAnalysis,
  ): ValidationResult {
    const contentType = request.headers['content-type'];

    // Check for missing Content-Type header
    if (!contentType) {
      return {
        valid: false,
        error: 'Missing Content-Type header',
        exception: InvalidContentTypeException.missingContentType(
          analysis.endpoint,
          analysis.method,
        ),
      };
    }

    // Extract the main content type (ignore charset and other parameters)
    const mainContentType =
      contentType.split(';')[0]?.trim().toLowerCase() || contentType;

    // Check if the content type is in the expected list
    const isValidContentType = analysis.expectedContentTypes.some(
      expectedType => mainContentType === expectedType.toLowerCase(),
    );

    if (!isValidContentType) {
      let exception: InvalidContentTypeException;

      if (analysis.isFileUploadEndpoint) {
        exception = InvalidContentTypeException.wrongContentTypeForFileUpload(
          contentType,
          analysis.endpoint,
          analysis.method,
        );
      } else {
        exception = InvalidContentTypeException.wrongContentTypeForJson(
          contentType,
          analysis.endpoint,
          analysis.method,
        );
      }

      return {
        valid: false,
        error: `Invalid Content-Type: ${contentType}`,
        exception,
      };
    }

    return { valid: true };
  }

  /**
   * Determines if an endpoint requires JSON content type
   */
  private requiresJsonContentType(method: string, path: string): boolean {
    // Only validate content-type for methods that typically send data
    const methodsWithBody = ['POST', 'PUT', 'PATCH'];
    if (!methodsWithBody.includes(method)) {
      return false;
    }

    // Skip file upload endpoints (they use multipart/form-data)
    if (this.fileUploadPatterns.some(pattern => pattern.test(path))) {
      return false;
    }

    return true;
  }

  /**
   * Determines if the HTTP method typically has a request body
   */
  private hasRequestBody(method: string): boolean {
    const methodsWithBody = ['POST', 'PUT', 'PATCH'];
    return methodsWithBody.includes(method);
  }

  /**
   * Logs successful validation
   */
  private logValidationSuccess(
    request: Request,
    analysis: EndpointAnalysis,
  ): void {
    this.logger.debug('Content-Type validation passed', {
      endpoint: analysis.endpoint,
      method: analysis.method,
      contentType: request.headers['content-type'],
      expectedTypes: analysis.expectedContentTypes,
      requestId: request.headers['x-request-id'],
    });
  }

  /**
   * Logs validation failure
   */
  private logValidationFailure(
    request: Request,
    analysis: EndpointAnalysis,
    validationResult: ValidationResult,
  ): void {
    this.logger.warn('Content-Type validation failed', {
      endpoint: analysis.endpoint,
      method: analysis.method,
      receivedContentType: request.headers['content-type'],
      expectedTypes: analysis.expectedContentTypes,
      error: validationResult.error,
      requestId: request.headers['x-request-id'],
      userAgent: request.headers['user-agent'],
    });
  }

  /**
   * Logs when validation is skipped
   */
  private logValidationSkipped(analysis: EndpointAnalysis): void {
    this.logger.debug('Content-Type validation skipped', {
      endpoint: analysis.endpoint,
      method: analysis.method,
      reason: analysis.isExemptPath
        ? 'exempt path'
        : 'no validation required for method',
    });
  }
}

/**
 * Interface for validation result
 */
interface ValidationResult {
  valid: boolean;
  error?: string;
  exception?: InvalidContentTypeException;
}
