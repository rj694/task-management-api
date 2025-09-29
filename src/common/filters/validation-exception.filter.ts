import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ValidationError } from 'class-validator';
import { getFieldSuggestion } from '../utils/string-similarity.util';

/**
 * Custom validation exception filter that provides helpful field name suggestions
 * when users submit requests with incorrect field names
 */
@Catch(BadRequestException)
export class ValidationExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ValidationExceptionFilter.name);

  /**
   * Extract valid field names from a DTO class
   * This uses the metadata stored by class-validator
   */
  private getValidFieldsFromDto(dtoClass: unknown): string[] {
    if (!dtoClass || typeof dtoClass !== 'function') {
      return [];
    }

    try {
      // Type assertion for constructor function
      const DtoConstructor = dtoClass as new () => Record<string, unknown>;

      // Get property names from the DTO prototype
      const instance = new DtoConstructor();
      const propertyNames = Object.getOwnPropertyNames(instance);

      // Also get properties from the constructor
      const constructorProps = Object.keys(new DtoConstructor());

      // Combine and deduplicate
      const allProps = new Set([...propertyNames, ...constructorProps]);

      // Filter out internal properties
      return Array.from(allProps).filter(
        prop => !prop.startsWith('_') && prop !== 'constructor',
      );
    } catch {
      return [];
    }
  }

  /**
   * Parse validation errors to extract field information
   */
  private parseValidationErrors(errors: unknown): {
    invalidFields: string[];
    validationMessages: Record<string, string[]>;
  } {
    const invalidFields: string[] = [];
    const validationMessages: Record<string, string[]> = {};

    if (Array.isArray(errors)) {
      for (const error of errors) {
        if (error instanceof ValidationError) {
          if (error.property) {
            invalidFields.push(error.property);
            validationMessages[error.property] = Object.values(
              error.constraints || {},
            );
          }
        } else if (
          typeof error === 'object' &&
          error !== null &&
          'field' in error &&
          typeof (error as { field: unknown }).field === 'string'
        ) {
          const typedError = error as { field: string; messages?: string[] };
          invalidFields.push(typedError.field);
          validationMessages[typedError.field] = typedError.messages || [];
        }
      }
    }

    return { invalidFields, validationMessages };
  }

  /**
   * Extract unknown fields from the error message
   */
  private extractUnknownFields(message: string | string[]): string[] {
    const unknownFields: string[] = [];
    const messages = Array.isArray(message) ? message : [message];

    for (const msg of messages) {
      // Look for patterns like "property X should not exist"
      const shouldNotExistMatch = msg.match(
        /property (\w+) should not exist/gi,
      );
      if (shouldNotExistMatch) {
        shouldNotExistMatch.forEach(match => {
          const fieldMatch = match.match(/property (\w+)/i);
          if (fieldMatch?.[1]) {
            unknownFields.push(fieldMatch[1]);
          }
        });
      }

      // Look for patterns like "X is not allowed"
      const notAllowedMatch = msg.match(/(\w+) is not allowed/gi);
      if (notAllowedMatch) {
        notAllowedMatch.forEach(match => {
          const fieldMatch = match.match(/(\w+) is not allowed/i);
          if (fieldMatch?.[1]) {
            unknownFields.push(fieldMatch[1]);
          }
        });
      }
    }

    return unknownFields;
  }

  /**
   * Get contextual valid fields based on the request endpoint
   */
  private getContextualValidFields(req: Request): string[] {
    const { path } = req;
    const { method } = req;

    // Define valid fields for common endpoints
    const endpointFields: Record<string, string[]> = {
      'POST:/api/v1/auth/register': [
        'email',
        'password',
        'name',
        'firstName',
        'lastName',
        'first_name',
        'last_name',
        'username',
      ],
      'POST:/api/v1/auth/login': ['email', 'password'],
      'POST:/api/v1/auth/refresh': ['refreshToken'],
      'POST:/api/v1/projects/:projectId/tasks/batch/create': [
        'items',
        'metadata',
      ],
      'POST:/api/v1/projects/:projectId/recurring-tasks': [
        'name',
        'title',
        'description',
        'taskDescription',
        'recurrenceType',
        'frequency', // Common mistake
        'intervalValue',
        'daysOfWeek',
        'dayOfMonth',
        'startsAt',
        'startDate', // Common mistake
        'endsAt',
        'priority',
        'estimatedHours',
        'tags',
      ],
      'POST:/api/v1/projects/:projectId/tasks/:taskId/dependencies': [
        'dependencyIds',
        'dependencies', // Common mistake
      ],
      'POST:/api/v1/tasks': [
        'title',
        'description',
        'projectId', // Required for flat endpoint
        'priority',
        'status',
        'assigneeId',
        'dueDate',
        'position',
        'dependencyIds',
      ],
      'POST:/api/v1/task-templates': [
        'name',
        'description',
        'priority',
        'category',
        'tags',
        'estimatedHours',
        'checklist',
        'isPublic',
        'isActive',
        'defaultTitle',
        'defaultDescription',
        'defaultStatus',
        'projectId',
      ],
    };

    // Try to match the endpoint pattern
    for (const [pattern, fields] of Object.entries(endpointFields)) {
      const colonIndex = pattern.indexOf(':');
      const endpointMethod = pattern.substring(0, colonIndex);
      const endpointPath = pattern.substring(colonIndex + 1);
      if (method === endpointMethod && endpointPath) {
        // Create a regex from the pattern (replace :param with wildcard)
        // Note: endpointPath is guaranteed to exist due to the check above
        const pathRegex = new RegExp(
          `^${endpointPath.replace(/:\w+/g, '[^/]+')}$`,
        );

        if (pathRegex.test(path)) {
          return fields;
        }
      }
    }

    // Default fields for task endpoints
    // Note: Safely check if path exists before calling includes()
    if (path && path.includes('/tasks')) {
      return [
        'title',
        'description',
        'status',
        'priority',
        'assigneeId',
        'dueDate',
        'tags',
        'items',
      ];
    }

    // Default fields for project endpoints
    if (path && path.includes('/projects')) {
      return ['name', 'description', 'color', 'status', 'priority'];
    }

    return [];
  }

  catch(exception: BadRequestException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const exceptionResponse = exception.getResponse() as {
      message?: unknown;
      error?: string;
      details?: unknown;
      requestId?: string;
    };
    const statusCode = exception.getStatus();

    // Get validation context
    const validFields = this.getContextualValidFields(request);
    const { invalidFields } = this.parseValidationErrors(
      exceptionResponse.message,
    );

    // Extract unknown fields from error messages
    // Note: Type guard ensures message is string or string array before processing
    const messageValue = exceptionResponse.message;
    const unknownFields =
      typeof messageValue === 'string' || Array.isArray(messageValue)
        ? this.extractUnknownFields(messageValue)
        : [];

    // Generate suggestions for unknown/invalid fields
    const fieldSuggestions: Record<string, string | undefined> = {};
    const allProblematicFields = Array.from(
      new Set([...invalidFields, ...unknownFields]),
    );

    for (const field of allProblematicFields) {
      const suggestion = getFieldSuggestion(field, validFields);
      if (suggestion) {
        fieldSuggestions[field] = suggestion;
      }
    }

    // Build helpful error response
    const errorResponse: Record<string, unknown> = {
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.path,
      method: request.method,
      message: exceptionResponse.message,
      error: exceptionResponse.error || 'Validation Failed',
    };

    // Add request ID if present
    const requestId =
      (request as { id?: string }).id || request.headers['x-request-id'];
    if (requestId) {
      errorResponse.requestId = requestId;
    }

    // Add field suggestions if available
    if (Object.keys(fieldSuggestions).length > 0) {
      errorResponse.fieldSuggestions = fieldSuggestions;

      // Add a helpful message
      const suggestionMessages = Object.entries(fieldSuggestions)
        .map(([field, suggestion]) => {
          if (suggestion) {
            return `Did you mean '${suggestion}' instead of '${field}'?`;
          }
          return null;
        })
        .filter(Boolean);

      if (suggestionMessages.length > 0) {
        errorResponse.hint = suggestionMessages.join(' ');
      }
    }

    // Add validation details if present
    if (exceptionResponse.details) {
      errorResponse.details = exceptionResponse.details;
    }

    // Add documentation link for the endpoint
    const docsPath = this.getDocumentationPath(request);
    if (docsPath) {
      errorResponse.documentation = `${request.protocol}://${request.get('host')}/docs${docsPath}`;
    }

    // Add example of correct format if available
    const example = this.getEndpointExample(request);
    if (example) {
      errorResponse.correctExample = example;
    }

    // Log the validation error for monitoring
    this.logger.warn(
      `Validation error on ${request.method} ${request.path}: ${JSON.stringify(fieldSuggestions)}`,
    );

    response.status(statusCode).json(errorResponse);
  }

  /**
   * Get documentation path for the current endpoint
   */
  private getDocumentationPath(req: Request): string | null {
    const { path } = req;
    const method = req.method?.toLowerCase();

    // Map endpoints to their Swagger operation IDs
    const operationMap: Record<string, string> = {
      'post:/api/v1/auth/register': '#/Auth/AuthController_register',
      'post:/api/v1/auth/login': '#/Auth/AuthController_login',
      'post:/api/v1/projects': '#/Projects/ProjectsController_create',
      'post:/api/v1/tasks': '#/Tasks/TasksController_create',
      'post:/api/v1/task-templates':
        '#/Task_Templates/TaskTemplatesController_createPersonalTemplate',
    };

    // Safely construct key only if both method and path exist
    if (!method || !path) {
      return null;
    }

    const key = `${method}:${path}`;
    return operationMap[key] || null;
  }

  /**
   * Get example of correct request format for common endpoints
   */
  private getEndpointExample(req: Request): Record<string, unknown> | null {
    const { path } = req;
    const { method } = req;

    if (method === 'POST' && path === '/api/v1/auth/register') {
      return {
        email: 'user@example.com',
        password: 'SecurePass123!',
        name: 'John Doe', // Note: use 'name', not 'fullName'
      };
    }

    if (method === 'POST' && path === '/api/v1/tasks') {
      return {
        title: 'Implement user authentication',
        description: 'Add JWT authentication to the API',
        projectId: '550e8400-e29b-41d4-a716-446655440000', // Required field
        priority: 'HIGH',
        status: 'TODO',
      };
    }

    if (method === 'POST' && path.includes('/tasks/batch/create')) {
      return {
        items: [
          // Note: use 'items', not 'tasks'
          {
            title: 'Task 1',
            description: 'Description',
            priority: 'HIGH',
          },
        ],
      };
    }

    if (method === 'POST' && path.includes('/recurring-tasks')) {
      return {
        name: 'Weekly Meeting', // Note: use 'name' for the pattern name
        title: 'Team Standup', // Note: use 'title' for task title
        recurrenceType: 'WEEKLY', // Note: use 'recurrenceType', not 'frequency'
        startsAt: '2024-01-01T09:00:00Z', // Note: use 'startsAt', not 'startDate'
        daysOfWeek: [1, 3, 5],
      };
    }

    if (method === 'POST' && path.includes('/dependencies')) {
      return {
        dependencyIds: [
          // Note: use 'dependencyIds', not 'dependencies'
          '550e8400-e29b-41d4-a716-446655440001',
        ],
      };
    }

    return null;
  }
}
