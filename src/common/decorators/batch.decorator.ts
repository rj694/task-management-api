import { SetMetadata } from '@nestjs/common';

/**
 * Configuration options for batch operations
 */
export interface BatchOperationOptions {
  /**
   * Maximum number of items allowed in a single batch operation
   * @default 100
   */
  maxItems?: number;

  /**
   * Minimum number of items required for batch operation
   * @default 1
   */
  minItems?: number;

  /**
   * Whether to allow partial success (continue processing even if some items fail)
   * @default true
   */
  allowPartialSuccess?: boolean;

  /**
   * Maximum execution time for the entire batch operation in milliseconds
   * @default 30000 (30 seconds)
   */
  timeoutMs?: number;

  /**
   * Whether to wrap the entire batch operation in a database transaction
   * @default false
   */
  useTransaction?: boolean;

  /**
   * Custom validation function for batch items
   */
  itemValidator?: (item: unknown) => boolean;

  /**
   * Rate limiting options for batch operations
   */
  rateLimit?: {
    /**
     * Maximum number of batch operations per time window
     * @default 10
     */
    maxBatchesPerWindow?: number;

    /**
     * Time window for rate limiting in milliseconds
     * @default 60000 (1 minute)
     */
    windowMs?: number;
  };
}

/**
 * Metadata key for batch operation decorator
 */
export const BATCH_OPERATION_METADATA = 'batch:options';

/**
 * Decorator to enable batch operations for an endpoint
 *
 * Transforms regular endpoints to handle bulk operations with validation,
 * error handling, and performance optimization.
 *
 * @param options - Batch operation configuration options
 *
 * @example
 * ```typescript
 * @BatchOperation({
 *   maxItems: 50,
 *   allowPartialSuccess: true,
 *   useTransaction: true,
 * })
 * @Post('batch')
 * async batchCreate(@Body() batchDto: BatchCreateTaskDto): Promise<BatchResultDto> {
 *   return this.tasksService.batchCreate(batchDto.items);
 * }
 * ```
 */
export const BatchOperation = (options: BatchOperationOptions = {}) => {
  return SetMetadata(BATCH_OPERATION_METADATA, {
    maxItems: 100,
    minItems: 1,
    allowPartialSuccess: true,
    timeoutMs: 30000,
    useTransaction: false,
    rateLimit: {
      maxBatchesPerWindow: 10,
      windowMs: 60000,
    },
    ...options,
  });
};

/**
 * Standard batch request DTO interface
 */
export interface BatchRequestDto<T = unknown> {
  /**
   * Array of items to process in batch
   */
  items: T[];

  /**
   * Optional batch operation metadata
   */
  metadata?: {
    /**
     * Client-provided batch ID for tracking
     */
    batchId?: string;

    /**
     * Operation description for logging
     */
    description?: string;

    /**
     * Whether to stop on first error (overrides allowPartialSuccess)
     */
    stopOnError?: boolean;
  };
}

/**
 * Standard batch response DTO interface
 */
export interface BatchResultDto<T = unknown, E = unknown> {
  /**
   * Total number of items processed
   */
  totalItems: number;

  /**
   * Number of successful operations
   */
  successCount: number;

  /**
   * Number of failed operations
   */
  errorCount: number;

  /**
   * Array of successful results
   */
  successful: Array<{
    index: number;
    item: T;
    result: unknown;
  }>;

  /**
   * Array of failed operations with error details
   */
  errors: Array<{
    index: number;
    item: T;
    error: E;
    message: string;
  }>;

  /**
   * Overall operation status
   */
  status: 'completed' | 'partial' | 'failed';

  /**
   * Batch operation metadata
   */
  metadata: {
    batchId?: string;
    executionTimeMs: number;
    processedAt: Date;
  };
}

/**
 * Utility class for batch operations
 */
export class BatchUtils {
  /**
   * Create a standardized batch result
   */
  static createBatchResult<T, E>(
    totalItems: number,
    successful: Array<{ index: number; item: T; result: unknown }>,
    errors: Array<{ index: number; item: T; error: E; message: string }>,
    metadata: { batchId?: string; executionTimeMs: number; processedAt: Date },
  ): BatchResultDto<T, E> {
    const successCount = successful.length;
    const errorCount = errors.length;

    let status: 'completed' | 'partial' | 'failed' = 'completed';
    if (errorCount > 0) {
      status = successCount > 0 ? 'partial' : 'failed';
    }

    return {
      totalItems,
      successCount,
      errorCount,
      successful,
      errors,
      status,
      metadata,
    };
  }

  /**
   * Validate batch request size and items
   */
  static validateBatchRequest<T>(
    request: BatchRequestDto<T>,
    options: BatchOperationOptions,
  ): { valid: boolean; error?: string } {
    if (!request.items || !Array.isArray(request.items)) {
      return { valid: false, error: 'Items must be an array' };
    }

    if (request.items.length < (options.minItems || 1)) {
      return {
        valid: false,
        error: `Minimum ${options.minItems || 1} items required`,
      };
    }

    if (request.items.length > (options.maxItems || 100)) {
      return {
        valid: false,
        error: `Maximum ${options.maxItems || 100} items allowed`,
      };
    }

    // Run custom validator if provided
    if (options.itemValidator) {
      for (let i = 0; i < request.items.length; i++) {
        if (!options.itemValidator(request.items[i])) {
          return {
            valid: false,
            error: `Invalid item at index ${i}`,
          };
        }
      }
    }

    return { valid: true };
  }

  /**
   * Process batch items with error handling
   */
  static async processBatch<T, R>(
    items: T[],
    processor: (item: T, index: number) => Promise<R>,
    options: BatchOperationOptions = {},
  ): Promise<BatchResultDto<T, Error>> {
    const startTime = Date.now();
    const successful: Array<{ index: number; item: T; result: R }> = [];
    const errors: Array<{
      index: number;
      item: T;
      error: Error;
      message: string;
    }> = [];

    for (let i = 0; i < items.length; i++) {
      const currentItem = items[i];
      if (!currentItem) continue; // Skip undefined items

      try {
        const result = await processor(currentItem, i);
        successful.push({ index: i, item: currentItem, result });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        errors.push({
          index: i,
          item: currentItem,
          error: error as Error,
          message: errorMessage,
        });

        // Stop on first error if not allowing partial success
        if (!options.allowPartialSuccess) {
          break;
        }
      }

      // Check timeout
      const elapsed = Date.now() - startTime;
      if (options.timeoutMs && elapsed > options.timeoutMs) {
        errors.push({
          index: i,
          item: currentItem,
          error: new Error('Batch operation timeout'),
          message: `Batch operation exceeded ${options.timeoutMs}ms timeout`,
        });
        break;
      }
    }

    const executionTimeMs = Date.now() - startTime;
    return this.createBatchResult(items.length, successful, errors, {
      executionTimeMs,
      processedAt: new Date(),
    });
  }

  /**
   * Generate a unique batch ID
   */
  static generateBatchId(): string {
    return `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Split large arrays into smaller chunks for processing
   */
  static chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }
}
