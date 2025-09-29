import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '@config';

/**
 * Connection states for circuit breaker pattern
 */
export enum CircuitState {
  CLOSED = 'CLOSED', // Normal operation - requests allowed
  OPEN = 'OPEN', // Failing fast - requests blocked
  HALF_OPEN = 'HALF_OPEN', // Testing recovery - limited requests allowed
}

/**
 * Configuration for connection timeouts and circuit breaker
 */
export interface ConnectionConfig {
  readonly timeoutMs: number;
  readonly retryAttempts: number;
  readonly retryDelayMs: number;
  readonly circuitBreakerThreshold: number;
  readonly circuitBreakerTimeoutMs: number;
}

/**
 * Result of a connection attempt with detailed diagnostics
 */
export interface ConnectionResult<T = unknown> {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: Error;
  readonly durationMs: number;
  readonly attempt: number;
}

/**
 * Circuit breaker state tracking
 */
interface CircuitBreaker {
  state: CircuitState;
  failureCount: number;
  lastFailureTime?: Date;
  nextRetryTime?: Date;
}

/**
 * Connection manager service providing timeout handling and circuit breaker patterns
 * for external service connections (database, Redis, etc.)
 *
 * Implements industry-standard reliability patterns:
 * - Configurable timeouts with graceful degradation
 * - Circuit breaker pattern for fast failure
 * - Exponential backoff retry logic
 * - Comprehensive logging and diagnostics
 */
@Injectable()
export class ConnectionManagerService {
  private readonly logger = new Logger(ConnectionManagerService.name);
  private readonly circuits = new Map<string, CircuitBreaker>();
  private readonly defaultConfig: ConnectionConfig;

  constructor(private readonly configService: ConfigService<Configuration>) {
    console.log('[ConnectionManagerService] Constructor started');

    // Load default configuration from environment
    console.log('[ConnectionManagerService] Getting app configuration...');
    const appConfig = this.configService.get('app', { infer: true })!;
    console.log('[ConnectionManagerService] App configuration retrieved');

    this.defaultConfig = {
      timeoutMs: appConfig.environment === 'production' ? 60000 : 30000, // 60s prod, 30s dev
      retryAttempts: 3,
      retryDelayMs: 1000,
      circuitBreakerThreshold: 5, // Open circuit after 5 consecutive failures
      circuitBreakerTimeoutMs: 30000, // Stay open for 30 seconds
    };

    this.logger.log(
      'Connection manager initialised with default configuration',
      {
        timeoutMs: this.defaultConfig.timeoutMs,
        retryAttempts: this.defaultConfig.retryAttempts,
        circuitBreakerThreshold: this.defaultConfig.circuitBreakerThreshold,
      },
    );

    console.log(
      '[ConnectionManagerService] Constructor completed successfully',
    );
  }

  /**
   * Execute a connection operation with timeout, retry, and circuit breaker protection
   */
  async executeWithTimeout<T>(
    serviceName: string,
    operation: () => Promise<T>,
    config?: Partial<ConnectionConfig>,
  ): Promise<ConnectionResult<T>> {
    const effectiveConfig = { ...this.defaultConfig, ...config };
    const startTime = Date.now();

    // Check circuit breaker state
    if (!this.isCircuitClosed(serviceName)) {
      const error = new Error(
        `Circuit breaker is open for service: ${serviceName}`,
      );
      this.logger.warn(
        `Connection blocked by circuit breaker: ${serviceName}`,
        {
          circuitState: this.getCircuitState(serviceName),
        },
      );

      return {
        success: false,
        error,
        durationMs: 0,
        attempt: 0,
      };
    }

    // Attempt connection with retries
    const maxAttempts = Math.max(1, effectiveConfig.retryAttempts); // Ensure at least one attempt
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        this.logger.debug(
          `Attempting connection to ${serviceName} (attempt ${attempt}/${effectiveConfig.retryAttempts})`,
        );

        const result = await this.withTimeout(
          operation(),
          effectiveConfig.timeoutMs,
        );
        const durationMs = Date.now() - startTime;

        // Success - reset circuit breaker
        this.onConnectionSuccess(serviceName);

        this.logger.log(`Connection successful to ${serviceName}`, {
          attempt,
          durationMs,
        });

        return {
          success: true,
          data: result,
          durationMs,
          attempt,
        };
      } catch (error) {
        const durationMs = Date.now() - startTime;
        const isLastAttempt = attempt === maxAttempts;

        this.logger.warn(
          `Connection attempt ${attempt} failed for ${serviceName}`,
          {
            error: error instanceof Error ? error.message : String(error),
            durationMs,
            isLastAttempt,
          },
        );

        if (isLastAttempt) {
          // Final attempt failed - update circuit breaker
          this.onConnectionFailure(serviceName);

          return {
            success: false,
            error: error instanceof Error ? error : new Error(String(error)),
            durationMs,
            attempt,
          };
        }

        // Wait before retry (exponential backoff)
        const delay = effectiveConfig.retryDelayMs * Math.pow(2, attempt - 1);
        await this.sleep(delay);
      }
    }

    // This should never be reached, but TypeScript requires it
    const error = new Error(
      `All connection attempts failed for ${serviceName}`,
    );
    return {
      success: false,
      error,
      durationMs: Date.now() - startTime,
      attempt: maxAttempts,
    };
  }

  /**
   * Get current circuit breaker state for a service
   */
  getCircuitState(serviceName: string): CircuitState {
    const circuit = this.circuits.get(serviceName);
    return circuit?.state ?? CircuitState.CLOSED;
  }

  /**
   * Get connection statistics for monitoring
   */
  getConnectionStats(serviceName: string) {
    const circuit = this.circuits.get(serviceName);
    return {
      serviceName,
      circuitState: this.getCircuitState(serviceName),
      failureCount: circuit?.failureCount ?? 0,
      lastFailureTime: circuit?.lastFailureTime?.toISOString(),
      nextRetryTime: circuit?.nextRetryTime?.toISOString(),
    };
  }

  /**
   * Reset circuit breaker for a service (useful for manual intervention)
   */
  resetCircuitBreaker(serviceName: string): void {
    this.circuits.delete(serviceName);
    this.logger.log(`Circuit breaker reset for service: ${serviceName}`);
  }

  /**
   * Check if circuit is closed (allowing requests)
   */
  private isCircuitClosed(serviceName: string): boolean {
    const circuit = this.circuits.get(serviceName);
    if (!circuit || circuit.state === CircuitState.CLOSED) {
      return true;
    }

    if (circuit.state === CircuitState.OPEN) {
      // Check if we should transition to half-open
      const now = new Date();
      if (circuit.nextRetryTime && now >= circuit.nextRetryTime) {
        circuit.state = CircuitState.HALF_OPEN;
        this.logger.log(
          `Circuit breaker transitioning to HALF_OPEN: ${serviceName}`,
        );
        return true;
      }
      return false;
    }

    // HALF_OPEN state - allow limited requests
    return true;
  }

  /**
   * Handle successful connection - reset circuit breaker
   */
  private onConnectionSuccess(serviceName: string): void {
    const circuit = this.circuits.get(serviceName);
    if (circuit) {
      if (circuit.state !== CircuitState.CLOSED) {
        this.logger.log(`Circuit breaker closing for service: ${serviceName}`);
      }
      this.circuits.delete(serviceName); // Reset to default state
    }
  }

  /**
   * Handle connection failure - update circuit breaker
   */
  private onConnectionFailure(serviceName: string): void {
    const circuit = this.circuits.get(serviceName) ?? {
      state: CircuitState.CLOSED,
      failureCount: 0,
    };

    circuit.failureCount++;
    circuit.lastFailureTime = new Date();

    if (circuit.failureCount >= this.defaultConfig.circuitBreakerThreshold) {
      circuit.state = CircuitState.OPEN;
      circuit.nextRetryTime = new Date(
        Date.now() + this.defaultConfig.circuitBreakerTimeoutMs,
      );

      this.logger.warn(`Circuit breaker opened for service: ${serviceName}`, {
        failureCount: circuit.failureCount,
        nextRetryTime: circuit.nextRetryTime.toISOString(),
      });
    }

    this.circuits.set(serviceName, circuit);
  }

  /**
   * Wrap operation with timeout
   */
  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Operation timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    return Promise.race([promise, timeout]);
  }

  /**
   * Sleep utility for retry delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
