import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpStatus,
  Logger,
  Inject,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import type { ErrorResponse } from './http-exception.filter';
import { SentryService } from '../services/sentry.service';
import type { Configuration } from '@config';

/**
 * Interface for JSON parsing errors with position information
 */
interface JsonSyntaxError extends SyntaxError {
  body?: string;
  status?: number;
  statusCode?: number;
  type?: string;
}

/**
 * Interface for client detection result
 */
interface ClientInfo {
  type: 'curl' | 'postman' | 'browser' | 'mobile' | 'api-client' | 'unknown';
  name: string;
  version?: string;
  isShellBased: boolean;
}

/**
 * Interface for enhanced error details in development mode
 */
interface EnhancedErrorDetails {
  originalMessage: string;
  position?: number;
  suggestion: string;
  requestBodyLength?: number;
  contentType?: string;
  clientInfo?: ClientInfo;
  bodyPreview?: string;
  jsonValidatorLinks?: string[];
  shellExamples?: Record<string, string>;
  securityWarnings?: string[];
  payloadAnalysis?: PayloadSecurityAnalysis;
}

/**
 * Interface for payload security analysis
 */
interface PayloadSecurityAnalysis {
  suspiciousPatterns: string[];
  payloadSizeCategory: 'small' | 'medium' | 'large' | 'excessive';
  encodingIssues: string[];
  potentialAttackVectors: string[];
  sanitisationApplied: boolean;
}

/**
 * Interface for performance monitoring metrics
 */
interface PerformanceMetrics {
  processingTimeMs: number;
  analysisTimeMs: number;
  payloadSizeBytes: number;
  clientDetectionTimeMs: number;
  sanitisationTimeMs: number;
  totalErrorHandlingTimeMs: number;
}

/**
 * Interface for error pattern tracking
 */
interface ErrorPatternMetrics {
  errorType: string;
  clientType: string;
  payloadSize: string;
  hasSecurityConcerns: boolean;
  timestamp: string;
  processingTime: number;
}

/**
 * Type guard to check if error is a JSON parsing SyntaxError
 */
function isJsonParsingError(error: unknown): error is JsonSyntaxError {
  return (
    error instanceof SyntaxError &&
    (error.message.toLowerCase().includes('json') ||
      error.message.toLowerCase().includes('parse') ||
      error.message.toLowerCase().includes('unexpected') ||
      error.message.toLowerCase().includes('position') ||
      (error as JsonSyntaxError).type === 'entity.parse.failed' ||
      (error as JsonSyntaxError).statusCode === 400)
  );
}

/**
 * Detects client type and capabilities from User-Agent header
 *
 * @param userAgent - The User-Agent header value
 * @returns Client information including type and shell-based detection
 */
function detectClientInfo(userAgent?: string): ClientInfo {
  if (!userAgent) {
    return { type: 'unknown', name: 'Unknown Client', isShellBased: false };
  }

  const ua = userAgent.toLowerCase();

  // Curl detection (most common shell-based client)
  if (ua.includes('curl')) {
    const versionMatch = userAgent.match(/curl\/([0-9.]+)/i);
    return {
      type: 'curl',
      name: 'curl',
      version: versionMatch?.[1],
      isShellBased: true,
    };
  }

  // Postman detection
  if (ua.includes('postman')) {
    return { type: 'postman', name: 'Postman', isShellBased: false };
  }

  // HTTPie detection (another popular shell-based client)
  if (ua.includes('httpie')) {
    const versionMatch = userAgent.match(/httpie\/([0-9.]+)/i);
    return {
      type: 'api-client',
      name: 'HTTPie',
      version: versionMatch?.[1],
      isShellBased: true,
    };
  }

  // wget detection
  if (ua.includes('wget')) {
    return {
      type: 'api-client',
      name: 'wget',
      isShellBased: true,
    };
  }

  // Browser detection
  if (
    ua.includes('mozilla') ||
    ua.includes('chrome') ||
    ua.includes('firefox') ||
    ua.includes('safari')
  ) {
    return { type: 'browser', name: 'Browser', isShellBased: false };
  }

  // Mobile detection
  if (
    ua.includes('mobile') ||
    ua.includes('android') ||
    ua.includes('iphone')
  ) {
    return { type: 'mobile', name: 'Mobile App', isShellBased: false };
  }

  // Other API clients
  if (ua.includes('insomnia') || ua.includes('rest') || ua.includes('api')) {
    return { type: 'api-client', name: 'API Client', isShellBased: false };
  }

  return { type: 'unknown', name: 'Unknown Client', isShellBased: false };
}

/**
 * JSON Parsing Exception Filter
 *
 * Specifically handles JSON parsing errors that occur when Express
 * attempts to parse malformed JSON request bodies. These errors
 * typically manifest as SyntaxError instances thrown by JSON.parse().
 *
 * Features:
 * - Converts SyntaxError to structured 400 Bad Request responses
 * - Provides developer-friendly error messages with position information
 * - Maintains consistency with existing error response format
 * - Includes detailed debugging information in development environment
 * - Integrates with existing logging and monitoring infrastructure
 *
 * Common scenarios handled:
 * - Unescaped special characters in JSON strings
 * - Missing quotes around property names
 * - Trailing commas in JSON objects/arrays
 * - Malformed escape sequences
 * - Incomplete JSON structures
 * - Invalid Unicode sequences
 */
@Catch(SyntaxError)
export class JsonParsingExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(JsonParsingExceptionFilter.name);
  private readonly performanceLogger = new Logger(
    `${JsonParsingExceptionFilter.name}:Performance`,
  );
  private readonly isDevelopment: boolean;

  // In-memory metrics for performance tracking (in production, consider using Redis or external metrics service)
  private readonly errorPatternMetrics: ErrorPatternMetrics[] = [];
  private readonly maxMetricsHistory = 1000; // Keep last 1000 error records

  constructor(
    @Optional()
    @Inject(ConfigService)
    private readonly configService?: ConfigService<Configuration>,
    @Optional()
    @Inject(SentryService)
    private readonly sentryService?: SentryService,
  ) {
    // Check environment - defaults to false (production behaviour) if ConfigService is not available
    this.isDevelopment =
      this.configService?.get('app.environment', { infer: true }) ===
      'development';
  }

  /**
   * Catches JSON parsing syntax errors and converts them to structured responses
   *
   * @param exception - The SyntaxError thrown during JSON parsing
   * @param host - NestJS ArgumentsHost for accessing request/response objects
   */
  catch(exception: SyntaxError, host: ArgumentsHost): void {
    const startTime = process.hrtime.bigint();
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // Only handle JSON parsing errors, let other SyntaxErrors pass through
    if (!isJsonParsingError(exception)) {
      // Re-throw to allow other exception filters to handle non-JSON SyntaxErrors
      throw exception;
    }

    const statusCode = HttpStatus.BAD_REQUEST;
    const performanceMetrics: PerformanceMetrics = {
      processingTimeMs: 0,
      analysisTimeMs: 0,
      payloadSizeBytes: 0,
      clientDetectionTimeMs: 0,
      sanitisationTimeMs: 0,
      totalErrorHandlingTimeMs: 0,
    };

    // Extract position information from error message if available
    const positionMatch = exception.message.match(/position (\d+)/i);
    const position = positionMatch?.[1]
      ? parseInt(positionMatch[1], 10)
      : undefined;

    // Create user-friendly error message
    const userMessage = this.createUserFriendlyMessage(exception.message);

    const errorResponse: ErrorResponse = {
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message: userMessage,
      error: 'JSON Parsing Error',
      requestId: request.headers['x-request-id'] as string,
    };

    let clientInfo: ClientInfo = {
      type: 'unknown',
      name: 'Unknown Client',
      isShellBased: false,
    };
    let payloadAnalysis: PayloadSecurityAnalysis = {
      suspiciousPatterns: [],
      payloadSizeCategory: 'small',
      encodingIssues: [],
      potentialAttackVectors: [],
      sanitisationApplied: false,
    };

    // Add detailed debugging information in development
    if (this.isDevelopment) {
      const clientDetectionStart = process.hrtime.bigint();
      clientInfo = detectClientInfo(request.headers['user-agent'] as string);
      performanceMetrics.clientDetectionTimeMs =
        Number(process.hrtime.bigint() - clientDetectionStart) / 1_000_000;

      // Perform security analysis on the payload
      const analysisStart = process.hrtime.bigint();
      payloadAnalysis = this.analysePayloadSecurity(request);
      const securityWarnings = this.generateSecurityWarnings(
        payloadAnalysis,
        clientInfo,
      );
      performanceMetrics.analysisTimeMs =
        Number(process.hrtime.bigint() - analysisStart) / 1_000_000;

      // Track payload size for performance metrics
      performanceMetrics.payloadSizeBytes =
        this.getRequestBodyLength(request) || 0;

      const sanitisationStart = process.hrtime.bigint();
      const bodyPreview = this.getRequestBodyPreview(request, exception);
      performanceMetrics.sanitisationTimeMs =
        Number(process.hrtime.bigint() - sanitisationStart) / 1_000_000;

      const enhancedDetails: EnhancedErrorDetails = {
        originalMessage: exception.message,
        position,
        suggestion: this.getEnhancedSuggestionForError(
          exception.message,
          clientInfo,
        ),
        requestBodyLength: this.getRequestBodyLength(request),
        contentType: request.headers['content-type'],
        clientInfo,
        bodyPreview,
        jsonValidatorLinks: [
          'https://jsonlint.com/',
          'https://jsonformatter.curiousconcept.com/',
          'https://codebeautify.org/jsonvalidator',
        ],
        securityWarnings:
          securityWarnings.length > 0 ? securityWarnings : undefined,
        payloadAnalysis:
          payloadAnalysis.suspiciousPatterns.length > 0 ||
          payloadAnalysis.payloadSizeCategory !== 'small' ||
          payloadAnalysis.encodingIssues.length > 0
            ? payloadAnalysis
            : undefined,
      };

      // Add shell-specific examples for shell-based clients
      if (clientInfo.isShellBased) {
        enhancedDetails.shellExamples = this.getShellExamples(clientInfo.type);
      }

      errorResponse.details = enhancedDetails;
    }

    // Calculate total processing time
    performanceMetrics.totalErrorHandlingTimeMs =
      Number(process.hrtime.bigint() - startTime) / 1_000_000;

    // Track error patterns for performance monitoring
    this.trackErrorPattern(
      exception,
      clientInfo,
      payloadAnalysis,
      performanceMetrics,
    );

    // Log the error for monitoring and debugging with performance metrics
    this.logJsonParsingError(
      exception,
      request,
      errorResponse,
      performanceMetrics,
    );

    response.status(statusCode).json(errorResponse);
  }

  /**
   * Creates a user-friendly error message from the technical JSON parsing error
   *
   * @param originalMessage - The original SyntaxError message
   * @returns A more understandable error message for API consumers
   */
  private createUserFriendlyMessage(originalMessage: string): string {
    const message = originalMessage.toLowerCase();

    // Common JSON parsing error patterns and their user-friendly messages
    if (message.includes('unexpected token')) {
      return 'Invalid JSON format: unexpected character found in request body';
    }

    if (message.includes('unexpected end')) {
      return 'Invalid JSON format: request body appears to be incomplete';
    }

    if (message.includes('escaped character') || message.includes('escape')) {
      return 'Invalid JSON format: special characters must be properly escaped';
    }

    if (message.includes('property name') || message.includes('identifier')) {
      return 'Invalid JSON format: property names must be enclosed in double quotes';
    }

    if (message.includes('trailing comma')) {
      return 'Invalid JSON format: trailing commas are not allowed in JSON';
    }

    if (message.includes('duplicate') || message.includes('duplicate key')) {
      return 'Invalid JSON format: duplicate property names are not allowed';
    }

    // Generic fallback message
    return 'Invalid JSON format in request body';
  }

  /**
   * Provides enhanced suggestions for common JSON parsing errors based on client type
   *
   * @param originalMessage - The original SyntaxError message
   * @param clientInfo - Information about the client making the request
   * @returns An enhanced suggestion to help developers fix the issue
   */
  private getEnhancedSuggestionForError(
    originalMessage: string,
    clientInfo: ClientInfo,
  ): string {
    const message = originalMessage.toLowerCase();
    let baseSuggestion = '';

    if (message.includes('escaped character') || message.includes('escape')) {
      baseSuggestion =
        'Special characters like quotes, backslashes, and control characters must be properly escaped (e.g., \\" for quotes, \\\\ for backslashes)';
    } else if (message.includes('unexpected token')) {
      baseSuggestion =
        'Check for missing quotes around strings, extra commas, or invalid characters';
    } else if (message.includes('unexpected end')) {
      baseSuggestion =
        'Ensure all opening braces { and brackets [ have corresponding closing braces } and brackets ]';
    } else if (message.includes('property name')) {
      baseSuggestion =
        'Property names in JSON must be enclosed in double quotes (not single quotes)';
    } else if (message.includes('trailing comma')) {
      baseSuggestion =
        'Remove any trailing commas after the last property in objects or last element in arrays';
    } else {
      baseSuggestion =
        'Validate your JSON syntax using a JSON validator or formatter';
    }

    // Add client-specific guidance
    if (clientInfo.isShellBased) {
      if (clientInfo.type === 'curl') {
        baseSuggestion +=
          ' When using curl, consider using $(node -e "console.log(JSON.stringify({...}))") to generate properly escaped JSON, or use the -d @filename option with a JSON file.';
      } else {
        baseSuggestion +=
          ' When using shell-based tools, ensure your shell properly escapes special characters, or use a JSON file as input.';
      }
    } else if (clientInfo.type === 'postman') {
      baseSuggestion +=
        ' In Postman, use the raw JSON option and ensure proper JSON formatting.';
    }

    return baseSuggestion;
  }

  /**
   * Legacy method for backward compatibility
   */
  private getSuggestionForError(originalMessage: string): string {
    // Use the enhanced version with unknown client info for backward compatibility
    return this.getEnhancedSuggestionForError(originalMessage, {
      type: 'unknown',
      name: 'Unknown Client',
      isShellBased: false,
    });
  }

  /**
   * Safely extracts request body length for debugging purposes
   *
   * @param request - Express request object
   * @returns The content length if available, otherwise undefined
   */
  private getRequestBodyLength(request: Request): number | undefined {
    const contentLength = request.headers['content-length'];
    return contentLength ? parseInt(contentLength, 10) : undefined;
  }

  /**
   * Safely creates a preview of the malformed request body for debugging
   *
   * @param request - Express request object
   * @param exception - The JSON parsing exception
   * @returns A safe preview of the request body, truncated and sanitised
   */
  private getRequestBodyPreview(
    request: Request,
    _exception: SyntaxError,
  ): string | undefined {
    try {
      // Extract raw body if available (this requires raw body capture middleware)
      const { rawBody } = request as unknown as { rawBody?: Buffer | string };
      if (!rawBody) {
        return 'Request body not available (enable raw body capture for debugging)';
      }

      // Convert to string safely
      const bodyString = Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : String(rawBody);

      // Apply enhanced security sanitisation
      const sanitised = this.sanitiseRequestBodyForLogging(bodyString);

      // Truncate for safety and readability (max 200 characters)
      const maxLength = 200;
      const truncated =
        sanitised.length > maxLength
          ? `${sanitised.substring(0, maxLength)}...`
          : sanitised;

      return truncated;
    } catch {
      return 'Unable to safely preview request body';
    }
  }

  /**
   * Enhanced security sanitisation for request body logging
   *
   * @param bodyString - Raw request body string
   * @returns Sanitised string safe for logging
   */
  private sanitiseRequestBodyForLogging(bodyString: string): string {
    let sanitised = bodyString;

    // Enhanced sensitive data patterns with more comprehensive coverage
    const sensitivePatterns = [
      // Credit card numbers (various formats)
      {
        pattern: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
        replacement: '[CARD-REDACTED]',
      },
      { pattern: /\b\d{13,19}\b/g, replacement: '[CARD-REDACTED]' },

      // Email addresses
      {
        pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
        replacement: '[EMAIL-REDACTED]',
      },

      // Common sensitive field patterns (case-insensitive)
      {
        pattern: /"password"\s*:\s*"[^"]*"/gi,
        replacement: '"password":"[REDACTED]"',
      },
      {
        pattern: /"token"\s*:\s*"[^"]*"/gi,
        replacement: '"token":"[REDACTED]"',
      },
      {
        pattern: /"secret"\s*:\s*"[^"]*"/gi,
        replacement: '"secret":"[REDACTED]"',
      },
      { pattern: /"key"\s*:\s*"[^"]*"/gi, replacement: '"key":"[REDACTED]"' },
      {
        pattern: /"authorization"\s*:\s*"[^"]*"/gi,
        replacement: '"authorization":"[REDACTED]"',
      },
      { pattern: /"auth"\s*:\s*"[^"]*"/gi, replacement: '"auth":"[REDACTED]"' },
      {
        pattern: /"apikey"\s*:\s*"[^"]*"/gi,
        replacement: '"apikey":"[REDACTED]"',
      },
      {
        pattern: /"api_key"\s*:\s*"[^"]*"/gi,
        replacement: '"api_key":"[REDACTED]"',
      },

      // Social security numbers and similar patterns
      { pattern: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[SSN-REDACTED]' },
      { pattern: /\b\d{9}\b/g, replacement: '[ID-REDACTED]' },

      // JWT tokens and similar base64 encoded strings
      {
        pattern: /Bearer\s+[A-Za-z0-9._-]+/g,
        replacement: 'Bearer [TOKEN-REDACTED]',
      },
      {
        pattern: /[A-Za-z0-9+/]{40,}={0,2}/g,
        replacement: '[ENCODED-DATA-REDACTED]',
      },

      // Phone numbers
      {
        pattern:
          /\b\+?1?[-.\s]?\(?[0-9]{3}\)?[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}\b/g,
        replacement: '[PHONE-REDACTED]',
      },

      // IP addresses (for privacy)
      { pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, replacement: '[IP-REDACTED]' },

      // URLs with potentially sensitive information
      { pattern: /https?:\/\/[^\s"']+/g, replacement: '[URL-REDACTED]' },
    ];

    // Apply all sanitisation patterns
    sensitivePatterns.forEach(({ pattern, replacement }) => {
      sanitised = sanitised.replace(pattern, replacement);
    });

    return sanitised;
  }

  /**
   * Analyses payload for potential security threats and suspicious patterns
   *
   * @param request - Express request object
   * @returns Security analysis results
   */
  private analysePayloadSecurity(request: Request): PayloadSecurityAnalysis {
    const analysis: PayloadSecurityAnalysis = {
      suspiciousPatterns: [],
      payloadSizeCategory: 'small',
      encodingIssues: [],
      potentialAttackVectors: [],
      sanitisationApplied: false,
    };

    try {
      const { rawBody } = request as unknown as { rawBody?: Buffer | string };
      if (!rawBody) {
        return analysis;
      }

      const bodyString = Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : String(rawBody);

      // Analyse payload size
      const bodyLength = bodyString.length;
      if (bodyLength < 1000) {
        analysis.payloadSizeCategory = 'small';
      } else if (bodyLength < 10000) {
        analysis.payloadSizeCategory = 'medium';
      } else if (bodyLength < 100000) {
        analysis.payloadSizeCategory = 'large';
      } else {
        analysis.payloadSizeCategory = 'excessive';
      }

      // Check for suspicious patterns that might indicate attacks
      const suspiciousPatterns = [
        { name: 'Script injection attempt', pattern: /<script[^>]*>/i },
        {
          name: 'SQL injection pattern',
          pattern: /(union|select|insert|delete|drop|exec|execute)\s+/i,
        },
        { name: 'Command injection pattern', pattern: /[;&|`$()]/g },
        { name: 'Path traversal attempt', pattern: /\.\.[/\\]/g },
        {
          name: 'XSS attempt',
          pattern: /(javascript:|data:text\/html|on\w+\s*=)/i,
        },
        { name: 'XML external entity', pattern: /(<!entity|<!doctype)/i },
        { name: 'Excessive nesting', pattern: /(\{[^}]*){10,}/ },
        { name: 'Repeated character pattern', pattern: /(.)\1{50,}/ },
        { name: 'Unicode homograph', pattern: /[а-я]/i }, // Cyrillic characters that look like Latin
      ];

      suspiciousPatterns.forEach(({ name, pattern }) => {
        if (pattern.test(bodyString)) {
          analysis.suspiciousPatterns.push(name);
        }
      });

      // Check for encoding issues
      if (bodyString.includes('\uFFFD')) {
        analysis.encodingIssues.push('Invalid UTF-8 sequences detected');
      }

      // Detect potential attack vectors based on content
      if (bodyString.length > 50000) {
        analysis.potentialAttackVectors.push('Potential DoS via large payload');
      }

      if (analysis.suspiciousPatterns.length > 0) {
        analysis.potentialAttackVectors.push('Malicious content detected');
      }

      const deepNestingCount = (bodyString.match(/\{/g) || []).length;
      if (deepNestingCount > 50) {
        analysis.potentialAttackVectors.push('Potential DoS via deep nesting');
      }

      // Mark sanitisation as applied
      analysis.sanitisationApplied = true;

      return analysis;
    } catch {
      return analysis;
    }
  }

  /**
   * Generates security warnings based on payload analysis
   *
   * @param analysis - Payload security analysis results
   * @param clientInfo - Client information for context
   * @returns Array of security warning messages
   */
  private generateSecurityWarnings(
    analysis: PayloadSecurityAnalysis,
    clientInfo: ClientInfo,
  ): string[] {
    const warnings: string[] = [];

    // Payload size warnings
    if (analysis.payloadSizeCategory === 'excessive') {
      warnings.push('Payload size is excessive and may indicate a DoS attempt');
    } else if (analysis.payloadSizeCategory === 'large') {
      warnings.push(
        'Large payload detected - consider implementing size limits',
      );
    }

    // Suspicious pattern warnings
    if (analysis.suspiciousPatterns.length > 0) {
      warnings.push(
        `Suspicious patterns detected: ${analysis.suspiciousPatterns.join(', ')}`,
      );
    }

    // Attack vector warnings
    if (analysis.potentialAttackVectors.length > 0) {
      warnings.push(
        `Potential security threats: ${analysis.potentialAttackVectors.join(', ')}`,
      );
    }

    // Encoding issue warnings
    if (analysis.encodingIssues.length > 0) {
      warnings.push(
        `Encoding issues detected: ${analysis.encodingIssues.join(', ')}`,
      );
    }

    // Client-specific warnings
    if (
      clientInfo.isShellBased &&
      analysis.suspiciousPatterns.includes('Command injection pattern')
    ) {
      warnings.push(
        'Shell-based client with command injection patterns - verify command construction',
      );
    }

    return warnings;
  }

  /**
   * Provides shell-specific examples for proper JSON formatting
   *
   * @param clientType - The type of shell-based client
   * @returns A record of shell examples for proper JSON handling
   */
  private getShellExamples(
    clientType: ClientInfo['type'],
  ): Record<string, string> {
    const baseExamples = {
      'Using JSON.stringify (Recommended)': `JSON_DATA=$(node -e "console.log(JSON.stringify({email: 'user@example.com', password: 'SecurePass123!'}))") && curl -d "$JSON_DATA" -H "Content-Type: application/json" http://localhost:3000/api/auth/login`,
      'Using JSON file': `echo '{"email":"user@example.com","password":"SecurePass123!"}' > data.json && curl -d @data.json -H "Content-Type: application/json" http://localhost:3000/api/auth/login`,
      'Using heredoc': `curl -d "$(cat <<'EOF'\n{"email":"user@example.com","password":"SecurePass123!"}\nEOF\n)" -H "Content-Type: application/json" http://localhost:3000/api/auth/login`,
    };

    if (clientType === 'curl') {
      return {
        ...baseExamples,
        'Proper quote escaping': `curl -d '{"email":"user@example.com","password":"SecurePass123!"}' -H "Content-Type: application/json" http://localhost:3000/api/auth/login`,
        'Using --data-raw flag': `curl --data-raw '{"email":"user@example.com","password":"SecurePass123!"}' -H "Content-Type: application/json" http://localhost:3000/api/auth/login`,
      };
    }

    return baseExamples;
  }

  /**
   * Tracks error patterns for performance monitoring and analysis
   *
   * @param exception - The original SyntaxError
   * @param clientInfo - Client information
   * @param payloadAnalysis - Security analysis results
   * @param performanceMetrics - Performance timing data
   */
  private trackErrorPattern(
    exception: SyntaxError,
    clientInfo: ClientInfo,
    payloadAnalysis: PayloadSecurityAnalysis,
    performanceMetrics: PerformanceMetrics,
  ): void {
    try {
      const errorPattern: ErrorPatternMetrics = {
        errorType: exception.message.toLowerCase().includes('unexpected')
          ? 'unexpected_token'
          : exception.message.toLowerCase().includes('escaped')
            ? 'escaped_character'
            : exception.message.toLowerCase().includes('position')
              ? 'position_error'
              : 'other',
        clientType: clientInfo.type,
        payloadSize: payloadAnalysis.payloadSizeCategory,
        hasSecurityConcerns:
          payloadAnalysis.suspiciousPatterns.length > 0 ||
          payloadAnalysis.potentialAttackVectors.length > 0,
        timestamp: new Date().toISOString(),
        processingTime: performanceMetrics.totalErrorHandlingTimeMs,
      };

      // Add to metrics history (circular buffer)
      this.errorPatternMetrics.push(errorPattern);
      if (this.errorPatternMetrics.length > this.maxMetricsHistory) {
        this.errorPatternMetrics.shift();
      }

      // Log performance metrics if processing took longer than threshold
      const performanceThreshold = 100; // 100ms
      if (performanceMetrics.totalErrorHandlingTimeMs > performanceThreshold) {
        this.performanceLogger.warn(
          'Slow JSON parsing error processing detected',
          {
            processingTime: performanceMetrics.totalErrorHandlingTimeMs,
            analysisTime: performanceMetrics.analysisTimeMs,
            sanitisationTime: performanceMetrics.sanitisationTimeMs,
            payloadSize: performanceMetrics.payloadSizeBytes,
            clientType: clientInfo.type,
            errorType: errorPattern.errorType,
          },
        );
      }

      // Log aggregated metrics every 50 errors (for trend analysis)
      if (this.errorPatternMetrics.length % 50 === 0) {
        this.logAggregatedMetrics();
      }
    } catch (error) {
      // Don't let performance tracking break error handling
      this.logger.debug('Failed to track error pattern', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Logs aggregated performance metrics for trend analysis
   */
  private logAggregatedMetrics(): void {
    if (this.errorPatternMetrics.length === 0) {
      return;
    }

    const recentMetrics = this.errorPatternMetrics.slice(-50);
    const aggregated = {
      totalErrors: recentMetrics.length,
      averageProcessingTime:
        recentMetrics.reduce((sum, m) => sum + m.processingTime, 0) /
        recentMetrics.length,
      clientTypeDistribution: this.groupBy(recentMetrics, 'clientType'),
      errorTypeDistribution: this.groupBy(recentMetrics, 'errorType'),
      payloadSizeDistribution: this.groupBy(recentMetrics, 'payloadSize'),
      securityConcernRate:
        (recentMetrics.filter(m => m.hasSecurityConcerns).length /
          recentMetrics.length) *
        100,
    };

    this.performanceLogger.log(
      'JSON parsing error metrics summary',
      aggregated,
    );
  }

  /**
   * Groups array of objects by a specific property
   */
  private groupBy<T>(array: T[], key: keyof T): Record<string, number> {
    return array.reduce(
      (acc, item) => {
        const group = String(item[key]);
        acc[group] = (acc[group] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );
  }

  /**
   * Logs JSON parsing errors with appropriate detail level and monitoring integration
   *
   * @param exception - The original SyntaxError
   * @param request - Express request object
   * @param errorResponse - The structured error response being returned
   * @param performanceMetrics - Optional performance timing data
   */
  private logJsonParsingError(
    exception: SyntaxError,
    request: Request,
    errorResponse: ErrorResponse,
    performanceMetrics?: PerformanceMetrics,
  ): void {
    const { statusCode, message, path, method, requestId } = errorResponse;

    const messageText = Array.isArray(message) ? message.join('; ') : message;
    const logMessage = `JSON Parsing Error: ${method} ${path} - ${statusCode} - ${messageText}`;

    // Perform security analysis for logging context
    const payloadAnalysis = this.analysePayloadSecurity(request);
    const clientInfo = detectClientInfo(
      request.headers['user-agent'] as string,
    );
    const securityWarnings = this.generateSecurityWarnings(
      payloadAnalysis,
      clientInfo,
    );

    const context = {
      requestId,
      statusCode,
      path,
      method,
      userAgent: request.headers['user-agent'],
      ip: request.ip,
      contentType: request.headers['content-type'],
      contentLength: request.headers['content-length'],
      originalError: exception.message,
      securityAnalysis: {
        payloadSize: payloadAnalysis.payloadSizeCategory,
        suspiciousPatterns: payloadAnalysis.suspiciousPatterns,
        potentialThreats: payloadAnalysis.potentialAttackVectors,
        clientType: clientInfo.type,
        isShellBased: clientInfo.isShellBased,
        securityWarningsCount: securityWarnings.length,
      },
      ...(performanceMetrics && {
        performance: {
          totalProcessingTimeMs: performanceMetrics.totalErrorHandlingTimeMs,
          analysisTimeMs: performanceMetrics.analysisTimeMs,
          clientDetectionTimeMs: performanceMetrics.clientDetectionTimeMs,
          sanitisationTimeMs: performanceMetrics.sanitisationTimeMs,
          payloadSizeBytes: performanceMetrics.payloadSizeBytes,
        },
      }),
    };

    // Escalate log level for security concerns
    const hasSecurityConcerns =
      securityWarnings.length > 0 ||
      payloadAnalysis.potentialAttackVectors.length > 0 ||
      payloadAnalysis.payloadSizeCategory === 'excessive';

    if (hasSecurityConcerns) {
      this.logger.error(`${logMessage} [SECURITY CONCERN]`, context);
    } else {
      // JSON parsing errors are client errors (400), so log as warning not error
      this.logger.warn(logMessage, context);
    }

    // Send to Sentry for monitoring (helps track problematic API clients)
    if (this.sentryService) {
      const sentryLevel = hasSecurityConcerns ? 'error' : 'warning';

      this.sentryService.captureException(exception, {
        ...context,
        level: sentryLevel,
        tags: {
          errorType: 'json_parsing',
          httpStatus: statusCode,
          clientType: clientInfo.type,
          payloadSize: payloadAnalysis.payloadSizeCategory,
          hasSecurityConcerns: hasSecurityConcerns.toString(),
          suspiciousPatternCount:
            payloadAnalysis.suspiciousPatterns.length.toString(),
        },
        extra: {
          errorResponse,
          suggestion: this.getSuggestionForError(exception.message),
          securityAnalysis: payloadAnalysis,
          securityWarnings,
          clientInfo,
        },
        request: {
          method: request.method,
          url: request.url,
          headers: this.sanitiseHeaders(request.headers),
          query: request.query,
          // Don't log request body as it's malformed and could be large
        },
        fingerprint: hasSecurityConcerns
          ? [
              'json-parsing-security-concern',
              clientInfo.type,
              payloadAnalysis.payloadSizeCategory,
            ]
          : ['json-parsing-error', clientInfo.type],
      });
    }

    // In development, provide additional debugging information
    if (this.isDevelopment) {
      this.logger.debug('JSON Parsing Error Details', {
        originalMessage: exception.message,
        stack: exception.stack?.split('\n').slice(0, 5), // Limit stack trace
        suggestion: this.getSuggestionForError(exception.message),
        securityWarnings,
        payloadAnalysis,
        ...context,
      });
    }
  }

  /**
   * Sanitises request headers to remove sensitive information before logging
   *
   * @param headers - Raw request headers
   * @returns Sanitised headers safe for logging
   */
  private sanitiseHeaders(
    headers: Record<string, unknown>,
  ): Record<string, unknown> {
    const sanitised = { ...headers };

    // Remove potentially sensitive headers
    const sensitiveHeaders = [
      'authorization',
      'cookie',
      'set-cookie',
      'x-api-key',
      'x-auth-token',
    ];

    sensitiveHeaders.forEach(header => {
      if (sanitised[header]) {
        sanitised[header] = '[REDACTED]';
      }
    });

    return sanitised;
  }
}
