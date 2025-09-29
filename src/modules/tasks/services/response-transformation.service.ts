import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import {
  TaskResponseDto,
  TaskFilterResponseDto,
  RecurringTaskResponseDto,
} from '../dto';
import type { TaskFilterServiceResponse } from '../dto/task-filter-response.dto';
import type { TaskWithDetails } from './tasks.service';
import type { RecurringTaskPattern, User, Prisma } from '@prisma/client';

/**
 * Response Transformation Service
 *
 * Handles complex response transformations for task-related endpoints,
 * ensuring consistent camelCase response formats across all API responses.
 *
 * This service provides explicit transformation methods that bypass
 * complex nested DTO transformation issues with the global ClassSerializerInterceptor.
 */
@Injectable()
export class ResponseTransformationService {
  /**
   * Safely cast JsonValue to string array with runtime validation
   */
  private safeStringArrayCast(
    value: Prisma.JsonValue,
  ): string[] | null | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }

    if (Array.isArray(value)) {
      // Validate all elements are strings
      if (value.every((item): item is string => typeof item === 'string')) {
        return value;
      }
    }

    // Return empty array as fallback for invalid data
    return [];
  }

  /**
   * Safely cast JsonValue to number array with runtime validation
   */
  private safeNumberArrayCast(
    value: Prisma.JsonValue,
  ): number[] | null | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }

    if (Array.isArray(value)) {
      // Validate all elements are numbers
      if (value.every((item): item is number => typeof item === 'number')) {
        return value;
      }
    }

    // Return empty array as fallback for invalid data
    return [];
  }

  /**
   * Transform filtering service response to consistent camelCase format
   *
   * This method handles the complex nested transformation that the global
   * ClassSerializerInterceptor struggles with, ensuring all fields are
   * properly converted from snake_case to camelCase.
   *
   * @param serviceResponse - Raw service response with snake_case fields
   * @returns Properly formatted response with camelCase fields
   */
  transformFilterResponse(
    serviceResponse: TaskFilterServiceResponse,
  ): TaskFilterResponseDto {
    // Manually transform all task fields to ensure consistent camelCase format
    // This approach bypasses the issues with nested DTO transformation in class-transformer
    const transformedTasks: TaskResponseDto[] = serviceResponse.tasks.map(
      (task: TaskWithDetails) => ({
        id: task.id,
        title: task.title,
        description: task.description ?? undefined, // Convert null to undefined
        status: task.status,
        priority: task.priority,
        position: task.position,
        dueDate: task.due_date ?? undefined, // snake_case → camelCase, null → undefined
        completedAt: task.completed_at ?? undefined, // snake_case → camelCase, null → undefined
        isArchived: task.is_archived, // snake_case → camelCase
        createdAt: task.created_at, // snake_case → camelCase
        updatedAt: task.updated_at, // snake_case → camelCase
        project: task.project
          ? {
              ...task.project,
              color: task.project.color ?? '#3b82f6', // Use default color when null
            }
          : task.project,
        assignee: task.assignee
          ? {
              id: task.assignee.id,
              email: task.assignee.email,
              username: task.assignee.username ?? undefined, // Convert null to undefined
              firstName: task.assignee.first_name ?? undefined, // snake_case → camelCase, null → undefined
              lastName: task.assignee.last_name ?? undefined, // snake_case → camelCase, null → undefined
            }
          : undefined,
        creator: {
          id: task.creator.id,
          email: task.creator.email,
          username: task.creator.username ?? undefined, // Convert null to undefined
          firstName: task.creator.first_name ?? undefined, // snake_case → camelCase, null → undefined
          lastName: task.creator.last_name ?? undefined, // snake_case → camelCase, null → undefined
        },
        commentCount: task.commentCount,
        tagCount: task.tagCount,
        parentId: task.parent_id ?? undefined, // snake_case → camelCase, null → undefined
        subtaskCount: task.subtaskCount,
      }),
    );

    // Manually construct the response with camelCase fields
    const response: TaskFilterResponseDto = {
      tasks: transformedTasks,
      meta: {
        page: serviceResponse.meta.page,
        limit: serviceResponse.meta.limit,
        total: serviceResponse.meta.total,
        totalPages: serviceResponse.meta.total_pages,
        hasNext: serviceResponse.meta.has_next,
        hasPrevious: serviceResponse.meta.has_previous,
      },
      filtersApplied: serviceResponse.filters_applied,
    };

    return response;
  }

  /**
   * Transform individual task response (utility method)
   *
   * Provides a standardised way to transform individual task objects
   * using the same approach as the working task endpoints.
   *
   * @param task - Raw task data from service/database
   * @returns Transformed task with camelCase fields
   */
  transformTaskResponse(task: TaskWithDetails): TaskResponseDto {
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Transform array of tasks (utility method)
   *
   * Efficiently transforms multiple tasks using the proven transformation approach.
   *
   * @param tasks - Array of raw task data
   * @returns Array of transformed tasks with camelCase fields
   */
  transformTaskArrayResponse(tasks: TaskWithDetails[]): TaskResponseDto[] {
    return plainToInstance(TaskResponseDto, tasks, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Transform recurring task pattern to consistent camelCase format
   *
   * Manually transforms snake_case database fields to camelCase API response fields,
   * using the same proven approach as task transformations.
   *
   * @param pattern - Raw recurring task pattern from database
   * @returns Properly formatted response with camelCase fields
   */
  transformRecurringTaskResponse(
    pattern: RecurringTaskPattern & {
      assignee?: User | null;
      created_by: User;
    },
  ): RecurringTaskResponseDto {
    return {
      id: pattern.id,
      name: pattern.name,
      description: pattern.description ?? undefined,
      title: pattern.title,
      taskDescription: pattern.task_description ?? undefined, // snake_case → camelCase
      priority: pattern.priority,
      estimatedHours: pattern.estimated_hours ?? undefined, // snake_case → camelCase
      tags: this.safeStringArrayCast(pattern.tags),
      recurrenceType: pattern.recurrence_type, // snake_case → camelCase
      intervalValue: pattern.interval_value, // snake_case → camelCase
      daysOfWeek: this.safeNumberArrayCast(pattern.days_of_week), // snake_case → camelCase
      dayOfMonth: pattern.day_of_month ?? undefined, // snake_case → camelCase
      timeOfDay: pattern.time_of_day ?? undefined, // snake_case → camelCase
      startsAt: pattern.starts_at, // snake_case → camelCase
      endsAt: pattern.ends_at ?? undefined, // snake_case → camelCase
      maxOccurrences: pattern.max_occurrences ?? undefined, // snake_case → camelCase
      autoAssign: pattern.auto_assign, // snake_case → camelCase
      daysUntilDue: pattern.days_until_due ?? undefined, // snake_case → camelCase
      isActive: pattern.is_active, // snake_case → camelCase
      isPaused: pattern.is_paused, // snake_case → camelCase
      totalGenerated: pattern.total_generated, // snake_case → camelCase
      lastGeneratedAt: pattern.last_generated_at ?? undefined, // snake_case → camelCase
      nextGeneration: pattern.next_generation ?? undefined, // snake_case → camelCase
      projectId: pattern.project_id, // snake_case → camelCase
      assignee: pattern.assignee
        ? {
            id: pattern.assignee.id,
            email: pattern.assignee.email,
            username: pattern.assignee.username ?? undefined,
            firstName: pattern.assignee.first_name ?? undefined, // snake_case → camelCase
            lastName: pattern.assignee.last_name ?? undefined, // snake_case → camelCase
          }
        : undefined,
      createdBy: {
        id: pattern.created_by.id,
        email: pattern.created_by.email,
        username: pattern.created_by.username ?? undefined,
        firstName: pattern.created_by.first_name ?? undefined, // snake_case → camelCase
        lastName: pattern.created_by.last_name ?? undefined, // snake_case → camelCase
      },
      createdAt: pattern.created_at, // snake_case → camelCase
      updatedAt: pattern.updated_at, // snake_case → camelCase
    };
  }

  /**
   * Transform array of recurring task patterns (utility method)
   *
   * Efficiently transforms multiple recurring task patterns using manual transformation.
   *
   * @param patterns - Array of raw recurring task pattern data
   * @returns Array of transformed patterns with camelCase fields
   */
  transformRecurringTaskArrayResponse(
    patterns: Array<
      RecurringTaskPattern & {
        assignee?: User | null;
        created_by: User;
      }
    >,
  ): RecurringTaskResponseDto[] {
    return patterns.map(pattern =>
      this.transformRecurringTaskResponse(pattern),
    );
  }
}
