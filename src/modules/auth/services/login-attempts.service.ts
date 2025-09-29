import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@database';
import { CacheService } from '@common/services/cache.service';
import { SecurityLoggingService } from '@common/services/security-logging.service';
import type { Configuration } from '@config';
import type { LoginAttempt } from '@prisma/client';

/**
 * Identifier types for tracking login attempts
 */
export enum IdentifierType {
  EMAIL = 'EMAIL',
  IP = 'IP',
}

/**
 * Login attempt check result
 */
export interface LoginAttemptStatus {
  isLocked: boolean;
  remainingAttempts: number;
  lockoutUntil?: Date;
  progressiveDelayMs?: number;
}

/**
 * Service for managing login attempts and account lockout
 *
 * Provides comprehensive protection against brute force attacks by tracking
 * failed login attempts both by email and IP address. Implements progressive
 * delays and temporary lockouts to enhance security.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly logger = new Logger(LoginAttemptsService.name);
  private readonly cachePrefix = 'login_attempts:';

  constructor(
    private readonly prisma: PrismaService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService<Configuration>,
    private readonly securityLoggingService: SecurityLoggingService,
  ) {}

  /**
   * Check if an identifier is currently locked out
   *
   * @param identifier - Email or IP address
   * @param type - Type of identifier
   * @returns Login attempt status with lockout information
   */
  async checkLockoutStatus(
    identifier: string,
    type: IdentifierType,
  ): Promise<LoginAttemptStatus> {
    const config = this.configService.get('security.loginAttempts', {
      infer: true,
    })!;

    // Check if tracking is enabled for this type
    if (
      (type === IdentifierType.EMAIL && !config.trackByEmail) ||
      (type === IdentifierType.IP && !config.trackByIp)
    ) {
      return {
        isLocked: false,
        remainingAttempts: config.maxAttempts,
      };
    }

    // Try cache first for performance
    const cacheKey = `${this.cachePrefix}${type}:${identifier}`;
    const cachedAttempt = await this.cacheService.get<LoginAttempt>(cacheKey);

    let attempt: LoginAttempt | null = cachedAttempt || null;

    // Fallback to database if not in cache
    if (!attempt) {
      attempt = await this.prisma.loginAttempt.findUnique({
        where: {
          identifier_identifier_type: {
            identifier,
            identifier_type: type,
          },
        },
      });

      // Cache the result for quick access
      if (attempt) {
        await this.cacheService.set(cacheKey, attempt, 60); // 1 minute cache
      }
    }

    // No attempts recorded yet
    if (!attempt) {
      return {
        isLocked: false,
        remainingAttempts: config.maxAttempts,
      };
    }

    // Check if currently locked
    if (attempt.locked_until && attempt.locked_until > new Date()) {
      return {
        isLocked: true,
        remainingAttempts: 0,
        lockoutUntil: attempt.locked_until,
      };
    }

    // Check if attempts should be reset (outside reset window)
    const resetWindowMs = config.resetWindowMinutes * 60 * 1000;
    const timeSinceLastAttempt = Date.now() - attempt.last_attempt.getTime();

    if (timeSinceLastAttempt > resetWindowMs) {
      // Reset attempts as they're outside the window
      await this.resetAttempts(identifier, type);
      return {
        isLocked: false,
        remainingAttempts: config.maxAttempts,
      };
    }

    // Calculate remaining attempts and progressive delay
    const remainingAttempts = Math.max(
      0,
      config.maxAttempts - attempt.failed_count,
    );
    const progressiveDelayMs = this.calculateProgressiveDelay(
      attempt.failed_count,
      config.progressiveDelayMs,
    );

    return {
      isLocked: false,
      remainingAttempts,
      progressiveDelayMs:
        attempt.failed_count > 0 ? progressiveDelayMs : undefined,
    };
  }

  /**
   * Record a failed login attempt
   *
   * @param identifier - Email or IP address
   * @param type - Type of identifier
   * @returns Updated login attempt status
   */
  async recordFailedAttempt(
    identifier: string,
    type: IdentifierType,
  ): Promise<LoginAttemptStatus> {
    const config = this.configService.get('security.loginAttempts', {
      infer: true,
    })!;

    // Check if tracking is enabled
    if (
      (type === IdentifierType.EMAIL && !config.trackByEmail) ||
      (type === IdentifierType.IP && !config.trackByIp)
    ) {
      return {
        isLocked: false,
        remainingAttempts: config.maxAttempts,
      };
    }

    const now = new Date();
    const cacheKey = `${this.cachePrefix}${type}:${identifier}`;

    // Get or create the attempt record
    let attempt = await this.prisma.loginAttempt.upsert({
      where: {
        identifier_identifier_type: {
          identifier,
          identifier_type: type,
        },
      },
      update: {
        failed_count: {
          increment: 1,
        },
        last_attempt: now,
      },
      create: {
        identifier,
        identifier_type: type,
        failed_count: 1,
        last_attempt: now,
      },
    });

    // Check if we need to apply lockout
    if (attempt.failed_count >= config.maxAttempts) {
      const lockoutUntil = new Date(
        now.getTime() + config.lockoutDurationMinutes * 60 * 1000,
      );

      attempt = await this.prisma.loginAttempt.update({
        where: { id: attempt.id },
        data: { locked_until: lockoutUntil },
      });

      // Log security event
      this.logger.warn(
        `Account locked due to ${attempt.failed_count} failed attempts: ${identifier} (${type})`,
      );
    }

    // Update cache
    await this.cacheService.set(cacheKey, attempt, 60);

    // Calculate status
    const remainingAttempts = Math.max(
      0,
      config.maxAttempts - attempt.failed_count,
    );
    const progressiveDelayMs = this.calculateProgressiveDelay(
      attempt.failed_count,
      config.progressiveDelayMs,
    );

    return {
      isLocked: !!attempt.locked_until && attempt.locked_until > now,
      remainingAttempts,
      lockoutUntil: attempt.locked_until || undefined,
      progressiveDelayMs,
    };
  }

  /**
   * Reset login attempts for an identifier
   *
   * @param identifier - Email or IP address
   * @param type - Type of identifier
   */
  async resetAttempts(identifier: string, type: IdentifierType): Promise<void> {
    const cacheKey = `${this.cachePrefix}${type}:${identifier}`;

    // Delete from database
    await this.prisma.loginAttempt.deleteMany({
      where: {
        identifier,
        identifier_type: type,
      },
    });

    // Clear cache
    await this.cacheService.del(cacheKey);

    this.logger.debug(`Reset login attempts for ${identifier} (${type})`);
  }

  /**
   * Clear all attempts for a user on successful login
   *
   * @param email - User's email address
   * @param ipAddress - User's IP address
   */
  async clearAttemptsOnSuccess(
    email: string,
    ipAddress?: string,
  ): Promise<void> {
    const config = this.configService.get('security.loginAttempts', {
      infer: true,
    })!;

    // Clear email-based attempts
    if (config.trackByEmail) {
      await this.resetAttempts(email, IdentifierType.EMAIL);
    }

    // Clear IP-based attempts
    if (config.trackByIp && ipAddress) {
      await this.resetAttempts(ipAddress, IdentifierType.IP);
    }
  }

  /**
   * Calculate progressive delay based on attempt count
   *
   * @param attemptCount - Number of failed attempts
   * @param baseDelayMs - Base delay in milliseconds
   * @returns Calculated delay in milliseconds
   */
  private calculateProgressiveDelay(
    attemptCount: number,
    baseDelayMs: number,
  ): number {
    // Exponential backoff: base * 2^(attempts - 1)
    // Capped at 30 seconds
    const delay = Math.min(
      baseDelayMs * Math.pow(2, Math.max(0, attemptCount - 1)),
      30000,
    );
    return delay;
  }

  /**
   * Clean up expired lockouts (for scheduled jobs)
   */
  async cleanupExpiredLockouts(): Promise<number> {
    const result = await this.prisma.loginAttempt.deleteMany({
      where: {
        OR: [
          {
            locked_until: {
              lt: new Date(),
            },
          },
          {
            // Clean up old attempts without lockout (older than 7 days)
            locked_until: null,
            updated_at: {
              lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        ],
      },
    });

    if (result.count > 0) {
      this.logger.log(
        `Cleaned up ${result.count} expired login attempt records`,
      );
    }

    return result.count;
  }

  /**
   * Get attempt statistics for monitoring
   */
  async getAttemptStatistics(): Promise<{
    totalLocked: number;
    lockedEmails: number;
    lockedIps: number;
    recentFailures: number;
  }> {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const [totalLocked, lockedEmails, lockedIps, recentFailures] =
      await Promise.all([
        this.prisma.loginAttempt.count({
          where: {
            locked_until: {
              gt: now,
            },
          },
        }),
        this.prisma.loginAttempt.count({
          where: {
            identifier_type: IdentifierType.EMAIL,
            locked_until: {
              gt: now,
            },
          },
        }),
        this.prisma.loginAttempt.count({
          where: {
            identifier_type: IdentifierType.IP,
            locked_until: {
              gt: now,
            },
          },
        }),
        this.prisma.loginAttempt.count({
          where: {
            last_attempt: {
              gte: oneHourAgo,
            },
          },
        }),
      ]);

    return {
      totalLocked,
      lockedEmails,
      lockedIps,
      recentFailures,
    };
  }
}
