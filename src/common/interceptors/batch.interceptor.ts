import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  RequestTimeoutException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, throwError } from 'rxjs';
import { map, timeout, catchError } from 'rxjs/operators';
import { Request } from 'express';

import {
  BATCH_OPERATION_METADATA,
  BatchOperationOptions,
  BatchRequestDto,
  BatchUtils,
} from '../decorators/batch.decorator';

/**
 * Batch Operations Interceptor
 *
 * Provides automatic validation, rate limiting, timeout handling,
 * and standardized response formatting for batch endpoints.
 *
 * Features:
 * - Request validation (item count, structure)
 * - Rate limiting for batch operations
 * - Timeout handling with configurable limits
 * - Standardized error responses
 * - Batch metadata injection
 * - Performance metrics collection
 * - Transaction support indicators
 */
@Injectable()
export class BatchInterceptor implements NestInterceptor {
  private readonly logger = new Logger(BatchInterceptor.name);

  // In-memory rate limiting store (consider Redis for production)
  private readonly rateLimitStore = new Map<
    string,
    { count: number; windowStart: number }
  >();

  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();

    // Get batch operation configuration from decorator
    const options = this.reflector.getAllAndOverride<BatchOperationOptions>(
      BATCH_OPERATION_METADATA,
      [context.getHandler(), context.getClass()],
    );

    // If no batch operation configuration, proceed normally
    if (!options) {
      return next.handle();
    }

    return this.processBatchRequest(request, options, next);
  }

  private processBatchRequest(
    request: Request,
    options: BatchOperationOptions,
    next: CallHandler,
  ): Observable<unknown> {
    const startTime = Date.now();

    try {
      const batchBody = request.body as BatchRequestDto<unknown>;

      // Validate batch request structure and size
      this.validateBatchRequest(batchBody, options);

      // Check rate limiting
      this.checkRateLimit(request, options);

      // Add batch metadata to request
      this.enhanceBatchRequest(batchBody, options);

      this.logger.debug('Processing batch request', {
        endpoint: `${request.method} ${request.url}`,
        itemCount: batchBody.items?.length || 0,
        batchId: batchBody.metadata?.batchId,
        userId: this.extractUserId(request),
      });

      // Apply timeout and process request
      const timeoutMs = options.timeoutMs || 30000;

      return next.handle().pipe(
        timeout(timeoutMs),
        map(result => this.enhanceBatchResponse(result, startTime, batchBody)),
        catchError(error => {
          this.logger.error('Batch operation failed', {
            error: (error as Error).message,
            endpoint: `${request.method} ${request.url}`,
            itemCount: batchBody.items?.length || 0,
            batchId: batchBody.metadata?.batchId,
            executionTimeMs: Date.now() - startTime,
          });

          if ((error as Error).name === 'TimeoutError') {
            return throwError(
              new RequestTimeoutException(
                `Batch operation exceeded ${timeoutMs}ms timeout limit`,
              ),
            );
          }

          return throwError(error);
        }),
      );
    } catch (error) {
      this.logger.warn('Batch request validation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        endpoint: `${request.method} ${request.url}`,
      });

      return throwError(error);
    }
  }

  private validateBatchRequest(
    body: BatchRequestDto<unknown>,
    options: BatchOperationOptions,
  ): void {
    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Request body must be an object');
    }

    const validation = BatchUtils.validateBatchRequest(body, options);
    if (!validation.valid) {
      throw new BadRequestException(validation.error);
    }
  }

  private checkRateLimit(
    request: Request,
    options: BatchOperationOptions,
  ): void {
    if (!options.rateLimit) {
      return;
    }

    const userId = this.extractUserId(request);
    const { maxBatchesPerWindow = 10, windowMs = 60000 } = options.rateLimit;
    const now = Date.now();

    const userKey = `batch_rate_limit:${userId}`;
    const userRecord = this.rateLimitStore.get(userKey);

    // Reset window if expired
    if (!userRecord || now - userRecord.windowStart > windowMs) {
      this.rateLimitStore.set(userKey, { count: 1, windowStart: now });
      return;
    }

    // Check if rate limit exceeded
    if (userRecord.count >= maxBatchesPerWindow) {
      const resetTimeMs = userRecord.windowStart + windowMs - now;
      throw new BadRequestException({
        message: `Batch operation rate limit exceeded. Maximum ${maxBatchesPerWindow} batch operations per ${Math.ceil(windowMs / 1000)} seconds.`,
        resetInMs: Math.max(0, resetTimeMs),
      });
    }

    // Increment counter
    userRecord.count++;
    this.rateLimitStore.set(userKey, userRecord);
  }

  private enhanceBatchRequest(
    body: BatchRequestDto,
    options: BatchOperationOptions,
  ): void {
    // Ensure metadata object exists
    if (!body.metadata) {
      body.metadata = {};
    }

    // Generate batch ID if not provided
    if (!body.metadata.batchId) {
      body.metadata.batchId = BatchUtils.generateBatchId();
    }

    // Add batch options for downstream services
    (body.metadata as Record<string, unknown>).batchOptions = {
      maxItems: options.maxItems,
      allowPartialSuccess: options.allowPartialSuccess,
      useTransaction: options.useTransaction,
      timeoutMs: options.timeoutMs,
    };
  }

  private enhanceBatchResponse(
    result: unknown,
    startTime: number,
    requestBody: BatchRequestDto<unknown>,
  ): unknown {
    // If result is already a batch result, enhance it with timing
    if (result && typeof result === 'object' && 'totalItems' in result) {
      const batchResult = result as Record<string, unknown> & {
        metadata?: Record<string, unknown>;
      };
      batchResult.metadata = {
        ...batchResult.metadata,
        interceptorExecutionTimeMs: Date.now() - startTime,
        batchId: requestBody.metadata?.batchId,
      };
      return batchResult;
    }

    // If result is not in batch format, wrap it
    return {
      totalItems: requestBody.items?.length || 0,
      result,
      metadata: {
        batchId: requestBody.metadata?.batchId,
        executionTimeMs: Date.now() - startTime,
        processedAt: new Date(),
      },
    };
  }

  private extractUserId(request: Request): string {
    // Try different ways to get user ID
    const requestWithUser = request as Request & {
      user?: { id: string };
      userId?: string;
    };
    if (requestWithUser.user?.id) return requestWithUser.user.id;
    if (requestWithUser.userId) return requestWithUser.userId;

    // Fallback to IP address for anonymous users
    const ip =
      request.ip ||
      (request.connection as { remoteAddress?: string })?.remoteAddress ||
      (request.socket as { remoteAddress?: string })?.remoteAddress ||
      'unknown';
    return `anonymous:${ip}`;
  }

  /**
   * Cleanup expired rate limit entries (maintenance operation)
   */
  cleanupRateLimitStore(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [key, record] of this.rateLimitStore.entries()) {
      // Remove records older than 5 minutes
      if (now - record.windowStart > 300000) {
        this.rateLimitStore.delete(key);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      this.logger.debug(
        `Cleaned up ${cleanedCount} expired rate limit entries`,
      );
    }
  }

  /**
   * Get current rate limit status for a user
   */
  getRateLimitStatus(
    userId: string,
    options: BatchOperationOptions,
  ): {
    remaining: number;
    resetAt: Date;
    windowMs: number;
  } | null {
    if (!options.rateLimit) return null;

    const userKey = `batch_rate_limit:${userId}`;
    const userRecord = this.rateLimitStore.get(userKey);
    const { maxBatchesPerWindow = 10, windowMs = 60000 } = options.rateLimit;

    if (!userRecord) {
      return {
        remaining: maxBatchesPerWindow,
        resetAt: new Date(Date.now() + windowMs),
        windowMs,
      };
    }

    const remaining = Math.max(0, maxBatchesPerWindow - userRecord.count);
    const resetAt = new Date(userRecord.windowStart + windowMs);

    return { remaining, resetAt, windowMs };
  }
}
