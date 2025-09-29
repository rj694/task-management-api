/**
 * Enhanced Error Response Interfaces
 *
 * Provides standardised error response formats with comprehensive
 * classification, context, and debugging information.
 */

import type { ErrorResponse } from '../filters/http-exception.filter';

/**
 * Error severity levels for classification and alerting
 */
export enum ErrorSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

/**
 * Error categories for systematic classification
 */
export enum ErrorCategory {
  VALIDATION = 'validation',
  AUTHENTICATION = 'authentication',
  AUTHORIZATION = 'authorization',
  BUSINESS_LOGIC = 'business_logic',
  DATABASE = 'database',
  EXTERNAL_SERVICE = 'external_service',
  SYSTEM = 'system',
  SECURITY = 'security',
  RATE_LIMIT = 'rate_limit',
  NOT_FOUND = 'not_found',
}

/**
 * Error codes for specific error identification
 */
export enum ErrorCode {
  // Validation errors (1000-1099)
  VALIDATION_FAILED = 'E1001',
  REQUIRED_FIELD_MISSING = 'E1002',
  INVALID_FORMAT = 'E1003',
  VALUE_OUT_OF_RANGE = 'E1004',

  // Authentication errors (1100-1199)
  INVALID_CREDENTIALS = 'E1101',
  TOKEN_EXPIRED = 'E1102',
  TOKEN_INVALID = 'E1103',
  AUTHENTICATION_REQUIRED = 'E1104',

  // Authorisation errors (1200-1299)
  ACCESS_DENIED = 'E1201',
  INSUFFICIENT_PERMISSIONS = 'E1202',
  RESOURCE_FORBIDDEN = 'E1203',

  // Business logic errors (1300-1399)
  BUSINESS_RULE_VIOLATION = 'E1301',
  INVALID_OPERATION = 'E1302',
  PRECONDITION_FAILED = 'E1303',
  CONFLICT = 'E1304',

  // Database errors (1400-1499)
  DATABASE_CONNECTION_FAILED = 'E1401',
  RECORD_NOT_FOUND = 'E1402',
  UNIQUE_CONSTRAINT_VIOLATION = 'E1403',
  FOREIGN_KEY_VIOLATION = 'E1404',
  DATABASE_TIMEOUT = 'E1405',

  // External service errors (1500-1599)
  SERVICE_UNAVAILABLE = 'E1501',
  EXTERNAL_API_ERROR = 'E1502',
  TIMEOUT = 'E1503',
  SERVICE_DEGRADED = 'E1504',

  // System errors (1600-1699)
  INTERNAL_SERVER_ERROR = 'E1601',
  CONFIGURATION_ERROR = 'E1602',
  RESOURCE_EXHAUSTED = 'E1603',
  SYSTEM_OVERLOAD = 'E1604',

  // Security errors (1700-1799)
  SECURITY_VIOLATION = 'E1701',
  SUSPICIOUS_ACTIVITY = 'E1702',
  MALICIOUS_INPUT = 'E1703',
  RATE_LIMIT_EXCEEDED = 'E1704',

  // Resource errors (1800-1899)
  NOT_FOUND = 'E1801',
  RESOURCE_LOCKED = 'E1802',
  RESOURCE_EXPIRED = 'E1803',
}

/**
 * Enhanced error context for debugging and monitoring
 */
export interface ErrorContext {
  /** Correlation ID for request tracking */
  correlationId: string;
  /** User ID if available */
  userId?: string;
  /** Request path that caused the error */
  path: string;
  /** HTTP method */
  method: string;
  /** IP address of the client */
  clientIp?: string;
  /** User agent string */
  userAgent?: string;
  /** Additional contextual data */
  metadata?: Record<string, unknown>;
  /** Performance timing data */
  timing?: {
    requestStartTime: number;
    errorTime: number;
    duration: number;
  };
}

/**
 * Error source information for debugging
 */
export interface ErrorSource {
  /** Module or service where error occurred */
  module?: string;
  /** Specific function or method */
  function?: string;
  /** Line number if available */
  line?: number;
  /** File path if available */
  file?: string;
  /** Stack trace (development only) */
  stack?: string[];
}

/**
 * Error recovery suggestions for clients
 */
export interface RecoveryAction {
  /** Type of recovery action */
  type: 'retry' | 'redirect' | 'refresh' | 'contact_support' | 'manual';
  /** Human-readable description */
  description: string;
  /** Retry delay in milliseconds (for retry type) */
  retryAfter?: number;
  /** URL for redirect (for redirect type) */
  url?: string;
  /** Additional parameters */
  parameters?: Record<string, unknown>;
}

/**
 * Enhanced error response extending the base ErrorResponse
 */
export interface EnhancedErrorResponse extends ErrorResponse {
  /** Unique error code for identification */
  code: ErrorCode;
  /** Error category for classification */
  category: ErrorCategory;
  /** Error severity level */
  severity: ErrorSeverity;
  /** Enhanced context information */
  context: ErrorContext;
  /** Error source information (development only) */
  source?: ErrorSource;
  /** Recovery actions for clients */
  recoveryActions?: RecoveryAction[];
  /** Related error IDs (for error chains) */
  relatedErrors?: string[];
  /** External service correlation IDs */
  externalCorrelationIds?: Record<string, string>;
}

/**
 * Error metrics data for monitoring
 */
export interface ErrorMetrics {
  /** Error occurrence count */
  count: number;
  /** First occurrence timestamp */
  firstOccurred: string;
  /** Last occurrence timestamp */
  lastOccurred: string;
  /** Average error rate per hour */
  averageRate: number;
  /** Associated user count */
  affectedUsers: number;
  /** Geographic distribution */
  regions?: Record<string, number>;
}

/**
 * Error classification result
 */
export interface ErrorClassification {
  /** Determined error code */
  code: ErrorCode;
  /** Error category */
  category: ErrorCategory;
  /** Severity level */
  severity: ErrorSeverity;
  /** Confidence score (0-1) */
  confidence: number;
  /** Classification reasoning */
  reason?: string;
}

/**
 * Error pattern detection result
 */
export interface ErrorPattern {
  /** Pattern identifier */
  id: string;
  /** Pattern description */
  description: string;
  /** Occurrence count */
  count: number;
  /** Time window */
  timeWindow: string;
  /** Affected endpoints */
  endpoints: string[];
  /** Potential cause */
  potentialCause?: string;
  /** Recommended action */
  recommendedAction?: string;
}
