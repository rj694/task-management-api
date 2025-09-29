import { Module, Logger } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import type { Configuration } from '@config';

import { DatabaseModule } from '@database';
import { SharedModule } from '../../common/shared';
import { EventsModule } from '../../common/events';
import { NotificationsModule } from '../notifications';
import { EmailModule } from '../email';
import { TasksModule } from '../tasks';
import { QUEUE_NAMES, DEFAULT_JOB_OPTIONS } from './constants/queue.constants';
import { QueueService, ExportService } from './services';
import {
  NotificationProcessor,
  ActivityCleanupProcessor,
  ProjectStatisticsProcessor,
  RecurringTaskProcessor,
  EmailProcessor,
  ExportProcessor,
} from './processors';

/**
 * Queues module for handling background jobs and asynchronous tasks
 *
 * Features:
 * - Task reminder notifications
 * - Activity data cleanup
 * - Project statistics calculation
 * - Report generation
 * - Scheduled maintenance tasks
 */
@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    SharedModule, // Use SharedModule instead of CommonModule
    EventsModule, // For event-driven communication
    NotificationsModule,
    EmailModule, // Remove circular dependency with TasksModule
    TasksModule, // Import for IRecurringTaskService interface binding
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService<Configuration>) => {
        const redisConfig = configService.get('redis', { infer: true })!;
        const appConfig = configService.get('app', { infer: true })!;

        // Circuit breaker state tracking with enhanced logging
        let failureCount = 0;
        let lastFailureTime = 0;
        const { circuitBreakerThreshold } = redisConfig.queues;
        const { circuitBreakerTimeout } = redisConfig.queues;
        const logger = new Logger('BullQueueCircuitBreaker');

        return {
          redis: {
            host: redisConfig.host,
            port: redisConfig.port,
            password: redisConfig.password,
            db: Number(redisConfig.db ?? 0) + 1, // Use separate DB for queues
            // Connection resilience settings - allow queues to work offline
            connectTimeout: redisConfig.queues.connectionTimeout,
            commandTimeout: redisConfig.queues.commandTimeout,
            lazyConnect: redisConfig.queues.lazyConnect,
            maxRetriesPerRequest: redisConfig.queues.maxRetryAttempts,
            retryDelayOnFailover: 1000, // 1 second delay for failover
            enableReadyCheck: false, // Don't block startup on Redis ready check
            maxLoadingTimeout: redisConfig.queues.startupTimeout,
            // Connection pool settings for better resilience
            family: 4, // IPv4
            keepAlive: 30000, // Keep connections alive
            // Reconnection settings with circuit breaker
            retryDelayOnClusterDown: 1000,
            enableOfflineQueue: redisConfig.queues.offlineQueueEnabled, // Enable offline queuing for resilience
            // Enhanced error reporting for development environment
            showFriendlyErrorStack: appConfig.environment === 'development',
            // Enhanced retry strategy with circuit breaker pattern
            retryStrategy: (times: number) => {
              const now = Date.now();
              const context = {
                failureCount,
                attempt: times,
                maxAttempts: redisConfig.queues.maxRetryAttempts,
                circuitBreakerThreshold,
                circuitBreakerTimeout: `${circuitBreakerTimeout}ms`,
                timeSinceLastFailure: now - lastFailureTime,
              };

              // Circuit breaker logic
              if (failureCount >= circuitBreakerThreshold) {
                if (now - lastFailureTime < circuitBreakerTimeout) {
                  logger.warn(
                    'Circuit breaker is OPEN - queues operating in offline mode',
                    {
                      ...context,
                      state: 'OPEN',
                      reason: 'Circuit breaker threshold exceeded',
                    },
                  );
                  return null; // Circuit breaker is open
                } else {
                  // Reset circuit breaker after timeout
                  logger.log(
                    'Circuit breaker reset - attempting reconnection',
                    {
                      ...context,
                      state: 'HALF_OPEN',
                      action: 'attempting_reconnection',
                    },
                  );
                  failureCount = 0;
                }
              }

              if (times <= redisConfig.queues.maxRetryAttempts) {
                failureCount++;
                lastFailureTime = now;
                const delay = Math.min(times * 1000, 10000); // Max 10 second delay
                logger.log('Redis connection retry scheduled', {
                  ...context,
                  failureCount, // Update after increment
                  delayMs: delay,
                  nextRetryAt: new Date(now + delay).toISOString(),
                });
                return delay;
              }

              failureCount++;
              lastFailureTime = now;
              logger.warn(
                'Redis connection failed after all retries - enabling offline mode',
                {
                  ...context,
                  failureCount, // Update after increment
                  offlineMode: true,
                  finalAction: 'enabling_offline_queue_mode',
                },
              );
              return null; // Give up, but offline queue will still work
            },
            // Connection event handlers for monitoring and recovery
            onConnect: () => {
              const previousFailureCount = failureCount;
              failureCount = 0; // Reset failure count on successful connection
              logger.log('Redis connected successfully', {
                event: 'connection_established',
                previousFailures: previousFailureCount,
                circuitBreakerState: 'CLOSED',
                connectionRecovered: previousFailureCount > 0,
              });
            },
            onError: (error: Error) => {
              failureCount++;
              lastFailureTime = Date.now();
              logger.warn('Redis connection error occurred', {
                event: 'connection_error',
                error: error.message,
                errorType: error.name,
                failureCount,
                circuitBreakerThreshold,
                approachingThreshold:
                  failureCount >= circuitBreakerThreshold * 0.8,
                timestamp: new Date().toISOString(),
              });
            },
            onReconnecting: () => {
              logger.log('Redis reconnection attempt starting', {
                event: 'reconnection_attempt',
                failureCount,
                lastFailureTime: new Date(lastFailureTime).toISOString(),
                circuitBreakerState:
                  failureCount >= circuitBreakerThreshold ? 'OPEN' : 'CLOSED',
              });
            },
          },
          defaultJobOptions: DEFAULT_JOB_OPTIONS,
          // Bull-specific settings for resilience
          settings: {
            retryProcessDelay: 5000, // Delay before retrying failed jobs
            stalledInterval: 30000, // Check for stalled jobs every 30 seconds
            maxStalledCount: 3, // Mark job as failed after 3 stalls
          },
        };
      },
      inject: [ConfigService],
    }),

    // Register individual queues
    BullModule.registerQueue(
      {
        name: QUEUE_NAMES.NOTIFICATIONS,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          delay: 0, // No delay for notifications
        },
      },
      {
        name: QUEUE_NAMES.TASK_REMINDERS,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          removeOnComplete: 100, // Keep more reminder job history
        },
      },
      {
        name: QUEUE_NAMES.ACTIVITY_CLEANUP,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          attempts: 5, // More attempts for cleanup jobs
          backoff: {
            type: 'exponential',
            delay: 5000, // Longer delay for cleanup retries
          },
        },
      },
      {
        name: QUEUE_NAMES.PROJECT_STATISTICS,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          removeOnComplete: 20, // Keep fewer statistics job history
          attempts: 2, // Fewer attempts for statistics
        },
      },
      {
        name: QUEUE_NAMES.RECURRING_TASKS,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          removeOnComplete: 50, // Keep moderate history
          attempts: 3, // Standard retry attempts
        },
      },
      {
        name: QUEUE_NAMES.EMAIL,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          removeOnComplete: 200, // Keep more email history for debugging
          attempts: 5, // More attempts for emails (delivery can be unreliable)
          backoff: {
            type: 'exponential',
            delay: 3000, // Longer delay for email retries
          },
        },
      },
      {
        name: QUEUE_NAMES.EXPORT,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          removeOnComplete: 10, // Keep fewer export job history
          attempts: 2, // Fewer attempts for exports
          timeout: 300000, // 5 minute timeout for large exports
        },
      },
    ),
  ],
  providers: [
    QueueService,
    ExportService,
    NotificationProcessor,
    ActivityCleanupProcessor,
    ProjectStatisticsProcessor,
    RecurringTaskProcessor,
    EmailProcessor,
    ExportProcessor,
  ],
  exports: [QueueService],
})
export class QueuesModule {}
