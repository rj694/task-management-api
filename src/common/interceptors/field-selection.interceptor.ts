import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Request } from 'express';

import {
  FIELD_SELECTION_METADATA,
  FieldSelectionOptions,
  FieldSelectionUtils,
} from '../decorators/field-selection.decorator';

/**
 * Field Selection Interceptor
 *
 * Automatically filters response data based on the 'fields' query parameter
 * when the @FieldSelection decorator is applied to an endpoint.
 *
 * Features:
 * - Sparse fieldsets support for reduced payload sizes
 * - Nested field selection (e.g., 'user.name,user.email')
 * - Field validation and security controls
 * - Configurable defaults and always-included fields
 * - Automatic array handling
 */
@Injectable()
export class FieldSelectionInterceptor implements NestInterceptor {
  private readonly logger = new Logger(FieldSelectionInterceptor.name);

  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();

    // Get field selection configuration from decorator
    const options = this.reflector.getAllAndOverride<FieldSelectionOptions>(
      FIELD_SELECTION_METADATA,
      [context.getHandler(), context.getClass()],
    );

    // If no field selection configuration, proceed without filtering
    if (!options) {
      return next.handle();
    }

    // Parse fields from query parameter
    const fieldsParam = request.query.fields as string | undefined;
    const selectedFields = FieldSelectionUtils.parseFields(fieldsParam);

    // Validate selected fields
    if (selectedFields.length > 0) {
      const validation = FieldSelectionUtils.validateFields(
        selectedFields,
        options,
      );
      if (!validation.valid) {
        throw new BadRequestException(
          `Field selection error: ${validation.error}`,
        );
      }
    }

    // Merge with configuration defaults
    const finalFields = FieldSelectionUtils.mergeFields(
      selectedFields,
      options,
    );

    // If no fields to filter, proceed normally
    if (finalFields.length === 0) {
      return next.handle();
    }

    this.logger.debug('Applying field selection', {
      endpoint: `${request.method} ${request.url}`,
      requestedFields: selectedFields,
      finalFields,
      options: {
        defaultFields: options.defaultFields,
        alwaysInclude: options.alwaysInclude,
        allowNested: options.allowNested,
      },
    });

    // Process response and apply field filtering
    return next
      .handle()
      .pipe(map(data => this.filterResponseData(data, finalFields)));
  }

  /**
   * Filter response data based on selected fields
   */
  private filterResponseData(data: unknown, fields: string[]): unknown {
    if (data == null) {
      return data;
    }

    // Handle arrays of objects
    if (Array.isArray(data)) {
      return FieldSelectionUtils.filterArray(
        data as Record<string, unknown>[],
        fields,
      );
    }

    // Handle single objects
    if (typeof data === 'object') {
      return FieldSelectionUtils.filterObject(
        data as Record<string, unknown>,
        fields,
      );
    }

    // Return primitive values as-is
    return data;
  }
}
