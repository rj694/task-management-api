import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request } from 'express';
import { ActivityLoggingService } from '../services/activity-logging.service';
import {
  CHANGE_TRACKING_KEY,
  type ChangeTrackingConfig,
} from '../decorators/change-tracking.decorator';

/**
 * Interface for authenticated request
 */
interface AuthenticatedRequest extends Request {
  user?: { id: string };
  requestId?: string;
}

/**
 * Change Tracking Interceptor
 *
 * Automatically captures before and after states for methods decorated with @ChangeTracking.
 * Integrates with ActivityLoggingService to create detailed change logs with diffs.
 */
@Injectable()
export class ChangeTrackingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ChangeTrackingInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly activityLogging: ActivityLoggingService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Get change tracking configuration from decorator metadata
    const config = this.reflector.get<ChangeTrackingConfig>(
      CHANGE_TRACKING_KEY,
      context.getHandler(),
    );

    if (!config) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const serviceInstance = context.getClass().prototype as Record<
      string,
      unknown
    >;
    const methodArgs = context.getArgs();

    // Extract parameters based on configuration
    const entityId = this.extractParam(
      methodArgs,
      config.entityIdParam || 'id',
    );
    const userId =
      this.extractParam(methodArgs, config.userIdParam || 'userId') ||
      request.user?.id;
    const projectId = config.projectIdParam
      ? this.extractParam(methodArgs, config.projectIdParam)
      : undefined;
    const taskId = config.taskIdParam
      ? this.extractParam(methodArgs, config.taskIdParam)
      : undefined;

    if (!entityId) {
      this.logger.warn('Change tracking: Could not extract entity ID', {
        config,
      });
      return next.handle();
    }

    if (!userId) {
      this.logger.warn('Change tracking: Could not extract user ID', {
        config,
      });
      return next.handle();
    }

    // Capture before state
    return next.handle().pipe(
      tap(result => {
        void (async () => {
          try {
            await this.captureChange(
              config,
              serviceInstance,
              entityId,
              userId,
              projectId,
              taskId,
              request,
              result,
            );
          } catch (error) {
            this.logger.error('Failed to capture change', {
              error: error instanceof Error ? error.message : 'Unknown error',
              config,
              entityId,
            });
          }
        })();
      }),
    );
  }

  /**
   * Capture the change by getting before and after states
   */
  private async captureChange(
    config: ChangeTrackingConfig,
    serviceInstance: Record<string, unknown>,
    entityId: string,
    userId: string,
    projectId: string | undefined,
    taskId: string | undefined,
    request: AuthenticatedRequest,
    result: unknown,
  ): Promise<void> {
    // Get before state by calling the loader method
    let beforeState: Record<string, unknown> | null = null;

    if (
      config.beforeEntityLoader &&
      serviceInstance[config.beforeEntityLoader]
    ) {
      try {
        const loaderMethod = (
          serviceInstance[config.beforeEntityLoader] as (
            entityId: string,
            userId: string,
          ) => Promise<Record<string, unknown>>
        ).bind(serviceInstance);
        const beforeEntity = await loaderMethod(entityId, userId);
        beforeState = this.activityLogging.createEntitySnapshot(beforeEntity);
      } catch (error) {
        this.logger.warn('Could not load before state', {
          error: error instanceof Error ? error.message : 'Unknown error',
          entityId,
          loaderMethod: config.beforeEntityLoader,
        });
      }
    }

    // Get after state from the result
    let afterState: Record<string, unknown>;

    if (result && typeof result === 'object') {
      afterState = this.activityLogging.createEntitySnapshot(
        result as Record<string, unknown>,
      );
    } else {
      // If result doesn't contain the entity, try to load it again
      if (
        config.beforeEntityLoader &&
        serviceInstance[config.beforeEntityLoader]
      ) {
        try {
          const loaderMethod = (
            serviceInstance[config.beforeEntityLoader] as (
              entityId: string,
              userId: string,
            ) => Promise<Record<string, unknown>>
          ).bind(serviceInstance);
          const afterEntity = await loaderMethod(entityId, userId);
          afterState = this.activityLogging.createEntitySnapshot(afterEntity);
        } catch (error) {
          this.logger.warn('Could not load after state', {
            error: error instanceof Error ? error.message : 'Unknown error',
            entityId,
          });
          return;
        }
      } else {
        this.logger.warn('No way to determine after state', { config });
        return;
      }
    }

    // Only log if we have both states or if it's a creation
    if (
      !beforeState &&
      config.activityType !== 'TASK_CREATED' &&
      config.activityType !== 'PROJECT_CREATED'
    ) {
      this.logger.debug('Skipping change tracking - no before state available');
      return;
    }

    // For creation activities, use empty before state
    const beforeStateToLog = beforeState || {};

    // Log the change
    await this.activityLogging.logEntityChange({
      type: config.activityType,
      description: config.description,
      entityType: config.entityType,
      entityId,
      beforeState: beforeStateToLog,
      afterState,
      userId,
      projectId,
      taskId: taskId || (config.entityType === 'Task' ? entityId : undefined),
      requestId: request.requestId,
      ipAddress: this.getClientIp(request),
      userAgent: request.get('User-Agent'),
    });
  }

  /**
   * Extract parameter from method arguments by name
   */
  private extractParam(args: unknown[], paramName: string): string | undefined {
    // For now, we'll use position-based extraction
    // This could be enhanced with parameter metadata in the future

    // Common parameter positions
    const paramPositions: Record<string, number> = {
      id: 0,
      taskId: 0,
      projectId: 0,
      userId: 1,
      updateDto: 2,
    };

    const position = paramPositions[paramName];
    if (position !== undefined && args[position] !== undefined) {
      const value = args[position];
      // Handle different argument types appropriately
      if (typeof value === 'string') {
        return value;
      }
      if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }
      // For objects, try to extract an ID property
      if (typeof value === 'object' && value !== null && 'id' in value) {
        return String((value as Record<string, unknown>).id);
      }
      // Don't stringify complex objects - return undefined for complex types
      if (typeof value === 'object' && value !== null) {
        return undefined;
      }
      // Safe string conversion for primitives only
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      ) {
        return String(value);
      }
      return undefined;
    }

    // Fallback: search through all arguments
    for (const arg of args) {
      if (typeof arg === 'string' && arg.match(/^[0-9a-f-]{36}$/)) {
        return arg; // Looks like a UUID
      }
    }

    return undefined;
  }

  /**
   * Extract client IP address from request
   */
  private getClientIp(request: Request): string {
    return (
      (request.headers['x-forwarded-for'] as string)?.split(',')[0] ||
      (request.headers['x-real-ip'] as string) ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      'unknown'
    );
  }
}
