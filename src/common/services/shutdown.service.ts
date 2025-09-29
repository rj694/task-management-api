import {
  Injectable,
  OnModuleDestroy,
  BeforeApplicationShutdown,
  Logger,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Server } from 'http';
import type { PrismaService } from '@database';
import { SentryService } from './sentry.service';

/**
 * Service for handling graceful application shutdown
 *
 * Features:
 * - Proper connection cleanup
 * - In-flight request completion
 * - Queue draining
 * - Resource deallocation
 * - Timeout protection
 */
@Injectable()
export class ShutdownService
  implements OnModuleDestroy, BeforeApplicationShutdown
{
  private readonly logger = new Logger(ShutdownService.name);
  private readonly shutdownTimeout = 25000; // 25 seconds
  private isShuttingDown = false;
  private server?: Server;
  private readonly shutdownCallbacks: Array<() => Promise<void>> = [];

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly sentryService: SentryService,
  ) {}

  /**
   * Set the HTTP server instance for graceful shutdown
   */
  setHttpServer(server: Server): void {
    this.server = server;
  }

  /**
   * Register a callback to be executed during shutdown
   */
  registerShutdownCallback(callback: () => Promise<void>): void {
    this.shutdownCallbacks.push(callback);
  }

  /**
   * Handle module destruction
   */
  async onModuleDestroy(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    this.logger.log('Module destroy initiated');
    await this.performShutdown('module destroy');
  }

  /**
   * Handle application shutdown
   */
  async beforeApplicationShutdown(signal?: string): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    this.logger.log(`Application shutdown initiated (signal: ${signal})`);
    await this.performShutdown(signal || 'unknown');
  }

  /**
   * Perform graceful shutdown sequence
   */
  private async performShutdown(reason: string): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    this.isShuttingDown = true;
    this.logger.log(`Starting graceful shutdown (reason: ${reason})`);

    // Create a timeout to force shutdown if graceful shutdown takes too long
    // Skip timeout in test environment to avoid hanging tests
    let timeoutHandle: NodeJS.Timeout | undefined;
    if (process.env.NODE_ENV !== 'test') {
      timeoutHandle = setTimeout(() => {
        this.logger.error('Graceful shutdown timeout exceeded, forcing exit');
        process.exit(1);
      }, this.shutdownTimeout);
    }

    try {
      // Step 1: Stop accepting new connections
      await this.stopAcceptingConnections();

      // Step 2: Close WebSocket connections
      await this.closeWebSocketConnections();

      // Step 3: Wait for in-flight requests to complete
      await this.waitForInFlightRequests();

      // Step 4: Execute registered shutdown callbacks
      await this.executeShutdownCallbacks();

      // Step 5: Close database connections
      await this.closeDatabaseConnections();

      // Step 6: Close Redis connections
      await this.closeRedisConnections();

      // Step 7: Flush logs and monitoring
      await this.flushLogsAndMonitoring();

      this.logger.log('Graceful shutdown completed successfully');
    } catch (error) {
      this.logger.error('Error during graceful shutdown:', error);
      // Send error to Sentry before exiting
      if (error instanceof Error) {
        this.sentryService.captureException(error, {
          context: 'shutdown',
          reason,
        });
      }
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  /**
   * Stop accepting new HTTP connections
   */
  private async stopAcceptingConnections(): Promise<void> {
    if (this.server) {
      return new Promise<void>((resolve, _reject) => {
        this.logger.log('Stopping HTTP server from accepting new connections');
        let resolved = false;

        // Set a timeout for closing the server - declare before use
        const timeoutHandle = setTimeout(() => {
          if (resolved) return;
          resolved = true;
          this.logger.warn('HTTP server close timeout, continuing shutdown');
          resolve();
        }, 5000);

        this.server!.close(error => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timeoutHandle);

          if (error) {
            this.logger.error('Error closing HTTP server:', error);
            this.logger.warn('Continuing shutdown despite server close error');
            resolve(); // Continue graceful shutdown despite error
          } else {
            this.logger.log('HTTP server stopped accepting connections');
            resolve();
          }
        });
      });
    }
    return Promise.resolve();
  }

  /**
   * Close all WebSocket connections gracefully
   */
  private async closeWebSocketConnections(): Promise<void> {
    try {
      // Get the WebSocket server if it exists
      let io;
      try {
        io = this.moduleRef.get('IO_SERVER', { strict: false }); // eslint-disable-line @typescript-eslint/no-unsafe-assignment
      } catch {
        // WebSocket server not available in this context (e.g., testing)
        return;
      }

      if (io) {
        this.logger.log('Closing WebSocket connections');

        // Emit shutdown event to all connected clients
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
        io.emit('server.shutdown', {
          message: 'Server is shutting down',
          timestamp: new Date().toISOString(),
        });

        // Close all connections
        await new Promise<void>(resolve => {
          let resolved = false;

          // Timeout fallback - declare before use
          const timeoutHandle = setTimeout(() => {
            if (resolved) return;
            resolved = true;
            this.logger.warn('WebSocket close timeout, continuing');
            resolve();
          }, 3000);

          // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
          io.close(() => {
            if (resolved) return;
            resolved = true;
            clearTimeout(timeoutHandle);
            this.logger.log('WebSocket server closed');
            resolve();
          });
        });
      }
    } catch (error) {
      this.logger.error('Error closing WebSocket connections:', error);
    }
  }

  /**
   * Wait for in-flight HTTP requests to complete
   */
  private async waitForInFlightRequests(): Promise<void> {
    this.logger.log('Waiting for in-flight requests to complete');

    // Give requests 8 seconds to complete
    await new Promise<void>(resolve => {
      setTimeout(() => {
        this.logger.log('In-flight request wait period complete');
        resolve();
      }, 8000);
    });
  }

  /**
   * Execute all registered shutdown callbacks
   */
  private async executeShutdownCallbacks(): Promise<void> {
    if (this.shutdownCallbacks.length === 0) {
      return;
    }

    this.logger.log(
      `Executing ${this.shutdownCallbacks.length} shutdown callbacks`,
    );

    await Promise.all(
      this.shutdownCallbacks.map(async callback => {
        try {
          await callback();
        } catch (error) {
          this.logger.error('Error executing shutdown callback:', error);
        }
      }),
    );
  }

  /**
   * Close database connections
   */
  private async closeDatabaseConnections(): Promise<void> {
    try {
      this.logger.log('Closing database connections');
      // Lazily get PrismaService to avoid circular dependency
      // Use dynamic import to get the actual class, not just the type
      const { PrismaService } = await import('@database');
      const prisma = this.moduleRef.get(PrismaService, { strict: false });
      if (prisma) {
        await prisma.$disconnect();
        this.logger.log('Database connections closed');
      } else {
        this.logger.warn('PrismaService not available for disconnection');
      }
    } catch (error) {
      this.logger.error('Error closing database connections:', error);
    }
  }

  /**
   * Close Redis connections
   */
  private async closeRedisConnections(): Promise<void> {
    try {
      // Get all Bull queues and close them
      const queues = [
        'NOTIFICATIONS_QUEUE',
        'RECURRING_TASKS_QUEUE',
        'ACTIVITY_CLEANUP_QUEUE',
        'PROJECT_STATISTICS_QUEUE',
      ];

      for (const queueName of queues) {
        try {
          const queue = this.moduleRef.get(queueName, { strict: false }); // eslint-disable-line @typescript-eslint/no-unsafe-assignment
          // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
          if (queue && typeof queue.close === 'function') {
            this.logger.log(`Closing queue: ${queueName}`);
            // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
            await queue.close();
          }
        } catch (error) {
          this.logger.warn(`Could not close queue ${queueName}:`, error);
        }
      }

      // Close cache manager Redis connection
      try {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const cacheManager = this.moduleRef.get('CACHE_MANAGER', {
          strict: false,
        });
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        if (cacheManager && cacheManager.store?.getClient) {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
          const client = cacheManager.store.getClient(); // eslint-disable-line @typescript-eslint/no-unsafe-assignment
          // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
          if (client && typeof client.quit === 'function') {
            this.logger.log('Closing Redis cache connection');
            // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
            await client.quit();
          }
        }
      } catch (error) {
        this.logger.warn('Could not close cache Redis connection:', error);
      }

      this.logger.log('Redis connections closed');
    } catch (error) {
      this.logger.error('Error closing Redis connections:', error);
    }
  }

  /**
   * Flush logs and monitoring data
   */
  private async flushLogsAndMonitoring(): Promise<void> {
    try {
      this.logger.log('Flushing logs and monitoring data');

      // Flush Sentry events
      await this.sentryService.flush(3000);

      // Give loggers time to flush
      await new Promise(resolve => setTimeout(resolve, 1000));

      this.logger.log('Logs and monitoring data flushed');
    } catch (error) {
      this.logger.error('Error flushing logs and monitoring:', error);
    }
  }

  /**
   * Check if the service is currently shutting down
   */
  getIsShuttingDown(): boolean {
    return this.isShuttingDown;
  }
}
