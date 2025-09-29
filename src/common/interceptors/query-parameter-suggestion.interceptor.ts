import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { Request } from 'express';
import { VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';

/**
 * Interceptor to detect common query parameter mistakes and provide helpful suggestions
 *
 * This interceptor runs before validation and checks for common parameter naming mistakes
 * that developers might make, providing helpful error messages with suggestions.
 *
 * Industry best practice: Fail fast with helpful error messages rather than silent failures.
 */
@Injectable()
export class QueryParameterSuggestionInterceptor implements NestInterceptor {
  /**
   * Map of common parameter mistakes to their correct counterparts
   */
  private readonly parameterSuggestions: Record<string, string[]> = {
    // Sorting parameter mistakes
    sort: ['sort_by', 'sort_order'],
    sortBy: ['sort_by'],
    sortby: ['sort_by'],
    'sort-by': ['sort_by'],
    order: ['sort_order'],
    sortOrder: ['sort_order'],
    sortorder: ['sort_order'],
    'sort-order': ['sort_order'],
    direction: ['sort_order'],
    dir: ['sort_order'],

    // Pagination mistakes
    pageSize: ['limit'],
    perPage: ['limit'],
    per_page: ['limit'],
    'per-page': ['limit'],
    size: ['limit'],
    offset: ['page'], // Not directly equivalent, but page is more common
    skip: ['page'],

    // Filtering mistakes
    filter: ['status', 'priority', 'search'],
    q: ['search'],
    query: ['search'],
    keyword: ['search'],
    term: ['search'],
    text: ['search'],

    // Date field mistakes
    createdAt: ['created_after', 'created_before'],
    created: ['created_after', 'created_before'],
    updatedAt: ['created_after', 'created_before'], // Not perfect, but related
    updated: ['created_after', 'created_before'],
    dueDate: ['due_after', 'due_before'],
    due: ['due_after', 'due_before'],

    // Assignment mistakes
    assignee: ['assigneeId'],
    assigned: ['assigneeId'],
    assignedTo: ['assigneeId'],
    assigned_to: ['assigneeId'],
    'assigned-to': ['assigneeId'],
    creator: ['creatorId'],
    createdBy: ['creatorId'],
    created_by: ['creatorId'],
    'created-by': ['creatorId'],
    author: ['creatorId'],
    owner: ['creatorId'],

    // Boolean field mistakes
    archived: ['include_archived'],
    includeArchived: ['include_archived'],
    include_archive: ['include_archived'],
    'include-archived': ['include_archived'],
    withArchived: ['include_archived'],
    with_archived: ['include_archived'],
    'with-archived': ['include_archived'],

    subtasks: ['include_subtasks'],
    includeSubtasks: ['include_subtasks'],
    include_subtask: ['include_subtasks'],
    'include-subtasks': ['include_subtasks'],
    withSubtasks: ['include_subtasks'],
    with_subtasks: ['include_subtasks'],
    'with-subtasks': ['include_subtasks'],
  };

  /**
   * Valid parameter names for different endpoints
   */
  private readonly validTaskFilterParams = [
    'search',
    'status',
    'priority',
    'assigneeId',
    'creatorId',
    'unassigned',
    'tagIds',
    'created_after',
    'created_before',
    'due_after',
    'due_before',
    'completed_after',
    'completed_before',
    'overdue',
    'due_today',
    'due_this_week',
    'include_archived',
    'recurringPatternId',
    'parentId',
    'has_subtasks',
    'is_root_task',
    'include_subtasks',
    'sort_by',
    'sort_order',
    'page',
    'limit',
    'cursor',
  ];

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();
    const queryParams = Object.keys(request.query);

    // Check if this is a tasks endpoint that uses TaskFilterDto
    const isTasksEndpoint = this.isTasksFilterEndpoint(request.url);

    if (isTasksEndpoint && queryParams.length > 0) {
      this.validateTaskFilterParameters(queryParams);
    }

    return next.handle();
  }

  /**
   * Check if the current endpoint uses TaskFilterDto for query parameters
   */
  private isTasksFilterEndpoint(url: string): boolean {
    const tasksFilterEndpoints = [
      '/api/v1/tasks',
      '/api/v1/projects/.*/tasks',
      '/api/v1/projects/.*/tasks/filter',
    ];

    return tasksFilterEndpoints.some(pattern => new RegExp(pattern).test(url));
  }

  /**
   * Validate task filter parameters and provide suggestions for common mistakes
   */
  private validateTaskFilterParameters(queryParams: string[]): void {
    const invalidParams: string[] = [];
    const suggestions: Array<{ param: string; suggestions: string[] }> = [];

    for (const param of queryParams) {
      // Skip valid parameters
      if (this.validTaskFilterParams.includes(param)) {
        continue;
      }

      invalidParams.push(param);

      // Check if we have suggestions for this parameter
      if (this.parameterSuggestions[param]) {
        suggestions.push({
          param,
          suggestions: this.parameterSuggestions[param],
        });
      } else {
        // Try to find similar parameter names using fuzzy matching
        const similarParams = this.findSimilarParameters(param);
        if (similarParams.length > 0) {
          suggestions.push({
            param,
            suggestions: similarParams,
          });
        }
      }
    }

    // If we found invalid parameters, throw a helpful error
    if (invalidParams.length > 0) {
      this.throwParameterSuggestionError(invalidParams, suggestions);
    }
  }

  /**
   * Find similar parameter names using basic string matching
   */
  private findSimilarParameters(param: string): string[] {
    const paramLower = param.toLowerCase();
    const similar: string[] = [];

    // Look for parameters that contain or are contained by the invalid param
    for (const validParam of this.validTaskFilterParams) {
      const validLower = validParam.toLowerCase();

      // Check if they share a common substring of at least 3 characters
      if (this.hasCommonSubstring(paramLower, validLower, 3)) {
        similar.push(validParam);
      }
    }

    // Limit to top 3 suggestions to avoid overwhelming the user
    return similar.slice(0, 3);
  }

  /**
   * Check if two strings have a common substring of at least minLength
   */
  private hasCommonSubstring(
    str1: string,
    str2: string,
    minLength: number,
  ): boolean {
    for (let i = 0; i <= str1.length - minLength; i++) {
      const substring = str1.substring(i, i + minLength);
      if (str2.includes(substring)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Throw a helpful error with parameter suggestions
   */
  private throwParameterSuggestionError(
    invalidParams: string[],
    suggestions: Array<{ param: string; suggestions: string[] }>,
  ): void {
    const errorMessages: string[] = [];

    // Add specific suggestions for parameters we have mappings for
    for (const suggestion of suggestions) {
      if (suggestion.suggestions.length > 0) {
        errorMessages.push(
          VALIDATION_MESSAGES.QUERY_PARAMS.UNKNOWN_PARAM_SUGGESTION(
            suggestion.param,
            suggestion.suggestions,
          ),
        );
      }
    }

    // Add a general message for parameters without specific suggestions
    const paramsWithoutSuggestions = invalidParams.filter(
      param =>
        !suggestions.some(s => s.param === param && s.suggestions.length > 0),
    );

    if (paramsWithoutSuggestions.length > 0) {
      errorMessages.push(
        `Unknown parameters: ${paramsWithoutSuggestions.join(', ')}. ` +
          `Valid parameters are: ${this.validTaskFilterParams.slice(0, 10).join(', ')}, and more.`,
      );
    }

    // Add helpful examples
    errorMessages.push('');
    errorMessages.push('Common examples:');
    errorMessages.push(
      `• ${VALIDATION_MESSAGES.QUERY_PARAMS.EXAMPLES.BASIC_FILTERING}`,
    );
    errorMessages.push(
      `• ${VALIDATION_MESSAGES.QUERY_PARAMS.EXAMPLES.SORTING}`,
    );
    errorMessages.push(
      `• ${VALIDATION_MESSAGES.QUERY_PARAMS.EXAMPLES.PAGINATION}`,
    );
    errorMessages.push(
      `• ${VALIDATION_MESSAGES.QUERY_PARAMS.EXAMPLES.COMBINED}`,
    );

    throw new BadRequestException({
      statusCode: 400,
      error: 'Invalid Query Parameters',
      message: 'One or more query parameters are invalid',
      details: errorMessages,
      hint: 'Check the API documentation for valid parameter names and examples',
    });
  }
}
