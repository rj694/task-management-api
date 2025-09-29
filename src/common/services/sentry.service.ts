import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/node';
import type { Configuration } from '@config';

/**
 * Sentry service for error tracking and performance monitoring
 *
 * Features:
 * - Automatic error capture
 * - Performance monitoring
 * - Custom context and user tracking
 * - Environment-based configuration
 */
@Injectable()
export class SentryService implements OnModuleInit {
  private readonly logger = new Logger(SentryService.name);
  private readonly isEnabled: boolean;

  constructor(private readonly configService: ConfigService<Configuration>) {
    const sentryConfig = this.configService.get('sentry', { infer: true });
    this.isEnabled = sentryConfig?.enabled || false;
  }

  /**
   * Initialise Sentry on module initialisation
   */
  onModuleInit(): void {
    if (!this.isEnabled) {
      this.logger.log('Sentry is disabled');
      return;
    }

    const sentryConfig = this.configService.get('sentry', { infer: true });

    if (!sentryConfig?.dsn) {
      this.logger.warn('Sentry DSN not configured, skipping initialization');
      return;
    }

    try {
      Sentry.init({
        dsn: sentryConfig.dsn,
        environment: sentryConfig.environment,
        tracesSampleRate: sentryConfig.tracesSampleRate,
        profilesSampleRate: sentryConfig.profilesSampleRate,
        debug: sentryConfig.debug,
        attachStacktrace: sentryConfig.attachStacktrace,
        integrations: [
          // HTTP integration for request tracking
          ...(sentryConfig.integrations?.http
            ? [Sentry.httpIntegration({ breadcrumbs: true })]
            : []),
          // Console integration for development
          ...(sentryConfig.integrations?.console &&
          sentryConfig.environment !== 'production'
            ? [Sentry.consoleIntegration()]
            : []),
          // Linked errors integration
          ...(sentryConfig.integrations?.linkedErrors
            ? [Sentry.linkedErrorsIntegration()]
            : []),
        ],
        beforeSend: event => {
          // Filter out sensitive data
          if (event.request?.cookies) {
            delete event.request.cookies;
          }
          if (event.request?.headers) {
            delete event.request.headers.authorization;
            delete event.request.headers.cookie;
          }

          // Don't send events in test environment
          if (process.env.NODE_ENV === 'test') {
            return null;
          }

          return event;
        },
      });

      this.logger.log(
        `Sentry initialized for environment: ${sentryConfig.environment}`,
      );
    } catch (error) {
      this.logger.error('Failed to initialise Sentry:', error);
    }
  }

  /**
   * Capture an exception with Sentry
   */
  captureException(
    exception: Error,
    context?: Record<string, unknown>,
  ): string | undefined {
    if (!this.isEnabled) {
      return undefined;
    }

    if (context) {
      Sentry.setContext('additional', context);
    }

    return Sentry.captureException(exception);
  }

  /**
   * Capture a message with Sentry
   */
  captureMessage(
    message: string,
    level: Sentry.SeverityLevel = 'info',
  ): string | undefined {
    if (!this.isEnabled) {
      return undefined;
    }

    return Sentry.captureMessage(message, level);
  }

  /**
   * Set user context for Sentry
   */
  setUser(
    user: { id: string; email?: string; username?: string } | null,
  ): void {
    if (!this.isEnabled) {
      return;
    }

    Sentry.setUser(user);
  }

  /**
   * Add breadcrumb for better error context
   */
  addBreadcrumb(breadcrumb: {
    message: string;
    category?: string;
    level?: Sentry.SeverityLevel;
    data?: Record<string, unknown>;
  }): void {
    if (!this.isEnabled) {
      return;
    }

    Sentry.addBreadcrumb({
      ...breadcrumb,
      timestamp: Date.now() / 1000,
    });
  }

  /**
   * Set custom tags for filtering in Sentry
   */
  setTags(tags: Record<string, string | number | boolean>): void {
    if (!this.isEnabled) {
      return;
    }

    Sentry.setTags(tags);
  }

  /**
   * Flush all pending events to Sentry
   */
  async flush(timeout = 2000): Promise<boolean> {
    if (!this.isEnabled) {
      return true;
    }

    return Sentry.flush(timeout);
  }
}
