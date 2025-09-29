import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { TypedWebSocketEmitterService } from './typed-websocket-emitter.service';

/**
 * Interface for queued WebSocket events
 */
interface QueuedWebSocketEvent {
  readonly id: string;
  readonly type: string;
  readonly emitter: () => void;
  readonly timestamp: Date;
  readonly priority: 'high' | 'normal' | 'low';
  retryCount: number; // Mutable for retry logic
  readonly maxRetries: number;
}

/**
 * Transaction context for managing event queues
 */
interface TransactionContext {
  readonly transactionId: string;
  readonly events: QueuedWebSocketEvent[];
  readonly startTime: Date;
}

/**
 * Transactional WebSocket Emitter Service
 *
 * Ensures WebSocket events are only emitted after successful database transactions.
 * Provides transaction-aware event queueing and emission with proper timing guarantees.
 *
 * Key features:
 * - Events queued during transaction execution
 * - Automatic emission after successful transaction commit
 * - Event cleanup on transaction rollback
 * - Retry logic for failed event emissions
 * - Performance monitoring and logging
 */
@Injectable()
export class TransactionalWebSocketEmitterService {
  private readonly logger = new Logger(
    TransactionalWebSocketEmitterService.name,
  );

  // Transaction context storage
  private readonly transactionContexts = new Map<string, TransactionContext>();

  // Event emission statistics
  private readonly emissionStats = {
    totalQueued: 0,
    totalEmitted: 0,
    totalFailed: 0,
    totalRetried: 0,
    averageEmissionTime: 0,
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly typedWebSocketEmitter: TypedWebSocketEmitterService,
  ) {}

  /**
   * Execute a database operation with transactional event emission
   *
   * Events queued during the transaction will only be emitted if the transaction succeeds.
   * If the transaction fails, all queued events are discarded.
   */
  async executeWithEvents<T>(
    operation: (
      prisma: Prisma.TransactionClient,
      eventQueue: EventQueue,
    ) => Promise<T>,
    options: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    } = {},
  ): Promise<T> {
    const transactionId = this.generateTransactionId();
    const startTime = Date.now();

    this.logger.debug('Starting transactional operation', {
      transactionId,
      timestamp: new Date().toISOString(),
    });

    try {
      // Create transaction context
      const context: TransactionContext = {
        transactionId,
        events: [],
        startTime: new Date(),
      };

      this.transactionContexts.set(transactionId, context);

      // Create event queue interface for the transaction
      const eventQueue = this.createEventQueue(transactionId);

      // Execute the operation within a Prisma transaction
      const result = await this.prisma.$transaction(
        async prismaClient => {
          return await operation(prismaClient, eventQueue);
        },
        {
          maxWait: options.maxWait || 10000, // 10 seconds default
          timeout: options.timeout || 30000, // 30 seconds default
          isolationLevel: options.isolationLevel,
        },
      );

      // Transaction successful - emit all queued events
      await this.emitQueuedEvents(transactionId);

      const duration = Date.now() - startTime;
      this.logger.debug('Transactional operation completed successfully', {
        transactionId,
        duration: `${duration}ms`,
        eventsEmitted: context.events.length,
      });

      return result;
    } catch (error) {
      // Transaction failed - discard all queued events
      this.discardQueuedEvents(transactionId);

      const duration = Date.now() - startTime;
      this.logger.error('Transactional operation failed', {
        transactionId,
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    } finally {
      // Clean up transaction context
      this.transactionContexts.delete(transactionId);
    }
  }

  /**
   * Create an event queue interface for a specific transaction
   */
  private createEventQueue(transactionId: string): EventQueue {
    return {
      /**
       * Queue a task created event for emission after transaction commit
       */
      queueTaskCreated: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitTaskCreated
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'task.created',
          () => this.typedWebSocketEmitter.emitTaskCreated(params),
          'high',
        );
      },

      /**
       * Queue a task updated event for emission after transaction commit
       */
      queueTaskUpdated: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitTaskUpdated
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'task.updated',
          () => this.typedWebSocketEmitter.emitTaskUpdated(params),
          'normal',
        );
      },

      /**
       * Queue a task status changed event for emission after transaction commit
       */
      queueTaskStatusChanged: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitTaskStatusChanged
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'task.status.changed',
          () => this.typedWebSocketEmitter.emitTaskStatusChanged(params),
          'high',
        );
      },

      /**
       * Queue a task deleted event for emission after transaction commit
       */
      queueTaskDeleted: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitTaskDeleted
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'task.deleted',
          () => this.typedWebSocketEmitter.emitTaskDeleted(params),
          'normal',
        );
      },

      /**
       * Queue a task assigned event for emission after transaction commit
       */
      queueTaskAssigned: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitTaskAssigned
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'task.assigned',
          () => this.typedWebSocketEmitter.emitTaskAssigned(params),
          'high',
        );
      },

      /**
       * Queue a project created event for emission after transaction commit
       */
      queueProjectCreated: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitProjectCreated
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'project.created',
          () => this.typedWebSocketEmitter.emitProjectCreated(params),
          'high',
        );
      },

      /**
       * Queue a project updated event for emission after transaction commit
       */
      queueProjectUpdated: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitProjectUpdated
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'project.updated',
          () => this.typedWebSocketEmitter.emitProjectUpdated(params),
          'normal',
        );
      },

      /**
       * Queue a project member added event for emission after transaction commit
       */
      queueProjectMemberAdded: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitProjectMemberAdded
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'project.member.added',
          () => this.typedWebSocketEmitter.emitProjectMemberAdded(params),
          'high',
        );
      },

      /**
       * Queue a project member removed event for emission after transaction commit
       */
      queueProjectMemberRemoved: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitProjectMemberRemoved
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'project.member.removed',
          () => this.typedWebSocketEmitter.emitProjectMemberRemoved(params),
          'normal',
        );
      },

      /**
       * Queue a user activity event for emission after transaction commit
       */
      queueUserActivity: (
        params: Parameters<
          typeof this.typedWebSocketEmitter.emitUserActivity
        >[0],
      ) => {
        this.queueEvent(
          transactionId,
          'user.activity',
          () => this.typedWebSocketEmitter.emitUserActivity(params),
          'low',
        );
      },
    };
  }

  /**
   * Queue an event for emission after transaction commit
   */
  private queueEvent(
    transactionId: string,
    eventType: string,
    emitter: () => void,
    priority: 'high' | 'normal' | 'low',
  ): void {
    const context = this.transactionContexts.get(transactionId);

    if (!context) {
      this.logger.warn(
        'Attempted to queue event for non-existent transaction',
        {
          transactionId,
          eventType,
        },
      );
      return;
    }

    const event: QueuedWebSocketEvent = {
      id: this.generateEventId(),
      type: eventType,
      emitter,
      timestamp: new Date(),
      priority,
      retryCount: 0,
      maxRetries: this.getMaxRetriesForEventType(eventType),
    };

    context.events.push(event);
    this.emissionStats.totalQueued++;

    this.logger.debug('Event queued for transaction', {
      transactionId,
      eventId: event.id,
      eventType,
      priority,
      queueSize: context.events.length,
    });
  }

  /**
   * Emit all queued events for a successful transaction
   */
  private async emitQueuedEvents(transactionId: string): Promise<void> {
    const context = this.transactionContexts.get(transactionId);

    if (!context || context.events.length === 0) {
      return;
    }

    // Sort events by priority (high -> normal -> low) and timestamp
    const sortedEvents = context.events.sort((a, b) => {
      const priorityOrder = { high: 0, normal: 1, low: 2 };
      const priorityDiff =
        priorityOrder[a.priority] - priorityOrder[b.priority];

      if (priorityDiff !== 0) {
        return priorityDiff;
      }

      return a.timestamp.getTime() - b.timestamp.getTime();
    });

    this.logger.debug('Emitting queued events', {
      transactionId,
      eventCount: sortedEvents.length,
      eventTypes: sortedEvents.map(e => e.type),
    });

    const emissionStartTime = Date.now();
    let successCount = 0;
    let failureCount = 0;

    // Emit events with error handling and retry logic
    for (const event of sortedEvents) {
      try {
        await this.emitEventWithRetry(event);
        successCount++;
        this.emissionStats.totalEmitted++;
      } catch (error) {
        failureCount++;
        this.emissionStats.totalFailed++;

        this.logger.error('Failed to emit event after all retries', {
          transactionId,
          eventId: event.id,
          eventType: event.type,
          retryCount: event.retryCount,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    const emissionDuration = Date.now() - emissionStartTime;

    // Update emission time statistics
    this.updateEmissionTimeStats(emissionDuration);

    this.logger.log('Event emission completed', {
      transactionId,
      totalEvents: sortedEvents.length,
      successCount,
      failureCount,
      duration: `${emissionDuration}ms`,
    });
  }

  /**
   * Emit a single event with retry logic
   */
  private async emitEventWithRetry(event: QueuedWebSocketEvent): Promise<void> {
    while (event.retryCount <= event.maxRetries) {
      try {
        // Add small delay for retries to avoid overwhelming the system
        if (event.retryCount > 0) {
          const delay = Math.min(100 * Math.pow(2, event.retryCount - 1), 1000); // Exponential backoff, max 1s
          await new Promise(resolve => setTimeout(resolve, delay));
          this.emissionStats.totalRetried++;
        }

        event.emitter();

        this.logger.debug('Event emitted successfully', {
          eventId: event.id,
          eventType: event.type,
          retryCount: event.retryCount,
        });

        return; // Success
      } catch (error) {
        event.retryCount++;

        this.logger.debug('Event emission failed, will retry', {
          eventId: event.id,
          eventType: event.type,
          retryCount: event.retryCount,
          maxRetries: event.maxRetries,
          error: error instanceof Error ? error.message : 'Unknown error',
        });

        if (event.retryCount > event.maxRetries) {
          throw error; // Give up after max retries
        }
      }
    }
  }

  /**
   * Discard all queued events for a failed transaction
   */
  private discardQueuedEvents(transactionId: string): void {
    const context = this.transactionContexts.get(transactionId);

    if (!context) {
      return;
    }

    this.logger.debug('Discarding queued events for failed transaction', {
      transactionId,
      discardedEventCount: context.events.length,
      eventTypes: context.events.map(e => e.type),
    });

    // Clear the events array
    context.events.length = 0;
  }

  /**
   * Generate a unique transaction ID
   */
  private generateTransactionId(): string {
    return `tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Generate a unique event ID
   */
  private generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get maximum retry count for different event types
   */
  private getMaxRetriesForEventType(eventType: string): number {
    // High-priority events get more retries
    if (
      eventType.includes('created') ||
      eventType.includes('assigned') ||
      eventType.includes('status.changed')
    ) {
      return 3;
    }

    // Regular events get fewer retries
    if (eventType.includes('updated') || eventType.includes('deleted')) {
      return 2;
    }

    // Low-priority events get minimal retries
    return 1;
  }

  /**
   * Update emission time statistics
   */
  private updateEmissionTimeStats(duration: number): void {
    // Simple moving average calculation
    this.emissionStats.averageEmissionTime =
      this.emissionStats.averageEmissionTime * 0.9 + duration * 0.1;
  }

  /**
   * Get current emission statistics
   */
  getEmissionStats(): typeof this.emissionStats {
    return { ...this.emissionStats };
  }

  /**
   * Reset emission statistics (useful for testing)
   */
  resetEmissionStats(): void {
    this.emissionStats.totalQueued = 0;
    this.emissionStats.totalEmitted = 0;
    this.emissionStats.totalFailed = 0;
    this.emissionStats.totalRetried = 0;
    this.emissionStats.averageEmissionTime = 0;
  }
}

/**
 * Event queue interface for transaction-aware event emission
 */
export interface EventQueue {
  queueTaskCreated(
    params: Parameters<TypedWebSocketEmitterService['emitTaskCreated']>[0],
  ): void;
  queueTaskUpdated(
    params: Parameters<TypedWebSocketEmitterService['emitTaskUpdated']>[0],
  ): void;
  queueTaskStatusChanged(
    params: Parameters<
      TypedWebSocketEmitterService['emitTaskStatusChanged']
    >[0],
  ): void;
  queueTaskDeleted(
    params: Parameters<TypedWebSocketEmitterService['emitTaskDeleted']>[0],
  ): void;
  queueTaskAssigned(
    params: Parameters<TypedWebSocketEmitterService['emitTaskAssigned']>[0],
  ): void;
  queueProjectCreated(
    params: Parameters<TypedWebSocketEmitterService['emitProjectCreated']>[0],
  ): void;
  queueProjectUpdated(
    params: Parameters<TypedWebSocketEmitterService['emitProjectUpdated']>[0],
  ): void;
  queueProjectMemberAdded(
    params: Parameters<
      TypedWebSocketEmitterService['emitProjectMemberAdded']
    >[0],
  ): void;
  queueProjectMemberRemoved(
    params: Parameters<
      TypedWebSocketEmitterService['emitProjectMemberRemoved']
    >[0],
  ): void;
  queueUserActivity(
    params: Parameters<TypedWebSocketEmitterService['emitUserActivity']>[0],
  ): void;
}
