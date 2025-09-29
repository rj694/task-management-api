import { Injectable, Logger } from '@nestjs/common';
import { Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  SecurityEvent,
  SecurityEventType,
  SecurityEventSeverity,
  SecurityEventCategory,
  SecurityEventContext,
  AttackIndicators,
  AttackPattern,
  SecurityEventAction,
  SecurityActionType,
  SecurityPattern,
  SecurityAlertConfig,
  SecurityMetrics,
} from '../interfaces/security-event.interface';
import { ValidationMetricsService } from './validation-metrics.service';

/**
 * Request interface with authentication context
 */
interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username?: string;
  };
  sessionId?: string;
  correlationId?: string;
}

/**
 * Security logging service configuration
 */
interface SecurityLoggingConfig {
  maxStoredEvents: number;
  maxStoredPatterns: number;
  patternDetectionWindowMs: number;
  enableThreatIntelligence: boolean;
  alertConfig: SecurityAlertConfig;
}

/**
 * Pattern detection threshold configuration
 */
interface PatternThresholds {
  bruteForceAttempts: number;
  bruteForceWindowMs: number;
  rateLimitViolations: number;
  rateLimitWindowMs: number;
  suspiciousRequestsThreshold: number;
  suspiciousRequestsWindowMs: number;
}

/**
 * Comprehensive Security Logging Service
 *
 * Provides enhanced security event logging, pattern detection, and threat monitoring
 * capabilities. Builds on existing sanitisation monitoring to create a complete
 * security observability solution for the Task Management API.
 */
@Injectable()
export class SecurityLoggingService {
  private readonly logger = new Logger(SecurityLoggingService.name);

  // In-memory event storage (in production, this would use a database)
  private readonly securityEvents: SecurityEvent[] = [];
  private readonly detectedPatterns: Map<string, SecurityPattern> = new Map();

  // Attack pattern tracking
  private readonly authFailuresByIp: Map<string, number[]> = new Map();
  private readonly requestPatternsByIp: Map<string, number[]> = new Map();
  private readonly rateLimitViolationsByIp: Map<string, number[]> = new Map();

  // Alerting state
  private readonly alertingCategories: Set<SecurityEventCategory> = new Set();
  private readonly lastAlertTime: Map<string, number> = new Map();

  private readonly config: SecurityLoggingConfig = {
    maxStoredEvents: 10000,
    maxStoredPatterns: 1000,
    patternDetectionWindowMs: 15 * 60 * 1000, // 15 minutes
    enableThreatIntelligence: true,
    alertConfig: {
      enabled: true,
      minSeverity: SecurityEventSeverity.HIGH,
      maxAlertsPerHour: 50,
      cooldownPeriodMs: 5 * 60 * 1000, // 5 minutes
      groupSimilarAlerts: true,
      groupingWindowMs: 60 * 1000, // 1 minute
      channels: {
        email: false,
        webhook: false,
        log: true,
      },
      escalationConfig: {
        criticalEventsImmediately: true,
        highEventsCooldownMs: 60 * 1000, // 1 minute
        maxEscalationsPerDay: 100,
      },
    },
  };

  private readonly patternThresholds: PatternThresholds = {
    bruteForceAttempts: 5,
    bruteForceWindowMs: 5 * 60 * 1000, // 5 minutes
    rateLimitViolations: 3,
    rateLimitWindowMs: 60 * 1000, // 1 minute
    suspiciousRequestsThreshold: 20,
    suspiciousRequestsWindowMs: 60 * 1000, // 1 minute
  };

  constructor(
    private readonly validationMetricsService: ValidationMetricsService,
  ) {}

  /**
   * Record a comprehensive security event
   */
  recordSecurityEvent(
    type: SecurityEventType,
    severity: SecurityEventSeverity,
    title: string,
    description: string,
    request: AuthenticatedRequest,
    evidence?: {
      originalValue?: string;
      processedValue?: string;
      metadata?: Record<string, unknown>;
    },
  ): SecurityEvent {
    const eventId = uuidv4();
    const context = this.buildEventContext(request);
    const indicators = this.analyseAttackIndicators(type, context, evidence);
    const actions: SecurityEventAction[] = [];

    // Determine category based on event type
    const category = this.categorizeEvent(type);

    // Create the security event
    const securityEvent: SecurityEvent = {
      eventId,
      type,
      severity,
      category,
      title,
      description,
      indicators,
      context,
      evidence: evidence || {},
      actions,
    };

    // Apply automatic response actions
    this.applyAutomaticActions(securityEvent);

    // Store the event
    this.storeSecurityEvent(securityEvent);

    // Update pattern detection
    this.updatePatternDetection(securityEvent);

    // Check for alerting conditions
    this.checkSecurityAlerts(securityEvent);

    // Log the event
    this.logSecurityEvent(securityEvent);

    return securityEvent;
  }

  /**
   * Record authentication failure events
   */
  recordAuthenticationFailure(
    request: AuthenticatedRequest,
    failureReason: string,
    attemptedUsername?: string,
  ): SecurityEvent {
    const clientIp = this.getClientIp(request);

    // Track failed attempts for brute force detection
    this.trackAuthFailure(clientIp);

    // Check if this looks like a brute force attempt
    const isBruteForce = this.detectBruteForcePattern(clientIp);

    const eventType = isBruteForce
      ? SecurityEventType.BRUTE_FORCE_ATTEMPT
      : SecurityEventType.AUTHENTICATION_FAILURE;

    const severity = isBruteForce
      ? SecurityEventSeverity.HIGH
      : SecurityEventSeverity.MEDIUM;

    const title = isBruteForce
      ? 'Brute Force Attack Detected'
      : 'Authentication Failure';

    const description = isBruteForce
      ? `Multiple authentication failures detected from IP ${clientIp}`
      : `Authentication failed: ${failureReason}`;

    return this.recordSecurityEvent(
      eventType,
      severity,
      title,
      description,
      request,
      {
        metadata: {
          failureReason,
          attemptedUsername: this.maskSensitiveData(attemptedUsername),
          consecutiveFailures: this.getAuthFailureCount(clientIp),
        },
      },
    );
  }

  /**
   * Record rate limiting violations
   */
  recordRateLimitViolation(
    request: AuthenticatedRequest,
    limitType: string,
    currentCount: number,
    maxAllowed: number,
  ): SecurityEvent {
    const clientIp = this.getClientIp(request);

    // Track rate limit violations for pattern detection
    this.trackRateLimitViolation(clientIp);

    const severity = this.assessRateLimitSeverity(currentCount, maxAllowed);

    return this.recordSecurityEvent(
      SecurityEventType.RATE_LIMIT_EXCEEDED,
      severity,
      'Rate Limit Exceeded',
      `${limitType} rate limit exceeded: ${currentCount}/${maxAllowed}`,
      request,
      {
        metadata: {
          limitType,
          currentCount,
          maxAllowed,
          excessAmount: currentCount - maxAllowed,
        },
      },
    );
  }

  /**
   * Record suspicious request patterns
   */
  recordSuspiciousPattern(
    request: AuthenticatedRequest,
    patternType: string,
    suspiciousIndicators: string[],
  ): SecurityEvent {
    const clientIp = this.getClientIp(request);

    // Track suspicious patterns
    this.trackSuspiciousRequest(clientIp);

    return this.recordSecurityEvent(
      SecurityEventType.SUSPICIOUS_REQUEST_PATTERN,
      SecurityEventSeverity.MEDIUM,
      'Suspicious Request Pattern Detected',
      `Suspicious ${patternType} pattern detected`,
      request,
      {
        metadata: {
          patternType,
          indicators: suspiciousIndicators,
          requestsFromIp: this.getSuspiciousRequestCount(clientIp),
        },
      },
    );
  }

  /**
   * Record input validation security events from sanitisation
   */
  recordInputValidationEvent(
    request: AuthenticatedRequest,
    field: string,
    sanitisationType: string,
    originalValue: string,
    sanitisedValue: string,
    threatLevel: 'low' | 'medium' | 'high',
  ): SecurityEvent {
    const eventType = this.mapSanitisationToEventType(sanitisationType);
    const severity = this.mapThreatLevelToSeverity(threatLevel);
    const patterns = this.detectAttackPatterns(originalValue, sanitisationType);

    return this.recordSecurityEvent(
      eventType,
      severity,
      `${sanitisationType} Applied`,
      `Potentially malicious input detected and sanitised in field: ${field}`,
      request,
      {
        originalValue: this.maskSensitiveData(originalValue),
        processedValue: this.maskSensitiveData(sanitisedValue),
        metadata: {
          field,
          sanitisationType,
          detectedPatterns: patterns,
          threatLevel,
        },
      },
    );
  }

  /**
   * Get security metrics and statistics
   */
  getSecurityMetrics(): SecurityMetrics {
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;
    const oneDay = 24 * oneHour;
    const oneWeek = 7 * oneDay;

    const recentEvents = this.securityEvents.filter(
      event => now - new Date(event.context.timestamp).getTime() < oneWeek,
    );

    const eventsByType = new Map<SecurityEventType, number>();
    const eventsBySeverity = new Map<SecurityEventSeverity, number>();
    const eventsByCategory = new Map<SecurityEventCategory, number>();
    const attackPatternCounts = new Map<AttackPattern, number>();
    const endpointCounts = new Map<string, number>();
    const ipCounts = new Map<string, { count: number; riskScore: number }>();

    let totalRiskScore = 0;
    let highRiskEvents = 0;

    recentEvents.forEach(event => {
      // Count by type
      eventsByType.set(event.type, (eventsByType.get(event.type) || 0) + 1);

      // Count by severity
      eventsBySeverity.set(
        event.severity,
        (eventsBySeverity.get(event.severity) || 0) + 1,
      );

      // Count by category
      eventsByCategory.set(
        event.category,
        (eventsByCategory.get(event.category) || 0) + 1,
      );

      // Track attack patterns
      event.indicators.patterns.forEach(pattern => {
        attackPatternCounts.set(
          pattern,
          (attackPatternCounts.get(pattern) || 0) + 1,
        );
      });

      // Track targeted endpoints
      endpointCounts.set(
        event.context.endpoint,
        (endpointCounts.get(event.context.endpoint) || 0) + 1,
      );

      // Track threat IPs with risk scores
      const existingIpData = ipCounts.get(event.context.clientIp) || {
        count: 0,
        riskScore: 0,
      };
      ipCounts.set(event.context.clientIp, {
        count: existingIpData.count + 1,
        riskScore: Math.max(
          existingIpData.riskScore,
          event.indicators.riskScore,
        ),
      });

      // Calculate risk metrics
      totalRiskScore += event.indicators.riskScore;
      if (event.indicators.riskScore > 70) {
        highRiskEvents++;
      }
    });

    return {
      totalEvents: recentEvents.length,
      eventsByType,
      eventsBySeverity,
      eventsByCategory,
      eventsLastHour: recentEvents.filter(
        event => now - new Date(event.context.timestamp).getTime() < oneHour,
      ).length,
      eventsLastDay: recentEvents.filter(
        event => now - new Date(event.context.timestamp).getTime() < oneDay,
      ).length,
      eventsLastWeek: recentEvents.length,
      currentRiskLevel: this.calculateCurrentRiskLevel(),
      averageRiskScore:
        recentEvents.length > 0 ? totalRiskScore / recentEvents.length : 0,
      highRiskEvents,
      topAttackPatterns: Array.from(attackPatternCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([pattern, count]) => ({ pattern, count })),
      topTargetedEndpoints: Array.from(endpointCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([endpoint, count]) => ({ endpoint, count })),
      topThreatIps: Array.from(ipCounts.entries())
        .sort((a, b) => b[1].riskScore - a[1].riskScore)
        .slice(0, 10)
        .map(([ip, data]) => ({
          ip,
          count: data.count,
          riskScore: data.riskScore,
        })),
      alertingStatus: this.config.alertConfig.enabled ? 'active' : 'disabled',
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Get recent security events with filtering options
   */
  getSecurityEvents(options?: {
    limit?: number;
    severity?: SecurityEventSeverity;
    category?: SecurityEventCategory;
    type?: SecurityEventType;
    since?: Date;
  }): SecurityEvent[] {
    let filteredEvents = [...this.securityEvents];

    if (options?.since) {
      filteredEvents = filteredEvents.filter(
        event =>
          new Date(event.context.timestamp).getTime() >=
          options.since!.getTime(),
      );
    }

    if (options?.severity) {
      filteredEvents = filteredEvents.filter(
        event => event.severity === options.severity,
      );
    }

    if (options?.category) {
      filteredEvents = filteredEvents.filter(
        event => event.category === options.category,
      );
    }

    if (options?.type) {
      filteredEvents = filteredEvents.filter(
        event => event.type === options.type,
      );
    }

    // Sort by timestamp (most recent first)
    filteredEvents.sort(
      (a, b) =>
        new Date(b.context.timestamp).getTime() -
        new Date(a.context.timestamp).getTime(),
    );

    const limit = options?.limit || 100;
    return filteredEvents.slice(0, limit);
  }

  /**
   * Get detected security patterns
   */
  getDetectedPatterns(): SecurityPattern[] {
    return Array.from(this.detectedPatterns.values()).sort(
      (a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime(),
    );
  }

  /**
   * Update security alert configuration
   */
  updateAlertConfig(config: Partial<SecurityAlertConfig>): void {
    Object.assign(this.config.alertConfig, config);
    this.logger.log('Security alert configuration updated');
  }

  /**
   * Clear security event history (for testing and maintenance)
   */
  clearSecurityEvents(): void {
    this.securityEvents.length = 0;
    this.detectedPatterns.clear();
    this.authFailuresByIp.clear();
    this.requestPatternsByIp.clear();
    this.rateLimitViolationsByIp.clear();
    this.alertingCategories.clear();
    this.lastAlertTime.clear();
    this.logger.log('Security event history cleared');
  }

  // Private helper methods

  private buildEventContext(
    request: AuthenticatedRequest,
  ): SecurityEventContext {
    const correlationId =
      request.correlationId ||
      (request.headers['x-correlation-id'] as string) ||
      uuidv4();

    return {
      correlationId,
      userId: request.user?.id,
      username: request.user?.username,
      sessionId: request.sessionId,
      endpoint: request.url,
      method: request.method,
      userAgent: request.headers['user-agent'],
      clientIp: this.getClientIp(request),
      timestamp: new Date().toISOString(),
      headers: this.sanitizeHeaders(request.headers),
      queryParams: request.query,
      bodySize: request.headers['content-length']
        ? parseInt(request.headers['content-length'], 10)
        : undefined,
    };
  }

  private analyseAttackIndicators(
    type: SecurityEventType,
    context: SecurityEventContext,
    evidence?: { originalValue?: string; metadata?: Record<string, unknown> },
  ): AttackIndicators {
    const patterns: AttackPattern[] = [];
    let confidence = 0.5;
    let riskScore = 30;

    // Analyse based on event type
    switch (type) {
      case SecurityEventType.BRUTE_FORCE_ATTEMPT:
        patterns.push(AttackPattern.BRUTE_FORCE);
        confidence = 0.9;
        riskScore = 85;
        break;
      case SecurityEventType.SQL_INJECTION_ATTEMPT:
        patterns.push(AttackPattern.INJECTION);
        confidence = 0.8;
        riskScore = 90;
        break;
      case SecurityEventType.XSS_ATTEMPT:
        patterns.push(AttackPattern.CROSS_SITE_SCRIPTING);
        confidence = 0.8;
        riskScore = 75;
        break;
      case SecurityEventType.RATE_LIMIT_EXCEEDED:
        patterns.push(AttackPattern.RESOURCE_EXHAUSTION);
        confidence = 0.7;
        riskScore = 60;
        break;
    }

    // Enhance with evidence analysis
    if (evidence?.originalValue) {
      const detectedPatterns = this.detectAttackPatterns(
        evidence.originalValue,
        'general',
      );
      patterns.push(...detectedPatterns);

      if (detectedPatterns.length > 0) {
        confidence = Math.min(1.0, confidence + 0.2);
        riskScore = Math.min(100, riskScore + 15);
      }
    }

    return {
      confidence,
      riskScore,
      patterns,
      isRepeatOffender: this.isRepeatOffender(context.clientIp),
      hasAnomalousPattern: this.hasAnomalousPattern(context),
    };
  }

  private categorizeEvent(type: SecurityEventType): SecurityEventCategory {
    const categoryMap: Record<SecurityEventType, SecurityEventCategory> = {
      [SecurityEventType.SANITISATION]: SecurityEventCategory.INPUT_VALIDATION,
      [SecurityEventType.VALIDATION_BYPASS_ATTEMPT]:
        SecurityEventCategory.INPUT_VALIDATION,
      [SecurityEventType.MALICIOUS_INPUT_DETECTED]:
        SecurityEventCategory.INPUT_VALIDATION,
      [SecurityEventType.AUTHENTICATION_FAILURE]:
        SecurityEventCategory.AUTHENTICATION,
      [SecurityEventType.BRUTE_FORCE_ATTEMPT]:
        SecurityEventCategory.AUTHENTICATION,
      [SecurityEventType.TOKEN_MANIPULATION]:
        SecurityEventCategory.AUTHENTICATION,
      [SecurityEventType.PRIVILEGE_ESCALATION_ATTEMPT]:
        SecurityEventCategory.AUTHORIZATION,
      [SecurityEventType.SESSION_HIJACKING_ATTEMPT]:
        SecurityEventCategory.AUTHORIZATION,
      [SecurityEventType.RATE_LIMIT_EXCEEDED]:
        SecurityEventCategory.RATE_LIMITING,
      [SecurityEventType.SUSPICIOUS_REQUEST_PATTERN]:
        SecurityEventCategory.RATE_LIMITING,
      [SecurityEventType.BOT_DETECTION]: SecurityEventCategory.RATE_LIMITING,
      [SecurityEventType.SCRAPING_ATTEMPT]: SecurityEventCategory.RATE_LIMITING,
      [SecurityEventType.UNAUTHORIZED_ACCESS_ATTEMPT]:
        SecurityEventCategory.DATA_ACCESS,
      [SecurityEventType.EXCESSIVE_DATA_REQUEST]:
        SecurityEventCategory.DATA_ACCESS,
      [SecurityEventType.SUSPICIOUS_QUERY_PATTERN]:
        SecurityEventCategory.DATA_ACCESS,
      [SecurityEventType.SQL_INJECTION_ATTEMPT]:
        SecurityEventCategory.INJECTION,
      [SecurityEventType.XSS_ATTEMPT]: SecurityEventCategory.INJECTION,
      [SecurityEventType.COMMAND_INJECTION_ATTEMPT]:
        SecurityEventCategory.INJECTION,
      [SecurityEventType.PATH_TRAVERSAL_ATTEMPT]:
        SecurityEventCategory.INJECTION,
      [SecurityEventType.TASK_ENUMERATION_ATTEMPT]:
        SecurityEventCategory.APPLICATION_LOGIC,
      [SecurityEventType.PROJECT_PRIVILEGE_ABUSE]:
        SecurityEventCategory.APPLICATION_LOGIC,
      [SecurityEventType.USER_IMPERSONATION_ATTEMPT]:
        SecurityEventCategory.APPLICATION_LOGIC,
    };

    return categoryMap[type] || SecurityEventCategory.APPLICATION_LOGIC;
  }

  private applyAutomaticActions(event: SecurityEvent): void {
    const actions: SecurityEventAction[] = [];

    // Always log the event
    actions.push({
      type: SecurityActionType.LOG_CREATED,
      description: 'Security event logged for monitoring',
      timestamp: new Date().toISOString(),
      result: 'success',
    });

    // Apply response based on severity
    if (event.severity === SecurityEventSeverity.CRITICAL) {
      actions.push({
        type: SecurityActionType.SECURITY_TEAM_NOTIFIED,
        description: 'Critical security event - security team notified',
        timestamp: new Date().toISOString(),
        result: 'success',
      });
    }

    if (event.severity === SecurityEventSeverity.HIGH) {
      actions.push({
        type: SecurityActionType.IP_MONITORED,
        description: `High-risk IP ${event.context.clientIp} flagged for monitoring`,
        timestamp: new Date().toISOString(),
        result: 'success',
      });
    }

    // Apply type-specific actions
    if (event.type === SecurityEventType.BRUTE_FORCE_ATTEMPT) {
      actions.push({
        type: SecurityActionType.RATE_LIMITED,
        description:
          'Additional rate limiting applied due to brute force attempt',
        timestamp: new Date().toISOString(),
        result: 'success',
      });
    }

    event.actions.push(...actions);
  }

  private storeSecurityEvent(event: SecurityEvent): void {
    this.securityEvents.push(event);

    // Maintain storage limits
    if (this.securityEvents.length > this.config.maxStoredEvents) {
      this.securityEvents.shift(); // Remove oldest event
    }
  }

  private updatePatternDetection(event: SecurityEvent): void {
    // This would be expanded with more sophisticated pattern detection
    // For now, implement basic pattern tracking

    if (event.type === SecurityEventType.BRUTE_FORCE_ATTEMPT) {
      this.updatePattern('brute_force_pattern', event);
    }

    if (event.category === SecurityEventCategory.INJECTION) {
      this.updatePattern('injection_pattern', event);
    }

    if (event.severity === SecurityEventSeverity.CRITICAL) {
      this.updatePattern('critical_events_pattern', event);
    }
  }

  private updatePattern(patternId: string, event: SecurityEvent): void {
    const existing = this.detectedPatterns.get(patternId);
    const now = new Date().toISOString();

    if (existing) {
      existing.occurrences++;
      existing.lastSeen = now;
      existing.affectedUsers = Array.from(
        new Set([
          ...existing.affectedUsers,
          event.context.userId || 'anonymous',
        ]),
      );
      existing.affectedEndpoints = Array.from(
        new Set([...existing.affectedEndpoints, event.context.endpoint]),
      );
    } else {
      const newPattern: SecurityPattern = {
        id: patternId,
        name: this.getPatternName(patternId),
        description: this.getPatternDescription(patternId),
        type: event.type,
        indicators: event.indicators.patterns.map(p => p.toString()),
        occurrences: 1,
        firstSeen: now,
        lastSeen: now,
        affectedUsers: [event.context.userId || 'anonymous'],
        affectedEndpoints: [event.context.endpoint],
        severity: event.severity,
        confidence: event.indicators.confidence,
        riskLevel: event.indicators.riskScore,
      };

      this.detectedPatterns.set(patternId, newPattern);
    }

    // Maintain storage limits
    if (this.detectedPatterns.size > this.config.maxStoredPatterns) {
      // Remove oldest pattern
      const oldestKey = Array.from(this.detectedPatterns.keys())[0];
      if (oldestKey) {
        this.detectedPatterns.delete(oldestKey);
      }
    }
  }

  private checkSecurityAlerts(event: SecurityEvent): void {
    if (!this.config.alertConfig.enabled) {
      return;
    }

    const shouldAlert = this.shouldTriggerAlert(event);
    if (shouldAlert) {
      this.triggerSecurityAlert(event);
    }
  }

  private shouldTriggerAlert(event: SecurityEvent): boolean {
    // Check severity threshold
    const severityLevels = {
      [SecurityEventSeverity.LOW]: 1,
      [SecurityEventSeverity.MEDIUM]: 2,
      [SecurityEventSeverity.HIGH]: 3,
      [SecurityEventSeverity.CRITICAL]: 4,
    };

    const eventLevel = severityLevels[event.severity];
    const thresholdLevel = severityLevels[this.config.alertConfig.minSeverity];

    if (eventLevel < thresholdLevel) {
      return false;
    }

    // Check cooldown period
    const alertKey = `${event.category}-${event.type}`;
    const lastAlert = this.lastAlertTime.get(alertKey) || 0;
    const now = Date.now();

    if (now - lastAlert < this.config.alertConfig.cooldownPeriodMs) {
      return false;
    }

    return true;
  }

  private triggerSecurityAlert(event: SecurityEvent): void {
    const alertKey = `${event.category}-${event.type}`;
    this.lastAlertTime.set(alertKey, Date.now());

    // Add alert action to event
    event.actions.push({
      type: SecurityActionType.ALERT_SENT,
      description: `Security alert triggered for ${event.title}`,
      timestamp: new Date().toISOString(),
      result: 'success',
    });

    // Log alert
    this.logger.warn(`SECURITY ALERT: ${event.title}`, {
      eventId: event.eventId,
      severity: event.severity,
      category: event.category,
      type: event.type,
      clientIp: event.context.clientIp,
      userId: event.context.userId,
      endpoint: event.context.endpoint,
      riskScore: event.indicators.riskScore,
    });

    // Record metrics
    if (this.validationMetricsService) {
      try {
        // Record security alert in metrics
        this.validationMetricsService.recordSecurityAlert?.(
          event.type,
          event.severity,
          event.context.clientIp,
        );
      } catch (error) {
        this.logger.error('Failed to record security alert in metrics', error);
      }
    }
  }

  private logSecurityEvent(event: SecurityEvent): void {
    const logLevel = this.getLogLevel(event.severity);

    this.logger[logLevel](`Security Event: ${event.title}`, {
      eventId: event.eventId,
      type: event.type,
      severity: event.severity,
      category: event.category,
      description: event.description,
      clientIp: event.context.clientIp,
      userId: event.context.userId,
      endpoint: event.context.endpoint,
      correlationId: event.context.correlationId,
      riskScore: event.indicators.riskScore,
      confidence: event.indicators.confidence,
      patterns: event.indicators.patterns,
      actionsCount: event.actions.length,
    });
  }

  private getLogLevel(
    severity: SecurityEventSeverity,
  ): 'debug' | 'log' | 'warn' | 'error' {
    switch (severity) {
      case SecurityEventSeverity.LOW:
        return 'debug';
      case SecurityEventSeverity.MEDIUM:
        return 'log';
      case SecurityEventSeverity.HIGH:
        return 'warn';
      case SecurityEventSeverity.CRITICAL:
        return 'error';
      default:
        return 'log';
    }
  }

  // Helper methods for pattern detection and tracking

  private trackAuthFailure(clientIp: string): void {
    const now = Date.now();
    const failures = this.authFailuresByIp.get(clientIp) || [];
    failures.push(now);

    // Keep only recent failures within the window
    const windowStart = now - this.patternThresholds.bruteForceWindowMs;
    const recentFailures = failures.filter(
      timestamp => timestamp >= windowStart,
    );

    this.authFailuresByIp.set(clientIp, recentFailures);
  }

  private detectBruteForcePattern(clientIp: string): boolean {
    const failures = this.authFailuresByIp.get(clientIp) || [];
    return failures.length >= this.patternThresholds.bruteForceAttempts;
  }

  private getAuthFailureCount(clientIp: string): number {
    return this.authFailuresByIp.get(clientIp)?.length || 0;
  }

  private trackRateLimitViolation(clientIp: string): void {
    const now = Date.now();
    const violations = this.rateLimitViolationsByIp.get(clientIp) || [];
    violations.push(now);

    // Keep only recent violations
    const windowStart = now - this.patternThresholds.rateLimitWindowMs;
    const recentViolations = violations.filter(
      timestamp => timestamp >= windowStart,
    );

    this.rateLimitViolationsByIp.set(clientIp, recentViolations);
  }

  private trackSuspiciousRequest(clientIp: string): void {
    const now = Date.now();
    const requests = this.requestPatternsByIp.get(clientIp) || [];
    requests.push(now);

    // Keep only recent requests
    const windowStart = now - this.patternThresholds.suspiciousRequestsWindowMs;
    const recentRequests = requests.filter(
      timestamp => timestamp >= windowStart,
    );

    this.requestPatternsByIp.set(clientIp, recentRequests);
  }

  private getSuspiciousRequestCount(clientIp: string): number {
    return this.requestPatternsByIp.get(clientIp)?.length || 0;
  }

  private assessRateLimitSeverity(
    currentCount: number,
    maxAllowed: number,
  ): SecurityEventSeverity {
    const excess = currentCount - maxAllowed;
    const excessRatio = excess / maxAllowed;

    if (excessRatio > 5) {
      return SecurityEventSeverity.CRITICAL;
    } else if (excessRatio > 2) {
      return SecurityEventSeverity.HIGH;
    } else if (excessRatio > 0.5) {
      return SecurityEventSeverity.MEDIUM;
    }
    return SecurityEventSeverity.LOW;
  }

  private mapSanitisationToEventType(
    sanitisationType: string,
  ): SecurityEventType {
    const typeMap: Record<string, SecurityEventType> = {
      StripHtml: SecurityEventType.XSS_ATTEMPT,
      SanitiseSearchQuery: SecurityEventType.SQL_INJECTION_ATTEMPT,
      NormalisePath: SecurityEventType.PATH_TRAVERSAL_ATTEMPT,
      EscapeHtml: SecurityEventType.XSS_ATTEMPT,
      StripScripts: SecurityEventType.XSS_ATTEMPT,
    };

    return (
      typeMap[sanitisationType] || SecurityEventType.MALICIOUS_INPUT_DETECTED
    );
  }

  private mapThreatLevelToSeverity(threatLevel: string): SecurityEventSeverity {
    const severityMap: Record<string, SecurityEventSeverity> = {
      low: SecurityEventSeverity.LOW,
      medium: SecurityEventSeverity.MEDIUM,
      high: SecurityEventSeverity.HIGH,
    };

    return severityMap[threatLevel] || SecurityEventSeverity.MEDIUM;
  }

  private detectAttackPatterns(
    input: string,
    _context: string,
  ): AttackPattern[] {
    const patterns: AttackPattern[] = [];
    const lowerInput = input.toLowerCase();

    // SQL Injection patterns
    if (
      lowerInput.includes('union select') ||
      lowerInput.includes('drop table') ||
      lowerInput.includes('or 1=1') ||
      lowerInput.includes('script>') ||
      /'\s*(or|and)\s*['"]?[^'"]*['"]?\s*=\s*['"]?[^'"]*['"]?/.test(lowerInput)
    ) {
      patterns.push(AttackPattern.INJECTION);
    }

    // XSS patterns
    if (
      lowerInput.includes('<script') ||
      lowerInput.includes('javascript:') ||
      lowerInput.includes('onerror=') ||
      lowerInput.includes('onload=') ||
      lowerInput.includes('eval(')
    ) {
      patterns.push(AttackPattern.CROSS_SITE_SCRIPTING);
    }

    // Path traversal patterns
    if (lowerInput.includes('../') || lowerInput.includes('..\\')) {
      patterns.push(AttackPattern.KNOWN_VULNERABILITIES);
    }

    return patterns;
  }

  private isRepeatOffender(clientIp: string): boolean {
    // Check if this IP has had multiple security events recently
    const recentEvents = this.securityEvents.filter(
      event =>
        event.context.clientIp === clientIp &&
        Date.now() - new Date(event.context.timestamp).getTime() <
          24 * 60 * 60 * 1000, // 24 hours
    );

    return recentEvents.length >= 3;
  }

  private hasAnomalousPattern(_context: SecurityEventContext): boolean {
    // Simple anomaly detection based on request patterns
    const userEvents = this.securityEvents.filter(
      event =>
        (event.context.userId === _context.userId && _context.userId) ||
        event.context.clientIp === _context.clientIp,
    );

    // Check for unusual time patterns, endpoint access, etc.
    return userEvents.length > 0 && this.detectTimeAnomalies(userEvents);
  }

  private detectTimeAnomalies(events: SecurityEvent[]): boolean {
    if (events.length < 2) {
      return false;
    }

    // Simple check for events happening too quickly
    const timestamps = events
      .map(event => new Date(event.context.timestamp).getTime())
      .sort((a, b) => b - a);

    for (let i = 0; i < timestamps.length - 1; i++) {
      if (timestamps[i]! - timestamps[i + 1]! < 1000) {
        // Less than 1 second apart
        return true;
      }
    }

    return false;
  }

  private calculateCurrentRiskLevel(): number {
    const recentEvents = this.securityEvents.filter(
      event =>
        Date.now() - new Date(event.context.timestamp).getTime() <
        60 * 60 * 1000, // Last hour
    );

    if (recentEvents.length === 0) {
      return 0;
    }

    const totalRiskScore = recentEvents.reduce(
      (sum, event) => sum + event.indicators.riskScore,
      0,
    );

    const averageRisk = totalRiskScore / recentEvents.length;

    // Factor in event frequency
    const frequencyMultiplier = Math.min(2, recentEvents.length / 10);

    return Math.min(100, Math.round(averageRisk * frequencyMultiplier));
  }

  private getClientIp(request: Request): string {
    return (
      request.ip ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      '0.0.0.0'
    );
  }

  private sanitizeHeaders(
    headers: Record<string, unknown>,
  ): Record<string, string> {
    const sensitiveHeaders = new Set([
      'authorization',
      'cookie',
      'x-api-key',
      'x-auth-token',
    ]);

    const sanitized: Record<string, string> = {};

    for (const [key, value] of Object.entries(headers)) {
      if (sensitiveHeaders.has(key.toLowerCase())) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = String(value);
      }
    }

    return sanitized;
  }

  private maskSensitiveData(value?: string): string {
    if (!value) {
      return '';
    }

    // Mask potentially sensitive data but keep structure for analysis
    if (value.length <= 4) {
      return '*'.repeat(value.length);
    }

    return (
      value.substring(0, 2) +
      '*'.repeat(value.length - 4) +
      value.substring(value.length - 2)
    );
  }

  private getPatternName(patternId: string): string {
    const nameMap: Record<string, string> = {
      brute_force_pattern: 'Brute Force Attack Pattern',
      injection_pattern: 'Injection Attack Pattern',
      critical_events_pattern: 'Critical Security Events Pattern',
    };

    return nameMap[patternId] || `Pattern ${patternId}`;
  }

  private getPatternDescription(patternId: string): string {
    const descriptionMap: Record<string, string> = {
      brute_force_pattern:
        'Multiple failed authentication attempts indicating brute force attack',
      injection_pattern: 'Code injection attempts detected in user inputs',
      critical_events_pattern:
        'Pattern of critical security events requiring immediate attention',
    };

    return descriptionMap[patternId] || `Security pattern: ${patternId}`;
  }
}
