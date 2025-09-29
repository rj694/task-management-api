import { Injectable, Logger, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { MetricsService } from '@modules/health/services/metrics.service';
import type { EnhancedValidationErrorDetails } from '../pipes/enhanced-validation.pipe';
import {
  ErrorClassification,
  ErrorCategory,
  ErrorSeverity,
  ErrorContext,
} from '../interfaces/enhanced-error.interface';
import {
  SecurityEventType,
  SecurityEventSeverity,
} from '../interfaces/security-event.interface';

/**
 * Validation error statistics
 */
export interface ValidationErrorStats {
  totalErrors: number;
  errorsByField: Record<string, number>;
  errorsByConstraint: Record<string, number>;
  averageErrorsPerRequest: number;
  lastUpdated: string;
}

/**
 * Validation performance metrics
 */
export interface ValidationPerformanceMetrics {
  averageValidationTime: number;
  validationTimeP95: number;
  validationTimeP99: number;
  totalValidations: number;
  validationErrorRate: number;
}

/**
 * Validation field error details
 */
export interface ValidationFieldMetrics {
  fieldName: string;
  totalErrors: number;
  errorsByConstraint: Record<string, number>;
  lastError: string;
  lastErrorTimestamp: string;
}

/**
 * Sanitisation operation statistics
 */
export interface SanitisationStats {
  totalSanitisations: number;
  sanitisationsByType: Record<string, number>;
  sanitisationsByField: Record<string, number>;
  securityEvents: SecuritySanitisationEvent[];
  lastUpdated: string;
}

/**
 * Security-related sanitisation event
 */
export interface SecuritySanitisationEvent {
  timestamp: string;
  field: string;
  sanitisationType: string;
  originalValue: string;
  sanitisedValue: string;
  endpoint: string;
  userAgent?: string;
}

/**
 * Sanitisation performance metrics
 */
export interface SanitisationPerformanceMetrics {
  averageSanitisationTime: number;
  sanitisationTimeP95: number;
  totalSanitisations: number;
  sanitisationsPerSecond: number;
}

/**
 * Error rate statistics by category
 */
export interface ErrorRateStats {
  totalErrors: number;
  errorsByCategory: Record<ErrorCategory, number>;
  errorsBySeverity: Record<ErrorSeverity, number>;
  errorRate: number; // errors per minute
  errorRateThreshold: number;
  isAlerting: boolean;
  lastUpdated: string;
}

/**
 * Error trend analysis data
 */
export interface ErrorTrend {
  category: ErrorCategory;
  severity: ErrorSeverity;
  count: number;
  trend: 'increasing' | 'decreasing' | 'stable';
  changePercentage: number;
  timeWindow: string;
}

/**
 * Error alert configuration
 */
export interface ErrorAlertConfig {
  enabled: boolean;
  thresholdErrorsPerMinute: number;
  criticalErrorThreshold: number; // Critical errors per minute
  highSeverityThreshold: number; // High severity errors per minute
  validationErrorThreshold: number; // Validation errors per minute
  alertCooldownMs: number; // Minimum time between alerts
}

/**
 * Error correlation data
 */
export interface ErrorCorrelation {
  correlationId: string;
  userId?: string;
  endpoint: string;
  errorCount: number;
  categories: ErrorCategory[];
  firstSeen: string;
  lastSeen: string;
  userAgent?: string;
  clientIp?: string;
}

/**
 * Validation Metrics Service
 *
 * Tracks and analyses validation errors, error rates, and performance metrics
 * across the application to provide insights into data quality, validation
 * effectiveness, and system health.
 *
 * Features:
 * - Real-time validation error tracking
 * - Comprehensive error rate monitoring by category and severity
 * - Field-level error analysis
 * - Validation performance monitoring
 * - Error correlation and trend analysis
 * - Configurable alerting with threshold-based notifications
 * - Security event detection and logging
 * - Integration with existing metrics system
 */
@Injectable()
export class ValidationMetricsService {
  private readonly logger = new Logger(ValidationMetricsService.name);

  // In-memory tracking (in production, consider using Redis or database)
  private readonly validationErrors: Map<string, number> = new Map();
  private readonly fieldErrors: Map<string, ValidationFieldMetrics> = new Map();
  private readonly constraintErrors: Map<string, number> = new Map();
  private validationTimes: number[] = [];
  private totalValidations = 0;
  private totalErrorRequests = 0;

  // Sanitisation tracking
  private readonly sanitisationsByType: Map<string, number> = new Map();
  private readonly sanitisationsByField: Map<string, number> = new Map();
  private readonly securityEvents: SecuritySanitisationEvent[] = [];
  private sanitisationTimes: number[] = [];
  private totalSanitisations = 0;

  // Error rate tracking
  private readonly errorsByCategory: Map<ErrorCategory, number> = new Map();
  private readonly errorsBySeverity: Map<ErrorSeverity, number> = new Map();
  private readonly errorTimestamps: number[] = [];
  private readonly errorCorrelations: Map<string, ErrorCorrelation> = new Map();
  private readonly errorTrends: Map<string, ErrorTrend> = new Map();
  private totalErrors = 0;
  private lastAlertTime = 0;
  private readonly alertingCategories: Set<ErrorCategory> = new Set();

  // Configuration
  private readonly maxStoredTimes = 1000; // Keep last 1000 validation times
  private readonly errorThreshold = 0.1; // Alert if error rate > 10%
  private readonly slowValidationThreshold = 100; // Alert if validation > 100ms
  private readonly maxSecurityEvents = 100; // Keep last 100 security events
  private readonly securitySanitisationTypes = [
    'StripHtml',
    'EscapeHtml',
    'StripScripts',
    'SanitiseSearchQuery',
  ]; // Security-focused sanitisations

  // Error rate tracking configuration
  private readonly maxStoredErrorTimes = 5000; // Keep last 5000 error timestamps
  private readonly errorRateWindowMs = 60000; // 1-minute window for error rate calculation
  private readonly maxCorrelations = 1000; // Keep last 1000 error correlations
  private readonly alertConfig: ErrorAlertConfig = {
    enabled: true,
    thresholdErrorsPerMinute: 10, // Alert if >10 errors per minute
    criticalErrorThreshold: 2, // Alert if >2 critical errors per minute
    highSeverityThreshold: 5, // Alert if >5 high severity errors per minute
    validationErrorThreshold: 20, // Alert if >20 validation errors per minute
    alertCooldownMs: 300000, // 5-minute cooldown between alerts
  };

  constructor(private readonly moduleRef: ModuleRef) {}

  /**
   * Get MetricsService lazily to avoid circular dependency
   */
  private getMetricsService(): MetricsService | null {
    try {
      // Import dynamically to get the actual class, not just the type
      const {
        MetricsService,
      } = require('@modules/health/services/metrics.service');
      return this.moduleRef.get(MetricsService, { strict: false });
    } catch {
      return null;
    }
  }

  /**
   * Records sanitisation operation metrics
   */
  recordSanitisation(
    field: string,
    sanitisationType: string,
    originalValue: string,
    sanitisedValue: string,
    sanitisationTime: number,
    endpoint?: string,
    userAgent?: string,
  ): void {
    try {
      this.totalSanitisations++;

      // Track sanitisation by type
      const typeCount = this.sanitisationsByType.get(sanitisationType) || 0;
      this.sanitisationsByType.set(sanitisationType, typeCount + 1);

      // Track sanitisation by field
      const fieldCount = this.sanitisationsByField.get(field) || 0;
      this.sanitisationsByField.set(field, fieldCount + 1);

      // Record timing
      this.sanitisationTimes.push(sanitisationTime);
      if (this.sanitisationTimes.length > this.maxStoredTimes) {
        this.sanitisationTimes.shift();
      }

      // Check if this is a security-related sanitisation
      if (
        this.securitySanitisationTypes.includes(sanitisationType) ||
        this.containsPotentialThreat(originalValue, sanitisedValue)
      ) {
        this.recordSecurityEvent(
          field,
          sanitisationType,
          originalValue,
          sanitisedValue,
          endpoint || 'unknown',
          userAgent,
        );
      }

      // Sanitisation metrics are tracked internally via class properties
      // Integration with external metrics service could be added here if needed
    } catch (error) {
      this.logger.error(
        'Failed to record sanitisation metrics',
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  /**
   * Records security-related sanitisation event
   */
  private recordSecurityEvent(
    field: string,
    sanitisationType: string,
    originalValue: string,
    sanitisedValue: string,
    endpoint: string,
    userAgent?: string,
  ): void {
    const event: SecuritySanitisationEvent = {
      timestamp: new Date().toISOString(),
      field,
      sanitisationType,
      originalValue: this.sanitiseForLogging(originalValue),
      sanitisedValue: this.sanitiseForLogging(sanitisedValue),
      endpoint,
      userAgent,
    };

    this.securityEvents.push(event);

    // Keep only recent security events
    if (this.securityEvents.length > this.maxSecurityEvents) {
      this.securityEvents.shift();
    }

    // Log security event for monitoring
    this.logger.warn('Security sanitisation performed', {
      field,
      sanitisationType,
      endpoint,
      threat: this.identifyThreatType(originalValue),
    });
  }

  /**
   * Checks if sanitisation operation involved removing potential threats
   */
  private containsPotentialThreat(
    originalValue: string,
    sanitisedValue: string,
  ): boolean {
    if (originalValue === sanitisedValue) return false;

    const threats = [
      /<script|<\/script>/gi,
      /javascript:|vbscript:|data:/gi,
      /on\w+\s*=/gi, // Event handlers
      /(\bselect\b|\bunion\b|\binsert\b|\bupdate\b|\bdelete\b|\bdrop\b)/gi, // SQL keywords
      /['"]\s*(;|--|\*\/)/g, // SQL injection patterns
    ];

    return threats.some(pattern => pattern.test(originalValue));
  }

  /**
   * Identifies the type of threat that was sanitised
   */
  private identifyThreatType(value: string): string {
    if (/<script|<\/script>/gi.test(value)) return 'XSS_SCRIPT';
    if (/javascript:|vbscript:|data:/gi.test(value)) return 'XSS_URI';
    if (/on\w+\s*=/gi.test(value)) return 'XSS_EVENT_HANDLER';
    if (
      /(\bselect\b|\bunion\b|\binsert\b|\bupdate\b|\bdelete\b|\bdrop\b)/gi.test(
        value,
      )
    )
      return 'SQL_INJECTION';
    if (/['"]\s*(;|--|\*\/)/g.test(value)) return 'SQL_INJECTION_DELIMITER';
    return 'UNKNOWN_THREAT';
  }

  /**
   * Sanitises values for safe logging (truncate and mask sensitive data)
   */
  private sanitiseForLogging(value: string): string {
    if (!value || typeof value !== 'string') return 'N/A';

    // Truncate long values
    const truncated =
      value.length > 100 ? `${value.substring(0, 100)}...` : value;

    // Mask potential passwords or tokens
    if (/(password|token|secret|key)/i.test(truncated)) {
      return '[SENSITIVE_DATA_MASKED]';
    }

    return truncated;
  }

  /**
   * Records validation error details for analysis
   */
  recordValidationErrors(
    endpoint: string,
    method: string,
    errors: EnhancedValidationErrorDetails[],
    validationTime: number,
  ): void {
    try {
      this.totalValidations++;

      if (errors.length > 0) {
        this.totalErrorRequests++;
        this.recordValidationFailure(endpoint, method, errors);
      }

      this.recordValidationTiming(validationTime, endpoint, method);
      this.analyseValidationPatterns(errors);

      // Check for alerting thresholds
      this.checkAlertThresholds(endpoint, method, validationTime);
    } catch (error) {
      this.logger.error(
        'Failed to record validation metrics',
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  /**
   * Records validation failure details
   */
  private recordValidationFailure(
    endpoint: string,
    method: string,
    errors: EnhancedValidationErrorDetails[],
  ): void {
    const endpointKey = `${method} ${endpoint}`;

    // Track endpoint-level errors
    const currentCount = this.validationErrors.get(endpointKey) || 0;
    this.validationErrors.set(endpointKey, currentCount + 1);

    // Track field-level errors
    for (const error of errors) {
      this.recordFieldError(error);

      // Track constraint-level errors
      for (const constraintType of Object.keys(error.constraints)) {
        const constraintCount = this.constraintErrors.get(constraintType) || 0;
        this.constraintErrors.set(constraintType, constraintCount + 1);
      }
    }

    // Validation errors are tracked internally via class properties
    // Integration with external metrics service could be added here if needed
  }

  /**
   * Records field-level validation error
   */
  private recordFieldError(error: EnhancedValidationErrorDetails): void {
    const fieldName = error.field;
    const currentMetrics = this.fieldErrors.get(fieldName) || {
      fieldName,
      totalErrors: 0,
      errorsByConstraint: {},
      lastError: '',
      lastErrorTimestamp: '',
    };

    currentMetrics.totalErrors++;
    currentMetrics.lastErrorTimestamp = new Date().toISOString();

    // Update constraint counts for this field
    for (const [constraintType, message] of Object.entries(error.constraints)) {
      currentMetrics.errorsByConstraint[constraintType] =
        (currentMetrics.errorsByConstraint[constraintType] || 0) + 1;
      currentMetrics.lastError = message;
    }

    this.fieldErrors.set(fieldName, currentMetrics);
  }

  /**
   * Records validation timing metrics
   */
  private recordValidationTiming(
    validationTime: number,
    _endpoint: string,
    _method: string,
  ): void {
    // Store timing for percentile calculations
    this.validationTimes.push(validationTime);

    // Keep only recent times to prevent memory growth
    if (this.validationTimes.length > this.maxStoredTimes) {
      this.validationTimes.shift();
    }

    // Validation timing metrics are tracked internally via class properties
    // Integration with external metrics service could be added here if needed
  }

  /**
   * Analyses validation error patterns for insights
   */
  private analyseValidationPatterns(
    errors: EnhancedValidationErrorDetails[],
  ): void {
    if (errors.length === 0) return;

    // Analyse common error patterns
    const errorTypes = errors.map(e => Object.keys(e.constraints)).flat();
    const uniqueErrorTypes = [...new Set(errorTypes)];

    // Log patterns that might indicate data quality issues
    if (
      uniqueErrorTypes.includes('isEmail') &&
      uniqueErrorTypes.includes('isString')
    ) {
      this.logger.warn(
        'Pattern detected: Email and string validation failures together',
        {
          errorTypes: uniqueErrorTypes,
        },
      );
    }

    // Check for potential security-related validation failures
    const securityConstraints = ['isSafeText', 'isSafeSQLText'];
    const securityErrors = uniqueErrorTypes.filter(type =>
      securityConstraints.includes(type),
    );

    if (securityErrors.length > 0) {
      this.logger.warn('Security validation failures detected', {
        securityErrors,
        totalSecurityErrors: errors.filter(e =>
          Object.keys(e.constraints).some(c => securityConstraints.includes(c)),
        ).length,
      });
    }
  }

  /**
   * Checks for alerting thresholds
   */
  private checkAlertThresholds(
    endpoint: string,
    method: string,
    validationTime: number,
  ): void {
    // Check error rate threshold
    const currentErrorRate = this.getCurrentErrorRate();
    if (currentErrorRate > this.errorThreshold) {
      this.logger.warn(
        `High validation error rate detected: ${(currentErrorRate * 100).toFixed(1)}%`,
        {
          errorRate: currentErrorRate,
          threshold: this.errorThreshold,
          endpoint: `${method} ${endpoint}`,
        },
      );
    }

    // Check slow validation threshold
    if (validationTime > this.slowValidationThreshold) {
      this.logger.warn(`Slow validation detected: ${validationTime}ms`, {
        validationTime,
        threshold: this.slowValidationThreshold,
        endpoint: `${method} ${endpoint}`,
      });
    }
  }

  /**
   * Gets current validation error rate
   */
  getCurrentErrorRate(): number {
    if (this.totalValidations === 0) return 0;
    return this.totalErrorRequests / this.totalValidations;
  }

  /**
   * Gets validation error statistics
   */
  getValidationErrorStats(): ValidationErrorStats {
    const errorsByField: Record<string, number> = {};
    const errorsByConstraint: Record<string, number> = {};

    // Aggregate field errors
    for (const [fieldName, metrics] of this.fieldErrors) {
      errorsByField[fieldName] = metrics.totalErrors;
    }

    // Aggregate constraint errors
    for (const [constraint, count] of this.constraintErrors) {
      errorsByConstraint[constraint] = count;
    }

    return {
      totalErrors: this.totalErrorRequests,
      errorsByField,
      errorsByConstraint,
      averageErrorsPerRequest:
        this.totalValidations > 0
          ? this.totalErrorRequests / this.totalValidations
          : 0,
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Gets validation performance metrics
   */
  getValidationPerformanceMetrics(): ValidationPerformanceMetrics {
    if (this.validationTimes.length === 0) {
      return {
        averageValidationTime: 0,
        validationTimeP95: 0,
        validationTimeP99: 0,
        totalValidations: this.totalValidations,
        validationErrorRate: this.getCurrentErrorRate(),
      };
    }

    const sortedTimes = [...this.validationTimes].sort((a, b) => a - b);
    const average =
      sortedTimes.reduce((sum, time) => sum + time, 0) / sortedTimes.length;
    const p95Index = Math.floor(sortedTimes.length * 0.95);
    const p99Index = Math.floor(sortedTimes.length * 0.99);

    return {
      averageValidationTime: Math.round(average * 100) / 100,
      validationTimeP95: sortedTimes[p95Index] || 0,
      validationTimeP99: sortedTimes[p99Index] || 0,
      totalValidations: this.totalValidations,
      validationErrorRate: this.getCurrentErrorRate(),
    };
  }

  /**
   * Gets field-level validation metrics
   */
  getFieldValidationMetrics(): ValidationFieldMetrics[] {
    return Array.from(this.fieldErrors.values()).sort(
      (a, b) => b.totalErrors - a.totalErrors,
    );
  }

  /**
   * Gets top validation error endpoints
   */
  getTopErrorEndpoints(
    limit = 10,
  ): Array<{ endpoint: string; errorCount: number }> {
    return Array.from(this.validationErrors.entries())
      .map(([endpoint, errorCount]) => ({ endpoint, errorCount }))
      .sort((a, b) => b.errorCount - a.errorCount)
      .slice(0, limit);
  }

  /**
   * Gets sanitisation statistics
   */
  getSanitisationStats(): SanitisationStats {
    const sanitisationsByType: Record<string, number> = {};
    const sanitisationsByField: Record<string, number> = {};

    // Convert Maps to objects for JSON serialisation
    for (const [type, count] of this.sanitisationsByType) {
      sanitisationsByType[type] = count;
    }

    for (const [field, count] of this.sanitisationsByField) {
      sanitisationsByField[field] = count;
    }

    return {
      totalSanitisations: this.totalSanitisations,
      sanitisationsByType,
      sanitisationsByField,
      securityEvents: [...this.securityEvents], // Return a copy
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Gets sanitisation performance metrics
   */
  getSanitisationPerformanceMetrics(): SanitisationPerformanceMetrics {
    if (this.sanitisationTimes.length === 0) {
      return {
        averageSanitisationTime: 0,
        sanitisationTimeP95: 0,
        totalSanitisations: this.totalSanitisations,
        sanitisationsPerSecond: 0,
      };
    }

    const sortedTimes = [...this.sanitisationTimes].sort((a, b) => a - b);
    const average =
      sortedTimes.reduce((sum, time) => sum + time, 0) / sortedTimes.length;
    const p95Index = Math.floor(sortedTimes.length * 0.95);

    // Calculate sanitisations per second (approximate based on recent data)
    const timeSpanMs = 60000; // 1 minute
    const recentSanitisations = this.sanitisationTimes.length;
    const sanitisationsPerSecond = (recentSanitisations / timeSpanMs) * 1000;

    return {
      averageSanitisationTime: Math.round(average * 100) / 100,
      sanitisationTimeP95: sortedTimes[p95Index] || 0,
      totalSanitisations: this.totalSanitisations,
      sanitisationsPerSecond: Math.round(sanitisationsPerSecond * 100) / 100,
    };
  }

  /**
   * Gets recent security sanitisation events
   */
  getRecentSecurityEvents(limit = 10): SecuritySanitisationEvent[] {
    return this.securityEvents
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      )
      .slice(0, limit);
  }

  /**
   * Gets top sanitisation types by usage
   */
  getTopSanitisationTypes(limit = 10): Array<{ type: string; count: number }> {
    return Array.from(this.sanitisationsByType.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Gets top fields requiring sanitisation
   */
  getTopSanitisationFields(
    limit = 10,
  ): Array<{ field: string; count: number }> {
    return Array.from(this.sanitisationsByField.entries())
      .map(([field, count]) => ({ field, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Resets metrics (useful for testing or periodic cleanup)
   */
  resetMetrics(): void {
    this.validationErrors.clear();
    this.fieldErrors.clear();
    this.constraintErrors.clear();
    this.validationTimes = [];
    this.totalValidations = 0;
    this.totalErrorRequests = 0;

    // Reset sanitisation metrics
    this.sanitisationsByType.clear();
    this.sanitisationsByField.clear();
    this.securityEvents.length = 0;
    this.sanitisationTimes = [];
    this.totalSanitisations = 0;

    this.logger.log('Validation and sanitisation metrics reset');
  }

  /**
   * Gets comprehensive validation and sanitisation report
   */
  getValidationReport(): {
    stats: ValidationErrorStats;
    performance: ValidationPerformanceMetrics;
    topFields: ValidationFieldMetrics[];
    topEndpoints: Array<{ endpoint: string; errorCount: number }>;
    sanitisation: {
      stats: SanitisationStats;
      performance: SanitisationPerformanceMetrics;
      topTypes: Array<{ type: string; count: number }>;
      topFields: Array<{ field: string; count: number }>;
      recentSecurityEvents: SecuritySanitisationEvent[];
    };
  } {
    return {
      stats: this.getValidationErrorStats(),
      performance: this.getValidationPerformanceMetrics(),
      topFields: this.getFieldValidationMetrics().slice(0, 10),
      topEndpoints: this.getTopErrorEndpoints(10),
      sanitisation: {
        stats: this.getSanitisationStats(),
        performance: this.getSanitisationPerformanceMetrics(),
        topTypes: this.getTopSanitisationTypes(5),
        topFields: this.getTopSanitisationFields(5),
        recentSecurityEvents: this.getRecentSecurityEvents(5),
      },
    };
  }

  /**
   * Records an application error with classification and context
   */
  recordError(
    classification: ErrorClassification,
    context: ErrorContext,
    endpoint?: string,
  ): void {
    try {
      const now = Date.now();
      this.totalErrors++;

      // Track error by category
      const categoryCount =
        this.errorsByCategory.get(classification.category) || 0;
      this.errorsByCategory.set(classification.category, categoryCount + 1);

      // Track error by severity
      const severityCount =
        this.errorsBySeverity.get(classification.severity) || 0;
      this.errorsBySeverity.set(classification.severity, severityCount + 1);

      // Record timestamp for rate calculation
      this.errorTimestamps.push(now);
      if (this.errorTimestamps.length > this.maxStoredErrorTimes) {
        this.errorTimestamps.shift();
      }

      // Update error correlation
      this.updateErrorCorrelation(
        classification,
        context,
        endpoint || context.path,
      );

      // Update error trends
      this.updateErrorTrend(classification);

      // Check alert conditions
      this.checkErrorAlerts(classification);

      // Record in metrics service using existing endpoint metrics
      const metricsService = this.getMetricsService();
      if (metricsService && 'recordEndpointMetrics' in metricsService) {
        // Record the error as an endpoint metric with error flag
        metricsService.recordEndpointMetrics(
          context.method,
          endpoint || context.path,
          0, // Response time not applicable for errors
          true, // isError = true
        );
      }
    } catch (error) {
      this.logger.error(
        'Failed to record application error metrics',
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  /**
   * Gets current error rate statistics
   */
  getErrorRateStats(): ErrorRateStats {
    const now = Date.now();
    const windowStart = now - this.errorRateWindowMs;

    // Count errors in the time window
    const recentErrors = this.errorTimestamps.filter(
      timestamp => timestamp >= windowStart,
    );
    const errorRate = (recentErrors.length / this.errorRateWindowMs) * 60000; // per minute

    // Build category counts
    const errorsByCategory = {} as Record<ErrorCategory, number>;
    for (const category of Object.values(ErrorCategory)) {
      errorsByCategory[category] = this.errorsByCategory.get(category) || 0;
    }

    // Build severity counts
    const errorsBySeverity = {} as Record<ErrorSeverity, number>;
    for (const severity of Object.values(ErrorSeverity)) {
      errorsBySeverity[severity] = this.errorsBySeverity.get(severity) || 0;
    }

    return {
      totalErrors: this.totalErrors,
      errorsByCategory,
      errorsBySeverity,
      errorRate,
      errorRateThreshold: this.alertConfig.thresholdErrorsPerMinute,
      isAlerting: this.alertingCategories.size > 0,
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Gets error trends analysis
   */
  getErrorTrends(): ErrorTrend[] {
    return Array.from(this.errorTrends.values()).sort(
      (a, b) => b.count - a.count,
    );
  }

  /**
   * Gets error correlations for investigation
   */
  getErrorCorrelations(): ErrorCorrelation[] {
    return Array.from(this.errorCorrelations.values())
      .sort((a, b) => b.errorCount - a.errorCount)
      .slice(0, 50); // Return top 50 correlations
  }

  /**
   * Updates error correlation tracking
   */
  private updateErrorCorrelation(
    classification: ErrorClassification,
    context: ErrorContext,
    endpoint: string,
  ): void {
    const correlationKey = context.correlationId;
    const existing = this.errorCorrelations.get(correlationKey);

    if (existing) {
      existing.errorCount++;
      existing.lastSeen = new Date().toISOString();
      if (!existing.categories.includes(classification.category)) {
        existing.categories.push(classification.category);
      }
    } else {
      const correlation: ErrorCorrelation = {
        correlationId: context.correlationId,
        userId: context.userId,
        endpoint,
        errorCount: 1,
        categories: [classification.category],
        firstSeen: new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        userAgent: context.userAgent,
        clientIp: context.clientIp,
      };
      this.errorCorrelations.set(correlationKey, correlation);
    }

    // Clean up old correlations
    if (this.errorCorrelations.size > this.maxCorrelations) {
      const oldestKey = Array.from(this.errorCorrelations.keys())[0];
      if (oldestKey) {
        this.errorCorrelations.delete(oldestKey);
      }
    }
  }

  /**
   * Updates error trend analysis
   */
  private updateErrorTrend(classification: ErrorClassification): void {
    const trendKey = `${classification.category}_${classification.severity}`;
    const existing = this.errorTrends.get(trendKey);

    const now = new Date();
    const timeWindow = `${now.getHours()}:${Math.floor(now.getMinutes() / 15) * 15}`; // 15-minute windows

    if (existing && existing.timeWindow === timeWindow) {
      existing.count++;
    } else {
      const previousCount = existing?.count || 0;
      const newCount = 1;
      const changePercentage =
        previousCount > 0
          ? ((newCount - previousCount) / previousCount) * 100
          : 100;

      let trend: 'increasing' | 'decreasing' | 'stable' = 'stable';
      if (changePercentage > 20) trend = 'increasing';
      else if (changePercentage < -20) trend = 'decreasing';

      this.errorTrends.set(trendKey, {
        category: classification.category,
        severity: classification.severity,
        count: newCount,
        trend,
        changePercentage,
        timeWindow,
      });
    }
  }

  /**
   * Calculates current application error rate per minute
   */
  private getCurrentApplicationErrorRate(): number {
    const now = Date.now();
    const windowStart = now - this.errorRateWindowMs;
    const recentErrors = this.errorTimestamps.filter(
      timestamp => timestamp >= windowStart,
    );
    return (recentErrors.length / this.errorRateWindowMs) * 60000; // per minute
  }

  /**
   * Checks error alert conditions and triggers alerts
   */
  private checkErrorAlerts(classification: ErrorClassification): void {
    if (!this.alertConfig.enabled) {
      return;
    }

    const now = Date.now();
    if (now - this.lastAlertTime < this.alertConfig.alertCooldownMs) {
      return; // In cooldown period
    }

    const currentErrorRate = this.getCurrentApplicationErrorRate();
    const shouldAlert = this.shouldTriggerAlert(
      classification,
      currentErrorRate,
    );

    if (shouldAlert) {
      this.triggerErrorAlert(classification, currentErrorRate);
      this.lastAlertTime = now;
      this.alertingCategories.add(classification.category);

      // Clear alerting status after some time (this would typically be handled by external monitoring)
      // Skip in test environment to avoid hanging Jest
      if (process.env.NODE_ENV !== 'test') {
        setTimeout(() => {
          this.alertingCategories.delete(classification.category);
        }, this.alertConfig.alertCooldownMs);
      }
    }
  }

  /**
   * Determines if an alert should be triggered
   */
  private shouldTriggerAlert(
    classification: ErrorClassification,
    currentErrorRate: number,
  ): boolean {
    // Check overall error rate
    if (currentErrorRate > this.alertConfig.thresholdErrorsPerMinute) {
      return true;
    }

    // Check critical errors
    if (
      classification.severity === ErrorSeverity.CRITICAL &&
      this.getCategoryErrorRate(ErrorSeverity.CRITICAL) >
        this.alertConfig.criticalErrorThreshold
    ) {
      return true;
    }

    // Check high severity errors
    if (
      classification.severity === ErrorSeverity.HIGH &&
      this.getCategoryErrorRate(ErrorSeverity.HIGH) >
        this.alertConfig.highSeverityThreshold
    ) {
      return true;
    }

    // Check validation errors specifically
    if (
      classification.category === ErrorCategory.VALIDATION &&
      this.getCategoryErrorRate(ErrorCategory.VALIDATION) >
        this.alertConfig.validationErrorThreshold
    ) {
      return true;
    }

    return false;
  }

  /**
   * Triggers an error alert
   */
  private triggerErrorAlert(
    classification: ErrorClassification,
    currentErrorRate: number,
  ): void {
    this.logger.error(
      `ERROR RATE ALERT: ${classification.category} errors exceeded threshold`,
      {
        category: classification.category,
        severity: classification.severity,
        currentErrorRate,
        threshold: this.alertConfig.thresholdErrorsPerMinute,
        totalErrors: this.totalErrors,
        errorsByCategory: Object.fromEntries(this.errorsByCategory),
        errorsBySeverity: Object.fromEntries(this.errorsBySeverity),
      },
    );

    // Here you could integrate with external alerting systems
    // e.g., PagerDuty, Slack, email notifications, etc.
  }

  /**
   * Gets error rate for a specific category or severity
   */
  private getCategoryErrorRate(filter: ErrorCategory | ErrorSeverity): number {
    const now = Date.now();
    const windowStart = now - this.errorRateWindowMs;

    // This is a simplified calculation - in a real implementation,
    // you'd track timestamps per category/severity
    const recentErrors = this.errorTimestamps.filter(
      timestamp => timestamp >= windowStart,
    );

    let count = 0;
    if (Object.values(ErrorCategory).includes(filter as ErrorCategory)) {
      count = this.errorsByCategory.get(filter as ErrorCategory) || 0;
    } else {
      count = this.errorsBySeverity.get(filter as ErrorSeverity) || 0;
    }

    // Approximate rate based on total recent errors and category proportion
    const totalRecentErrors = recentErrors.length;
    const categoryProportion =
      totalRecentErrors > 0 ? count / this.totalErrors : 0;
    return (
      ((totalRecentErrors * categoryProportion) / this.errorRateWindowMs) *
      60000
    );
  }

  /**
   * Resets alerting state (for testing or manual intervention)
   */
  resetAlerts(): void {
    this.alertingCategories.clear();
    this.lastAlertTime = 0;
  }

  /**
   * Updates alert configuration
   */
  updateAlertConfig(config: Partial<ErrorAlertConfig>): void {
    Object.assign(this.alertConfig, config);
    this.logger.log('Error alert configuration updated', config);
  }

  /**
   * Records security alert from security logging service
   */
  recordSecurityAlert(
    eventType: SecurityEventType,
    severity: SecurityEventSeverity,
    clientIp: string,
  ): void {
    try {
      // Record security alert metrics
      const metricsService = this.getMetricsService();
      if (metricsService) {
        // Log the security alert
        this.logger.debug('Security alert metrics would be recorded here', {
          event_type: eventType,
          severity,
          client_ip: this.maskIpForMetrics(clientIp),
        });
      }

      this.logger.warn(`Security Alert Recorded: ${eventType}`, {
        eventType,
        severity,
        clientIp: this.maskIpForMetrics(clientIp),
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error('Failed to record security alert', {
        error: error instanceof Error ? error.message : String(error),
        eventType,
        severity,
      });
    }
  }

  /**
   * Masks IP address for metrics (preserves network but hides host)
   */
  private maskIpForMetrics(ip: string): string {
    // For IPv4, show first two octets only (e.g., 192.168.xxx.xxx)
    const ipv4Match = ip.match(/^(\d{1,3}\.\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (ipv4Match) {
      return `${ipv4Match[1]}.xxx.xxx`;
    }

    // For IPv6 or other formats, show first part only
    if (ip.includes(':')) {
      const parts = ip.split(':');
      return parts.length > 2 ? `${parts[0]}:${parts[1]}:xxxx:xxxx` : ip;
    }

    // Fallback for unknown formats
    return 'xxx.xxx.xxx.xxx';
  }
}
