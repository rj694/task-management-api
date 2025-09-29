import { Injectable, LoggerService, Inject } from '@nestjs/common';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

/**
 * Enhanced logging levels for better categorisation
 */
export type LogLevel = 'error' | 'warn' | 'info' | 'http' | 'debug';

/**
 * Structured log metadata interface
 */
export interface LogMetadata {
  correlationId?: string;
  requestId?: string;
  userId?: string;
  action?: string;
  resource?: string;
  duration?: number;
  statusCode?: number;
  error?: Error | string;
  [key: string]: unknown;
}

/**
 * Audit log specific metadata
 */
export interface AuditLogMetadata extends LogMetadata {
  eventType:
    | 'AUTHENTICATION'
    | 'AUTHORISATION'
    | 'DATA_ACCESS'
    | 'DATA_MODIFICATION'
    | 'SECURITY_EVENT';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  sourceIp?: string;
  userAgent?: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
}

/**
 * Winston-based logging service
 *
 * Provides structured logging with correlation ID support, audit capabilities,
 * and integration with NestJS. Replaces the default NestJS Logger.
 */
@Injectable()
export class WinstonLoggingService implements LoggerService {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  /**
   * Log an error message
   */
  error(message: string, error?: Error | string, metadata?: LogMetadata): void {
    const logMetadata: LogMetadata = {
      ...metadata,
      error:
        error instanceof Error
          ? {
              name: error.name,
              message: error.message,
              stack: error.stack,
            }
          : error,
    };

    this.logger.error(message, logMetadata);
  }

  /**
   * Log a warning message
   */
  warn(message: string, metadata?: LogMetadata): void {
    this.logger.warn(message, metadata || {});
  }

  /**
   * Log an info message
   */
  log(message: string, metadata?: LogMetadata): void {
    this.logger.info(message, metadata || {});
  }

  /**
   * Log an info message (alias for log to match NestJS Logger interface)
   */
  info(message: string, metadata?: LogMetadata): void {
    this.log(message, metadata);
  }

  /**
   * Log a debug message
   */
  debug(message: string, metadata?: LogMetadata): void {
    this.logger.debug(message, metadata || {});
  }

  /**
   * Log a verbose message (mapped to debug level)
   */
  verbose(message: string, metadata?: LogMetadata): void {
    this.debug(message, metadata);
  }

  /**
   * Log HTTP requests and responses
   */
  http(message: string, metadata?: LogMetadata): void {
    this.logger.http(message, metadata || {});
  }

  /**
   * Log structured data with custom level
   */
  logWithLevel(level: LogLevel, message: string, metadata?: LogMetadata): void {
    this.logger.log(level, message, metadata || {});
  }

  /**
   * Log audit events for security and compliance
   */
  audit(message: string, metadata: AuditLogMetadata): void {
    const auditMetadata = {
      ...metadata,
      audit: true,
      timestamp: new Date().toISOString(),
    };

    this.logger.info(`AUDIT: ${message}`, auditMetadata);
  }

  /**
   * Log performance metrics
   */
  performance(
    operation: string,
    duration: number,
    metadata?: LogMetadata,
  ): void {
    const performanceMetadata: LogMetadata = {
      ...metadata,
      operation,
      duration,
      performance: true,
    };

    this.logger.info(`Performance: ${operation}`, performanceMetadata);
  }

  /**
   * Log security events
   */
  security(
    event: string,
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    metadata?: LogMetadata,
  ): void {
    const securityMetadata: LogMetadata = {
      ...metadata,
      security: true,
      severity,
      timestamp: new Date().toISOString(),
    };

    const level =
      severity === 'CRITICAL' || severity === 'HIGH' ? 'error' : 'warn';
    this.logger.log(level, `SECURITY: ${event}`, securityMetadata);
  }

  /**
   * Create a child logger with persistent metadata
   */
  child(defaultMetadata: LogMetadata): WinstonLoggingService {
    const childLogger = this.logger.child(defaultMetadata);

    // Create a new instance with the child logger
    const childService = Object.create(
      WinstonLoggingService.prototype,
    ) as WinstonLoggingService;

    // Use Object.defineProperty to set the readonly logger property
    Object.defineProperty(childService, 'logger', {
      value: childLogger,
      writable: false,
      enumerable: false,
      configurable: false,
    });

    return childService;
  }

  /**
   * Add correlation ID to subsequent logs
   */
  withCorrelationId(correlationId: string): WinstonLoggingService {
    return this.child({ correlationId });
  }

  /**
   * Add request ID to subsequent logs
   */
  withRequestId(requestId: string): WinstonLoggingService {
    return this.child({ requestId });
  }

  /**
   * Add user context to subsequent logs
   */
  withUser(userId: string): WinstonLoggingService {
    return this.child({ userId });
  }

  /**
   * Flush logs (useful for testing or shutdown)
   */
  async flush(): Promise<void> {
    return new Promise(resolve => {
      this.logger.on('finish', resolve);
      this.logger.end();
    });
  }

  /**
   * Get the underlying Winston logger instance
   */
  getWinstonLogger(): Logger {
    return this.logger;
  }

  // NestJS Logger interface compatibility methods
  setContext?(context: string): void {
    // Create child logger with context
    const contextLogger = this.child({ context });
    Object.assign(this, contextLogger);
  }

  // For backward compatibility with existing code
  fatal(message: string, error?: Error | string, metadata?: LogMetadata): void {
    this.error(message, error, { ...metadata, level: 'fatal' });
  }
}
