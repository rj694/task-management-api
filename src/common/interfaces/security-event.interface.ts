/**
 * Enhanced Security Event Interfaces
 *
 * Provides comprehensive security event classification, logging, and monitoring
 * capabilities beyond basic sanitisation events. Enables production-ready
 * security monitoring, threat detection, and audit trail functionality.
 */

/**
 * Security event types for comprehensive threat monitoring
 */
export enum SecurityEventType {
  // Input validation and sanitisation
  SANITISATION = 'sanitisation',
  VALIDATION_BYPASS_ATTEMPT = 'validation_bypass_attempt',
  MALICIOUS_INPUT_DETECTED = 'malicious_input_detected',

  // Authentication and authorisation
  AUTHENTICATION_FAILURE = 'authentication_failure',
  BRUTE_FORCE_ATTEMPT = 'brute_force_attempt',
  TOKEN_MANIPULATION = 'token_manipulation',
  PRIVILEGE_ESCALATION_ATTEMPT = 'privilege_escalation_attempt',
  SESSION_HIJACKING_ATTEMPT = 'session_hijacking_attempt',

  // Rate limiting and abuse
  RATE_LIMIT_EXCEEDED = 'rate_limit_exceeded',
  SUSPICIOUS_REQUEST_PATTERN = 'suspicious_request_pattern',
  BOT_DETECTION = 'bot_detection',
  SCRAPING_ATTEMPT = 'scraping_attempt',

  // Data access patterns
  UNAUTHORIZED_ACCESS_ATTEMPT = 'unauthorized_access_attempt',
  EXCESSIVE_DATA_REQUEST = 'excessive_data_request',
  SUSPICIOUS_QUERY_PATTERN = 'suspicious_query_pattern',

  // Infrastructure threats
  SQL_INJECTION_ATTEMPT = 'sql_injection_attempt',
  XSS_ATTEMPT = 'xss_attempt',
  COMMAND_INJECTION_ATTEMPT = 'command_injection_attempt',
  PATH_TRAVERSAL_ATTEMPT = 'path_traversal_attempt',

  // Application-specific threats
  TASK_ENUMERATION_ATTEMPT = 'task_enumeration_attempt',
  PROJECT_PRIVILEGE_ABUSE = 'project_privilege_abuse',
  USER_IMPERSONATION_ATTEMPT = 'user_impersonation_attempt',
}

/**
 * Security event severity levels for threat assessment
 */
export enum SecurityEventSeverity {
  LOW = 'low', // Informational, requires monitoring
  MEDIUM = 'medium', // Suspicious activity, requires investigation
  HIGH = 'high', // Confirmed threat, requires immediate action
  CRITICAL = 'critical', // Active attack, requires emergency response
}

/**
 * Security event categories for organisation and filtering
 */
export enum SecurityEventCategory {
  INPUT_VALIDATION = 'input_validation',
  AUTHENTICATION = 'authentication',
  AUTHORIZATION = 'authorization',
  RATE_LIMITING = 'rate_limiting',
  DATA_ACCESS = 'data_access',
  INJECTION = 'injection',
  APPLICATION_LOGIC = 'application_logic',
}

/**
 * Attack pattern classification for threat intelligence
 */
export enum AttackPattern {
  // OWASP Top 10 patterns
  INJECTION = 'injection',
  BROKEN_AUTHENTICATION = 'broken_authentication',
  SENSITIVE_DATA_EXPOSURE = 'sensitive_data_exposure',
  XML_EXTERNAL_ENTITIES = 'xml_external_entities',
  BROKEN_ACCESS_CONTROL = 'broken_access_control',
  SECURITY_MISCONFIGURATION = 'security_misconfiguration',
  CROSS_SITE_SCRIPTING = 'cross_site_scripting',
  INSECURE_DESERIALISATION = 'insecure_deserialisation',
  KNOWN_VULNERABILITIES = 'known_vulnerabilities',
  INSUFFICIENT_LOGGING = 'insufficient_logging',

  // Common attack patterns
  BRUTE_FORCE = 'brute_force',
  CREDENTIAL_STUFFING = 'credential_stuffing',
  SESSION_FIXATION = 'session_fixation',
  PARAMETER_POLLUTION = 'parameter_pollution',
  CLICKJACKING = 'clickjacking',
  CSRF = 'csrf',

  // Automated threats
  BOT_AUTOMATION = 'bot_automation',
  SCRAPING = 'scraping',
  ACCOUNT_ENUMERATION = 'account_enumeration',
  RESOURCE_EXHAUSTION = 'resource_exhaustion',
}

/**
 * Security event context for rich threat analysis
 */
export interface SecurityEventContext {
  /** Request correlation ID for tracing */
  correlationId: string;

  /** User context if available */
  userId?: string;
  username?: string;
  sessionId?: string;

  /** Request context */
  endpoint: string;
  method: string;
  userAgent?: string;

  /** Network context */
  clientIp: string;
  country?: string;
  isp?: string;
  isProxy?: boolean;
  isTor?: boolean;

  /** Timing context */
  timestamp: string;
  requestDuration?: number;

  /** Application context */
  projectId?: string;
  taskId?: string;

  /** Additional metadata */
  headers?: Record<string, string>;
  queryParams?: Record<string, unknown>;
  bodySize?: number;
}

/**
 * Attack indicators for threat intelligence
 */
export interface AttackIndicators {
  /** Confidence score of attack detection (0-1) */
  confidence: number;

  /** Risk score based on severity and context (0-100) */
  riskScore: number;

  /** Attack patterns detected */
  patterns: AttackPattern[];

  /** Threat intelligence indicators */
  isMaliciousIp?: boolean;
  isKnownBot?: boolean;
  hasKnownMalware?: boolean;

  /** Behavioural indicators */
  isRepeatOffender?: boolean;
  hasAnomalousPattern?: boolean;
  exceedsNormalUsage?: boolean;
}

/**
 * Comprehensive security event for enhanced monitoring
 */
export interface SecurityEvent {
  /** Unique event identifier */
  eventId: string;

  /** Event classification */
  type: SecurityEventType;
  severity: SecurityEventSeverity;
  category: SecurityEventCategory;

  /** Event details */
  title: string;
  description: string;

  /** Threat analysis */
  indicators: AttackIndicators;

  /** Event context */
  context: SecurityEventContext;

  /** Evidence data */
  evidence: {
    /** Original request data */
    originalValue?: string;
    /** Sanitised or processed value */
    processedValue?: string;
    /** Additional evidence */
    metadata?: Record<string, unknown>;
  };

  /** Response actions taken */
  actions: SecurityEventAction[];

  /** Related events for correlation */
  relatedEventIds?: string[];
}

/**
 * Actions taken in response to security events
 */
export interface SecurityEventAction {
  /** Action type */
  type: SecurityActionType;

  /** Action description */
  description: string;

  /** When action was taken */
  timestamp: string;

  /** Action result */
  result: 'success' | 'failure' | 'partial';

  /** Additional action details */
  details?: Record<string, unknown>;
}

/**
 * Security response action types
 */
export enum SecurityActionType {
  // Immediate response
  REQUEST_BLOCKED = 'request_blocked',
  INPUT_SANITISED = 'input_sanitised',
  RATE_LIMITED = 'rate_limited',
  SESSION_TERMINATED = 'session_terminated',

  // Monitoring actions
  ALERT_SENT = 'alert_sent',
  LOG_CREATED = 'log_created',
  METRICS_RECORDED = 'metrics_recorded',

  // Investigation actions
  USER_FLAGGED = 'user_flagged',
  IP_MONITORED = 'ip_monitored',
  PATTERN_RECORDED = 'pattern_recorded',

  // Administrative actions
  ACCOUNT_LOCKED = 'account_locked',
  IP_BANNED = 'ip_banned',
  SECURITY_TEAM_NOTIFIED = 'security_team_notified',
  INCIDENT_CREATED = 'incident_created',
}

/**
 * Security pattern detection result
 */
export interface SecurityPattern {
  /** Pattern identifier */
  id: string;

  /** Pattern name and description */
  name: string;
  description: string;

  /** Pattern characteristics */
  type: SecurityEventType;
  indicators: string[];

  /** Detection statistics */
  occurrences: number;
  firstSeen: string;
  lastSeen: string;

  /** Affected resources */
  affectedUsers: string[];
  affectedEndpoints: string[];

  /** Pattern analysis */
  severity: SecurityEventSeverity;
  confidence: number;
  riskLevel: number;
}

/**
 * Security alerting configuration
 */
export interface SecurityAlertConfig {
  /** Whether alerting is enabled */
  enabled: boolean;

  /** Minimum severity level for alerts */
  minSeverity: SecurityEventSeverity;

  /** Alert rate limiting */
  maxAlertsPerHour: number;
  cooldownPeriodMs: number;

  /** Alert grouping */
  groupSimilarAlerts: boolean;
  groupingWindowMs: number;

  /** Alert channels */
  channels: {
    email?: boolean;
    webhook?: boolean;
    log?: boolean;
  };

  /** Escalation settings */
  escalationConfig?: {
    criticalEventsImmediately: boolean;
    highEventsCooldownMs: number;
    maxEscalationsPerDay: number;
  };
}

/**
 * Security metrics and statistics
 */
export interface SecurityMetrics {
  /** Event statistics */
  totalEvents: number;
  eventsByType: Map<SecurityEventType, number>;
  eventsBySeverity: Map<SecurityEventSeverity, number>;
  eventsByCategory: Map<SecurityEventCategory, number>;

  /** Temporal statistics */
  eventsLastHour: number;
  eventsLastDay: number;
  eventsLastWeek: number;

  /** Risk assessment */
  currentRiskLevel: number;
  averageRiskScore: number;
  highRiskEvents: number;

  /** Top threats */
  topAttackPatterns: Array<{ pattern: AttackPattern; count: number }>;
  topTargetedEndpoints: Array<{ endpoint: string; count: number }>;
  topThreatIps: Array<{ ip: string; count: number; riskScore: number }>;

  /** System health */
  alertingStatus: 'active' | 'disabled' | 'degraded';
  lastUpdated: string;
}
