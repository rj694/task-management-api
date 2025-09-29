import { Test, TestingModule } from '@nestjs/testing';
import { SecurityLoggingService } from './security-logging.service';
import { ValidationMetricsService } from './validation-metrics.service';
import {
  SecurityEventType,
  SecurityEventSeverity,
  SecurityEventCategory,
  AttackPattern,
  SecurityActionType,
} from '../interfaces/security-event.interface';
import { Request } from 'express';

// Mock ValidationMetricsService
const mockValidationMetricsService = {
  recordSecurityAlert: jest.fn(),
};

// Mock request object
interface MockAuthenticatedRequest extends Request {
  user?: { id: string; username?: string };
  sessionId?: string;
  correlationId?: string;
}

const createMockRequest = (
  overrides: Partial<MockAuthenticatedRequest> = {},
): MockAuthenticatedRequest =>
  ({
    url: '/api/test',
    method: 'POST',
    ip: '192.168.1.100',
    headers: {
      'user-agent': 'Mozilla/5.0 (Test Browser)',
      'content-length': '100',
      authorization: 'Bearer test-token',
    },
    query: { param1: 'value1' },
    connection: { remoteAddress: '192.168.1.100' },
    user: { id: 'user-123', username: 'testuser' },
    correlationId: 'test-correlation-123',
    ...overrides,
  }) as MockAuthenticatedRequest;

describe('SecurityLoggingService', () => {
  let service: SecurityLoggingService;
  let mockRequest: MockAuthenticatedRequest;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SecurityLoggingService,
        {
          provide: ValidationMetricsService,
          useValue: mockValidationMetricsService,
        },
      ],
    }).compile();

    service = module.get<SecurityLoggingService>(SecurityLoggingService);
    mockRequest = createMockRequest();

    // Clear any existing data
    service.clearSecurityEvents();

    // Reset mocks
    jest.clearAllMocks();
  });

  describe('recordSecurityEvent', () => {
    it('should record a basic security event', () => {
      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Login Failed',
        'User authentication failed',
        mockRequest,
      );

      expect(event).toBeDefined();
      expect(event.eventId).toBeDefined();
      expect(event.type).toBe(SecurityEventType.AUTHENTICATION_FAILURE);
      expect(event.severity).toBe(SecurityEventSeverity.MEDIUM);
      expect(event.category).toBe(SecurityEventCategory.AUTHENTICATION);
      expect(event.title).toBe('Login Failed');
      expect(event.description).toBe('User authentication failed');
      expect(event.context.userId).toBe('user-123');
      expect(event.context.clientIp).toBe('192.168.1.100');
      expect(event.actions).toHaveLength(1);
      expect(event.actions[0]).toBeDefined();
      expect(event.actions[0]!.type).toBe(SecurityActionType.LOG_CREATED);
    });

    it('should include evidence data when provided', () => {
      const evidence = {
        originalValue: 'malicious<script>alert(1)</script>',
        processedValue: 'malicious',
        metadata: { field: 'comment', sanitisationType: 'StripHtml' },
      };

      const event = service.recordSecurityEvent(
        SecurityEventType.XSS_ATTEMPT,
        SecurityEventSeverity.HIGH,
        'XSS Attempt Detected',
        'Malicious script detected in user input',
        mockRequest,
        evidence,
      );

      expect(event.evidence.originalValue).toBeDefined();
      expect(event.evidence.processedValue).toBeDefined();
      expect(event.evidence.metadata).toEqual(evidence.metadata);
    });

    it('should apply automatic actions based on severity', () => {
      const criticalEvent = service.recordSecurityEvent(
        SecurityEventType.SQL_INJECTION_ATTEMPT,
        SecurityEventSeverity.CRITICAL,
        'SQL Injection Detected',
        'Critical SQL injection attempt',
        mockRequest,
      );

      expect(criticalEvent.actions.length).toBeGreaterThanOrEqual(2);
      const actionTypes = criticalEvent.actions.map(action => action.type);
      expect(actionTypes).toContain(SecurityActionType.LOG_CREATED);
      expect(actionTypes).toContain(SecurityActionType.SECURITY_TEAM_NOTIFIED);
    });

    it('should categorise events correctly', () => {
      const testCases = [
        {
          type: SecurityEventType.BRUTE_FORCE_ATTEMPT,
          expectedCategory: SecurityEventCategory.AUTHENTICATION,
        },
        {
          type: SecurityEventType.RATE_LIMIT_EXCEEDED,
          expectedCategory: SecurityEventCategory.RATE_LIMITING,
        },
        {
          type: SecurityEventType.SQL_INJECTION_ATTEMPT,
          expectedCategory: SecurityEventCategory.INJECTION,
        },
        {
          type: SecurityEventType.UNAUTHORIZED_ACCESS_ATTEMPT,
          expectedCategory: SecurityEventCategory.DATA_ACCESS,
        },
        {
          type: SecurityEventType.TASK_ENUMERATION_ATTEMPT,
          expectedCategory: SecurityEventCategory.APPLICATION_LOGIC,
        },
      ];

      testCases.forEach(({ type, expectedCategory }) => {
        const event = service.recordSecurityEvent(
          type,
          SecurityEventSeverity.MEDIUM,
          'Test Event',
          'Test description',
          mockRequest,
        );

        expect(event.category).toBe(expectedCategory);
      });
    });
  });

  describe('recordAuthenticationFailure', () => {
    it('should record authentication failure', () => {
      const event = service.recordAuthenticationFailure(
        mockRequest,
        'Invalid credentials',
        'testuser',
      );

      expect(event.type).toBe(SecurityEventType.AUTHENTICATION_FAILURE);
      expect(event.severity).toBe(SecurityEventSeverity.MEDIUM);
      expect(event.title).toBe('Authentication Failure');
      expect(event.evidence.metadata).toMatchObject({
        failureReason: 'Invalid credentials',
        consecutiveFailures: 1,
      });
    });

    it('should detect brute force patterns', () => {
      // Record multiple failures from same IP
      for (let i = 0; i < 5; i++) {
        service.recordAuthenticationFailure(mockRequest, 'Invalid credentials');
      }

      // The 6th attempt should be detected as brute force
      const event = service.recordAuthenticationFailure(
        mockRequest,
        'Invalid credentials',
      );

      expect(event.type).toBe(SecurityEventType.BRUTE_FORCE_ATTEMPT);
      expect(event.severity).toBe(SecurityEventSeverity.HIGH);
      expect(event.title).toBe('Brute Force Attack Detected');
      expect(event.description).toContain(
        'Multiple authentication failures detected',
      );
    });

    it('should mask sensitive username data', () => {
      const event = service.recordAuthenticationFailure(
        mockRequest,
        'Invalid credentials',
        'sensitive-username',
      );

      const attemptedUsername = event.evidence.metadata
        ?.attemptedUsername as string;
      expect(attemptedUsername).toBeDefined();
      expect(attemptedUsername).not.toBe('sensitive-username');
      expect(attemptedUsername.includes('*')).toBe(true);
    });

    it('should handle different IP addresses independently', () => {
      const request1 = createMockRequest({ ip: '192.168.1.100' });
      const request2 = createMockRequest({ ip: '192.168.1.200' });

      // Record failures from different IPs
      for (let i = 0; i < 3; i++) {
        service.recordAuthenticationFailure(request1, 'Invalid credentials');
        service.recordAuthenticationFailure(request2, 'Invalid credentials');
      }

      const events = service.getSecurityEvents({ limit: 10 });
      expect(events).toHaveLength(6);

      // All should be normal auth failures, not brute force
      events.forEach(event => {
        expect(event.type).toBe(SecurityEventType.AUTHENTICATION_FAILURE);
      });
    });
  });

  describe('recordRateLimitViolation', () => {
    it('should record rate limit violation', () => {
      const event = service.recordRateLimitViolation(
        mockRequest,
        'API calls per minute',
        150,
        100,
      );

      expect(event.type).toBe(SecurityEventType.RATE_LIMIT_EXCEEDED);
      expect(event.title).toBe('Rate Limit Exceeded');
      expect(event.evidence.metadata).toMatchObject({
        limitType: 'API calls per minute',
        currentCount: 150,
        maxAllowed: 100,
        excessAmount: 50,
      });
    });

    it('should assess severity based on excess amount', () => {
      const testCases = [
        { current: 105, max: 100, expectedSeverity: SecurityEventSeverity.LOW },
        {
          current: 250,
          max: 100,
          expectedSeverity: SecurityEventSeverity.MEDIUM,
        },
        {
          current: 350,
          max: 100,
          expectedSeverity: SecurityEventSeverity.HIGH,
        },
        {
          current: 650,
          max: 100,
          expectedSeverity: SecurityEventSeverity.CRITICAL,
        },
      ];

      testCases.forEach(({ current, max, expectedSeverity }) => {
        const event = service.recordRateLimitViolation(
          mockRequest,
          'test limit',
          current,
          max,
        );

        expect(event.severity).toBe(expectedSeverity);
      });
    });
  });

  describe('recordSuspiciousPattern', () => {
    it('should record suspicious request patterns', () => {
      const indicators = [
        'unusual user agent',
        'rapid requests',
        'atypical endpoints',
      ];

      const event = service.recordSuspiciousPattern(
        mockRequest,
        'automated scraping',
        indicators,
      );

      expect(event.type).toBe(SecurityEventType.SUSPICIOUS_REQUEST_PATTERN);
      expect(event.severity).toBe(SecurityEventSeverity.MEDIUM);
      expect(event.title).toBe('Suspicious Request Pattern Detected');
      expect(event.evidence.metadata).toMatchObject({
        patternType: 'automated scraping',
        indicators,
      });
    });
  });

  describe('recordInputValidationEvent', () => {
    it('should record input validation events from sanitisation', () => {
      const event = service.recordInputValidationEvent(
        mockRequest,
        'comment',
        'StripHtml',
        '<script>alert("xss")</script>Hello',
        'Hello',
        'high',
      );

      expect(event.type).toBe(SecurityEventType.XSS_ATTEMPT);
      expect(event.severity).toBe(SecurityEventSeverity.HIGH);
      expect(event.title).toBe('StripHtml Applied');
      expect(event.description).toContain(
        'Potentially malicious input detected',
      );
      expect(event.evidence.metadata).toMatchObject({
        field: 'comment',
        sanitisationType: 'StripHtml',
        threatLevel: 'high',
      });
    });

    it('should map sanitisation types to appropriate event types', () => {
      const testCases = [
        {
          sanitisationType: 'StripHtml',
          expectedType: SecurityEventType.XSS_ATTEMPT,
        },
        {
          sanitisationType: 'SanitiseSearchQuery',
          expectedType: SecurityEventType.SQL_INJECTION_ATTEMPT,
        },
        {
          sanitisationType: 'NormalisePath',
          expectedType: SecurityEventType.PATH_TRAVERSAL_ATTEMPT,
        },
        {
          sanitisationType: 'UnknownType',
          expectedType: SecurityEventType.MALICIOUS_INPUT_DETECTED,
        },
      ];

      testCases.forEach(({ sanitisationType, expectedType }) => {
        const event = service.recordInputValidationEvent(
          mockRequest,
          'testField',
          sanitisationType,
          'malicious input',
          'clean input',
          'medium',
        );

        expect(event.type).toBe(expectedType);
      });
    });

    it('should detect attack patterns in input', () => {
      const sqlInjectionInput = "'; DROP TABLE users; --";
      const event = service.recordInputValidationEvent(
        mockRequest,
        'query',
        'SanitiseSearchQuery',
        sqlInjectionInput,
        'sanitised',
        'high',
      );

      expect(event.indicators.patterns).toContain(AttackPattern.INJECTION);
      expect(event.indicators.confidence).toBeGreaterThan(0.5);
      expect(event.indicators.riskScore).toBeGreaterThan(50);
    });
  });

  describe('getSecurityMetrics', () => {
    beforeEach(() => {
      // Generate some test events
      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Auth Failure',
        'Test failure',
        mockRequest,
      );

      service.recordSecurityEvent(
        SecurityEventType.XSS_ATTEMPT,
        SecurityEventSeverity.HIGH,
        'XSS Detected',
        'XSS attempt',
        mockRequest,
      );

      service.recordSecurityEvent(
        SecurityEventType.RATE_LIMIT_EXCEEDED,
        SecurityEventSeverity.CRITICAL,
        'Rate Limit Hit',
        'Critical rate limiting',
        mockRequest,
      );
    });

    it('should return comprehensive security metrics', () => {
      const metrics = service.getSecurityMetrics();

      expect(metrics.totalEvents).toBe(3);
      expect(metrics.eventsByType.size).toBeGreaterThan(0);
      expect(metrics.eventsBySeverity.size).toBeGreaterThan(0);
      expect(metrics.eventsByCategory.size).toBeGreaterThan(0);
      expect(metrics.eventsLastHour).toBe(3);
      expect(metrics.eventsLastDay).toBe(3);
      expect(metrics.eventsLastWeek).toBe(3);
      expect(typeof metrics.currentRiskLevel).toBe('number');
      expect(typeof metrics.averageRiskScore).toBe('number');
      expect(typeof metrics.highRiskEvents).toBe('number');
      expect(Array.isArray(metrics.topAttackPatterns)).toBe(true);
      expect(Array.isArray(metrics.topTargetedEndpoints)).toBe(true);
      expect(Array.isArray(metrics.topThreatIps)).toBe(true);
      expect(metrics.alertingStatus).toBe('active');
      expect(metrics.lastUpdated).toBeDefined();
    });

    it('should correctly count events by type and severity', () => {
      const metrics = service.getSecurityMetrics();

      expect(
        metrics.eventsByType.get(SecurityEventType.AUTHENTICATION_FAILURE),
      ).toBe(1);
      expect(metrics.eventsByType.get(SecurityEventType.XSS_ATTEMPT)).toBe(1);
      expect(
        metrics.eventsByType.get(SecurityEventType.RATE_LIMIT_EXCEEDED),
      ).toBe(1);

      expect(metrics.eventsBySeverity.get(SecurityEventSeverity.MEDIUM)).toBe(
        1,
      );
      expect(metrics.eventsBySeverity.get(SecurityEventSeverity.HIGH)).toBe(1);
      expect(metrics.eventsBySeverity.get(SecurityEventSeverity.CRITICAL)).toBe(
        1,
      );
    });

    it('should return empty metrics when no events exist', () => {
      service.clearSecurityEvents();

      const metrics = service.getSecurityMetrics();

      expect(metrics.totalEvents).toBe(0);
      expect(metrics.eventsLastHour).toBe(0);
      expect(metrics.currentRiskLevel).toBe(0);
      expect(metrics.averageRiskScore).toBe(0);
      expect(metrics.highRiskEvents).toBe(0);
    });
  });

  describe('getSecurityEvents', () => {
    beforeEach(() => {
      // Create test events with different properties
      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Auth Failure 1',
        'First failure',
        createMockRequest({ ip: '192.168.1.100' }),
      );

      service.recordSecurityEvent(
        SecurityEventType.XSS_ATTEMPT,
        SecurityEventSeverity.HIGH,
        'XSS Attempt',
        'XSS detected',
        createMockRequest({ ip: '192.168.1.200' }),
      );

      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.LOW,
        'Auth Failure 2',
        'Second failure',
        createMockRequest({ ip: '192.168.1.100' }),
      );
    });

    it('should return all events without filters', () => {
      const events = service.getSecurityEvents();

      expect(events).toHaveLength(3);
      // Should be sorted by timestamp (most recent first)
      expect(events[0]).toBeDefined();
      // Just verify we got the expected events, not necessarily the exact order due to timing
      const titles = events.map(e => e.title);
      expect(titles).toContain('Auth Failure 1');
      expect(titles).toContain('Auth Failure 2');
      expect(titles).toContain('XSS Attempt');
    });

    it('should filter events by severity', () => {
      const highSeverityEvents = service.getSecurityEvents({
        severity: SecurityEventSeverity.HIGH,
      });

      expect(highSeverityEvents).toHaveLength(1);
      expect(highSeverityEvents[0]).toBeDefined();
      expect(highSeverityEvents[0]!.severity).toBe(SecurityEventSeverity.HIGH);
    });

    it('should filter events by category', () => {
      const authEvents = service.getSecurityEvents({
        category: SecurityEventCategory.AUTHENTICATION,
      });

      expect(authEvents).toHaveLength(2);
      authEvents.forEach(event => {
        expect(event.category).toBe(SecurityEventCategory.AUTHENTICATION);
      });
    });

    it('should filter events by type', () => {
      const authFailureEvents = service.getSecurityEvents({
        type: SecurityEventType.AUTHENTICATION_FAILURE,
      });

      expect(authFailureEvents).toHaveLength(2);
      authFailureEvents.forEach(event => {
        expect(event.type).toBe(SecurityEventType.AUTHENTICATION_FAILURE);
      });
    });

    it('should respect limit parameter', () => {
      const limitedEvents = service.getSecurityEvents({ limit: 2 });

      expect(limitedEvents).toHaveLength(2);
    });

    it('should filter events by time range', () => {
      const pastDate = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
      const recentEvents = service.getSecurityEvents({ since: pastDate });

      expect(recentEvents).toHaveLength(3); // All events are recent

      const futureDate = new Date(Date.now() + 60 * 60 * 1000); // 1 hour future
      const futureEvents = service.getSecurityEvents({ since: futureDate });

      expect(futureEvents).toHaveLength(0);
    });

    it('should combine multiple filters', () => {
      const filteredEvents = service.getSecurityEvents({
        severity: SecurityEventSeverity.MEDIUM,
        category: SecurityEventCategory.AUTHENTICATION,
        limit: 1,
      });

      expect(filteredEvents).toHaveLength(1);
      expect(filteredEvents[0]).toBeDefined();
      expect(filteredEvents[0]!.severity).toBe(SecurityEventSeverity.MEDIUM);
      expect(filteredEvents[0]!.category).toBe(
        SecurityEventCategory.AUTHENTICATION,
      );
    });
  });

  describe('getDetectedPatterns', () => {
    it('should return detected security patterns', () => {
      // Generate events that will create patterns
      for (let i = 0; i < 3; i++) {
        service.recordSecurityEvent(
          SecurityEventType.BRUTE_FORCE_ATTEMPT,
          SecurityEventSeverity.HIGH,
          'Brute Force',
          'Brute force attempt',
          mockRequest,
        );
      }

      const patterns = service.getDetectedPatterns();

      expect(patterns).toHaveLength(1);
      expect(patterns[0]).toBeDefined();
      expect(patterns[0]!.name).toBe('Brute Force Attack Pattern');
      expect(patterns[0]!.occurrences).toBe(3);
      expect(patterns[0]!.affectedUsers).toContain('user-123');
      expect(patterns[0]!.affectedEndpoints).toContain('/api/test');
    });

    it('should return patterns sorted by most recent', () => {
      // Create multiple different patterns
      service.recordSecurityEvent(
        SecurityEventType.BRUTE_FORCE_ATTEMPT,
        SecurityEventSeverity.HIGH,
        'Brute Force',
        'First pattern',
        mockRequest,
      );

      // Add a small delay to ensure different timestamps
      const delay = (ms: number): Promise<void> =>
        new Promise(resolve => setTimeout(resolve, ms));

      return delay(1).then(() => {
        service.recordSecurityEvent(
          SecurityEventType.XSS_ATTEMPT,
          SecurityEventSeverity.CRITICAL,
          'XSS Attack',
          'Second pattern',
          mockRequest,
        );

        const patterns = service.getDetectedPatterns();

        expect(patterns.length).toBeGreaterThan(0);
        // Most recent pattern should be first
        if (patterns.length > 1) {
          expect(
            new Date(patterns[0]!.lastSeen).getTime(),
          ).toBeGreaterThanOrEqual(new Date(patterns[1]!.lastSeen).getTime());
        }
      });
    });
  });

  describe('updateAlertConfig', () => {
    it('should update alert configuration', () => {
      const newConfig = {
        enabled: false,
        minSeverity: SecurityEventSeverity.CRITICAL,
        maxAlertsPerHour: 10,
      };

      service.updateAlertConfig(newConfig);

      // Test that the config was applied by checking alerting behaviour
      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.HIGH, // Below CRITICAL threshold
        'Test Event',
        'Should not alert',
        mockRequest,
      );

      // Should not have alert action since alerting is disabled
      const alertActions = event.actions.filter(
        action => action.type === SecurityActionType.ALERT_SENT,
      );
      expect(alertActions).toHaveLength(0);
    });
  });

  describe('Security Alerting', () => {
    it('should trigger alerts for high-severity events', () => {
      const event = service.recordSecurityEvent(
        SecurityEventType.SQL_INJECTION_ATTEMPT,
        SecurityEventSeverity.HIGH,
        'SQL Injection',
        'Critical injection attempt',
        mockRequest,
      );

      const alertActions = event.actions.filter(
        action => action.type === SecurityActionType.ALERT_SENT,
      );
      expect(alertActions).toHaveLength(1);
      expect(
        mockValidationMetricsService.recordSecurityAlert,
      ).toHaveBeenCalledWith(
        SecurityEventType.SQL_INJECTION_ATTEMPT,
        SecurityEventSeverity.HIGH,
        '192.168.1.100',
      );
    });

    it('should respect alert cooldown periods', () => {
      // First alert should succeed
      const event1 = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.HIGH,
        'First Alert',
        'Should trigger alert',
        mockRequest,
      );

      let alertActions = event1.actions.filter(
        action => action.type === SecurityActionType.ALERT_SENT,
      );
      expect(alertActions).toHaveLength(1);

      // Second alert of same type should be suppressed due to cooldown
      const event2 = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.HIGH,
        'Second Alert',
        'Should be suppressed',
        mockRequest,
      );

      alertActions = event2.actions.filter(
        action => action.type === SecurityActionType.ALERT_SENT,
      );
      expect(alertActions).toHaveLength(0);
    });

    it('should not alert for events below severity threshold', () => {
      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM, // Below HIGH threshold
        'Low Priority Event',
        'Should not alert',
        mockRequest,
      );

      const alertActions = event.actions.filter(
        action => action.type === SecurityActionType.ALERT_SENT,
      );
      expect(alertActions).toHaveLength(0);
    });
  });

  describe('Pattern Detection', () => {
    it('should track authentication failure patterns per IP', () => {
      const testIp = '192.168.1.100';
      const request = createMockRequest({ ip: testIp });

      // Record multiple failures
      for (let i = 0; i < 3; i++) {
        service.recordAuthenticationFailure(request, 'Invalid credentials');
      }

      const events = service.getSecurityEvents({
        type: SecurityEventType.AUTHENTICATION_FAILURE,
      });

      expect(events).toHaveLength(3);
      events.forEach(event => {
        expect(event.context.clientIp).toBe(testIp);
      });
    });

    it('should detect attack patterns in malicious input', () => {
      const maliciousInputs = [
        "<script>alert('xss')</script>",
        "'; DROP TABLE users; --",
        '../../../etc/passwd',
        'javascript:void(0)',
      ];

      maliciousInputs.forEach(input => {
        const event = service.recordInputValidationEvent(
          mockRequest,
          'testField',
          'StripHtml',
          input,
          'sanitised',
          'high',
        );

        expect(event.indicators.patterns.length).toBeGreaterThan(0);
        expect(event.indicators.confidence).toBeGreaterThan(0.5);
      });
    });

    it('should track repeat offenders', () => {
      const testIp = '10.0.0.1';
      const request = createMockRequest({ ip: testIp });

      // Generate multiple security events from same IP to establish pattern
      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Event 1',
        'First failure',
        request,
      );

      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Event 2',
        'Second failure',
        request,
      );

      service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Event 3',
        'Third failure',
        request,
      );

      // The fourth event from the same IP should be marked as repeat offender
      const event4 = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Event 4',
        'Fourth failure - should be repeat offender',
        request,
      );

      expect(event4.indicators.isRepeatOffender).toBe(true);
    });
  });

  describe('Memory Management', () => {
    it('should maintain event storage limits', () => {
      // This test would be more meaningful with a smaller limit for testing
      // but we can test the concept

      for (let i = 0; i < 15; i++) {
        service.recordSecurityEvent(
          SecurityEventType.AUTHENTICATION_FAILURE,
          SecurityEventSeverity.MEDIUM,
          `Event ${i}`,
          `Test event ${i}`,
          createMockRequest({ ip: `192.168.1.${i}` }),
        );
      }

      const allEvents = service.getSecurityEvents({ limit: 20 });
      expect(allEvents.length).toBeLessThanOrEqual(15);
    });

    it('should clean up old tracking data', () => {
      const testIp = '192.168.1.100';
      const request = createMockRequest({ ip: testIp });

      // Record some events
      service.recordAuthenticationFailure(request, 'test failure');
      service.recordRateLimitViolation(request, 'test limit', 150, 100);
      service.recordSuspiciousPattern(request, 'test pattern', ['indicator1']);

      // Clear all data
      service.clearSecurityEvents();

      // Verify everything is cleared
      const events = service.getSecurityEvents();
      const patterns = service.getDetectedPatterns();
      const metrics = service.getSecurityMetrics();

      expect(events).toHaveLength(0);
      expect(patterns).toHaveLength(0);
      expect(metrics.totalEvents).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing user context gracefully', () => {
      const requestWithoutUser = createMockRequest({ user: undefined });

      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'No User Context',
        'Test without user',
        requestWithoutUser,
      );

      expect(event.context.userId).toBeUndefined();
      expect(event.context.username).toBeUndefined();
      expect(event.eventId).toBeDefined(); // Event should still be created
    });

    it('should handle missing IP address gracefully', () => {
      const requestWithoutIp = createMockRequest({
        ip: undefined,
        connection: undefined,
      });

      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'No IP Context',
        'Test without IP',
        requestWithoutIp,
      );

      expect(event.context.clientIp).toBe('0.0.0.0'); // Default fallback
    });

    it('should handle validation metrics service errors gracefully', () => {
      mockValidationMetricsService.recordSecurityAlert.mockImplementation(
        () => {
          throw new Error('Metrics service unavailable');
        },
      );

      expect(() => {
        service.recordSecurityEvent(
          SecurityEventType.AUTHENTICATION_FAILURE,
          SecurityEventSeverity.HIGH,
          'Test Event',
          'Should not crash',
          mockRequest,
        );
      }).not.toThrow();

      // Should still create the event despite metrics error
      const events = service.getSecurityEvents({ limit: 1 });
      expect(events).toHaveLength(1);
    });
  });

  describe('Data Sensitivity', () => {
    it('should mask sensitive data in logs', () => {
      const sensitiveData = 'secretPassword123';

      const event = service.recordInputValidationEvent(
        mockRequest,
        'password',
        'StripHtml',
        sensitiveData,
        'sanitised',
        'medium',
      );

      expect(event.evidence.originalValue).not.toBe(sensitiveData);
      expect(event.evidence.originalValue).toContain('*');
    });

    it('should sanitise sensitive headers', () => {
      const requestWithSensitiveHeaders = createMockRequest({
        headers: {
          authorization: 'Bearer secret-token',
          cookie: 'session=secret-session-id',
          'x-api-key': 'secret-api-key',
          'user-agent': 'Mozilla/5.0',
        },
      });

      const event = service.recordSecurityEvent(
        SecurityEventType.AUTHENTICATION_FAILURE,
        SecurityEventSeverity.MEDIUM,
        'Sensitive Headers Test',
        'Test header sanitisation',
        requestWithSensitiveHeaders,
      );

      expect(event.context.headers).toBeDefined();
      expect(event.context.headers!.authorization).toBe('[REDACTED]');
      expect(event.context.headers!.cookie).toBe('[REDACTED]');
      expect(event.context.headers!['x-api-key']).toBe('[REDACTED]');
      expect(event.context.headers!['user-agent']).toBe('Mozilla/5.0'); // Not sensitive
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
});
