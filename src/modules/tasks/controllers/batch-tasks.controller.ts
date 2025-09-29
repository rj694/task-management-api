import {
  Controller,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { CurrentUser, BatchOperation } from '@common/decorators';
import { ProjectMembershipGuard } from '@common/shared';
import { UuidValidationPipe } from '@common/pipes';
import type { User } from '@prisma/client';

import { TasksService } from '../services';
import {
  BatchCreateTasksDto,
  BatchUpdateTasksDto,
  BatchDeleteTasksDto,
  BatchCreateTasksResultDto,
  BatchUpdateTasksResultDto,
  BatchDeleteTasksResultDto,
  TaskResponseDto,
} from '../dto';

/**
 * Batch Tasks Controller
 *
 * Handles bulk operations on tasks for improved performance and user experience.
 * All endpoints require authentication and support partial success modes.
 *
 * Features:
 * - Bulk task creation with validation
 * - Bulk task updates with selective field updates
 * - Bulk task deletion (soft or hard delete)
 * - Rate limiting and request validation
 * - Comprehensive error handling and reporting
 * - Transaction support for data consistency
 */
@ApiTags('Tasks (Batch Operations)')
@ApiBearerAuth()
@Controller()
export class BatchTasksController {
  constructor(private readonly tasksService: TasksService) {}

  /**
   * Batch create tasks
   *
   * Creates multiple tasks in a single operation with comprehensive validation
   * and error handling. Supports partial success mode where some tasks can
   * be created even if others fail.
   */
  @Post('projects/:projectId/tasks/batch/create')
  @UseGuards(ProjectMembershipGuard)
  @BatchOperation({
    maxItems: 50,
    allowPartialSuccess: true,
    useTransaction: true,
    timeoutMs: 45000, // 45 seconds for large batches
    rateLimit: {
      maxBatchesPerWindow: 5,
      windowMs: 60000, // 1 minute
    },
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiParam({
    name: 'projectId',
    description: 'The ID of the project to create tasks in',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiOperation({
    summary: 'Batch create tasks',
    description:
      'Creates multiple tasks in a single operation. Supports up to 50 tasks per batch ' +
      'with automatic validation, error handling, and partial success mode. ' +
      'All tasks are created within a database transaction for consistency.',
  })
  @ApiBody({
    type: BatchCreateTasksDto,
    description: 'Batch task creation request with array of task data',
    examples: {
      example1: {
        summary: 'Create multiple tasks',
        value: {
          items: [
            {
              title: 'Setup development environment',
              description: 'Install required tools and dependencies',
              priority: 'HIGH',
              status: 'TODO',
            },
            {
              title: 'Write unit tests',
              description: 'Create comprehensive test coverage',
              priority: 'MEDIUM',
              assigneeId: '660e8400-e29b-41d4-a716-446655440001',
            },
          ],
          metadata: {
            description: 'Sprint 1 task creation',
            stopOnError: false,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Tasks created successfully (full or partial success)',
    schema: {
      type: 'object',
      properties: {
        totalItems: { type: 'number', example: 2 },
        successCount: { type: 'number', example: 2 },
        errorCount: { type: 'number', example: 0 },
        successful: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'number', example: 0 },
              item: { type: 'object' },
              result: { type: 'object' },
            },
          },
        },
        errors: { type: 'array', items: { type: 'object' } },
        status: { type: 'string', example: 'completed' },
        metadata: {
          type: 'object',
          properties: {
            batchId: { type: 'string', example: 'batch_1234567890_abc' },
            executionTimeMs: { type: 'number', example: 1250 },
            processedAt: {
              type: 'string',
              example: '2024-01-15T10:30:00.000Z',
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data or exceeds batch limits',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 400 },
        message: { type: 'string', example: 'Maximum 50 items allowed' },
        error: { type: 'string', example: 'Bad Request' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: HttpStatus.REQUEST_TIMEOUT,
    description: 'Batch operation exceeded timeout limit',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Batch rate limit exceeded',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example:
            'Batch operation rate limit exceeded. Maximum 5 batch operations per 60 seconds.',
        },
        resetInMs: { type: 'number', example: 45000 },
      },
    },
  })
  async batchCreateTasks(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() batchDto: BatchCreateTasksDto,
  ): Promise<BatchCreateTasksResultDto> {
    const result = await this.tasksService.batchCreateTasks(
      user.id,
      projectId,
      batchDto,
    );

    // Transform task objects in successful results to camelCase format
    if (result.successful) {
      result.successful = result.successful.map(successItem => ({
        ...successItem,
        result: plainToInstance(TaskResponseDto, successItem.result, {
          excludeExtraneousValues: true,
          enableImplicitConversion: true,
          exposeDefaultValues: true,
        }),
      }));
    }

    return result;
  }

  /**
   * Batch update tasks
   *
   * Updates multiple tasks in a single operation with selective field updates.
   * Only specified fields are updated, leaving other fields unchanged.
   */
  @Patch('projects/:projectId/tasks/batch/update')
  @UseGuards(ProjectMembershipGuard)
  @BatchOperation({
    maxItems: 100,
    allowPartialSuccess: true,
    useTransaction: true,
    timeoutMs: 60000, // 1 minute for large update batches
    rateLimit: {
      maxBatchesPerWindow: 8,
      windowMs: 60000,
    },
  })
  @ApiParam({
    name: 'projectId',
    description: 'The ID of the project containing the tasks to update',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiOperation({
    summary: 'Batch update tasks',
    description:
      'Updates multiple tasks in a single operation. Supports up to 100 tasks per batch ' +
      'with selective field updates and comprehensive error handling. ' +
      'Only provided fields are updated, others remain unchanged.',
  })
  @ApiBody({
    type: BatchUpdateTasksDto,
    description: 'Batch task update request with array of task updates',
    examples: {
      example1: {
        summary: 'Update task statuses and assignees',
        value: {
          items: [
            {
              id: '880e8400-e29b-41d4-a716-446655440003',
              status: 'IN_PROGRESS',
              assigneeId: '660e8400-e29b-41d4-a716-446655440001',
            },
            {
              id: '990e8400-e29b-41d4-a716-446655440004',
              status: 'COMPLETED',
              priority: 'LOW',
            },
          ],
          metadata: {
            description: 'Sprint progress update',
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Tasks updated successfully (full or partial success)',
    schema: {
      type: 'object',
      properties: {
        totalItems: { type: 'number' },
        successCount: { type: 'number' },
        errorCount: { type: 'number' },
        successful: { type: 'array', items: { type: 'object' } },
        errors: { type: 'array', items: { type: 'object' } },
        status: { type: 'string' },
        metadata: { type: 'object' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: HttpStatus.REQUEST_TIMEOUT,
    description: 'Operation timeout',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Rate limit exceeded',
  })
  async batchUpdateTasks(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() batchDto: BatchUpdateTasksDto,
  ): Promise<BatchUpdateTasksResultDto> {
    const result = await this.tasksService.batchUpdateTasks(
      user.id,
      projectId,
      batchDto,
    );

    // Transform task objects in successful results to camelCase format
    if (result.successful) {
      result.successful = result.successful.map(successItem => ({
        ...successItem,
        result: plainToInstance(TaskResponseDto, successItem.result, {
          excludeExtraneousValues: true,
          enableImplicitConversion: true,
          exposeDefaultValues: true,
        }),
      }));
    }

    return result;
  }

  /**
   * Batch delete tasks
   *
   * Deletes multiple tasks in a single operation. Supports both soft delete
   * (archive) and hard delete (permanent removal) modes per task.
   */
  @Delete('projects/:projectId/tasks/batch/delete')
  @UseGuards(ProjectMembershipGuard)
  @BatchOperation({
    maxItems: 200,
    allowPartialSuccess: true,
    useTransaction: true,
    timeoutMs: 90000, // 1.5 minutes for large deletion batches
    rateLimit: {
      maxBatchesPerWindow: 3,
      windowMs: 60000,
    },
  })
  @HttpCode(HttpStatus.OK)
  @ApiParam({
    name: 'projectId',
    description: 'The ID of the project containing the tasks to delete',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiOperation({
    summary: 'Batch delete tasks',
    description:
      'Deletes multiple tasks in a single operation. Supports up to 200 tasks per batch ' +
      'with options for soft delete (archive) or hard delete (permanent removal). ' +
      'Hard delete will permanently remove all associated data.',
  })
  @ApiBody({
    type: BatchDeleteTasksDto,
    description:
      'Batch task deletion request with array of task IDs and deletion options',
    examples: {
      example1: {
        summary: 'Archive multiple tasks',
        value: {
          items: [
            { id: '880e8400-e29b-41d4-a716-446655440003', hardDelete: false },
            { id: '990e8400-e29b-41d4-a716-446655440004', hardDelete: false },
          ],
          metadata: {
            description: 'Archive completed sprint tasks',
          },
        },
      },
      example2: {
        summary: 'Permanently delete tasks',
        value: {
          items: [
            { id: '880e8400-e29b-41d4-a716-446655440005', hardDelete: true },
          ],
          metadata: {
            description: 'Permanently remove test tasks',
            stopOnError: true,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Tasks deleted successfully (full or partial success)',
    schema: {
      type: 'object',
      properties: {
        totalItems: { type: 'number' },
        successCount: { type: 'number' },
        errorCount: { type: 'number' },
        successful: { type: 'array', items: { type: 'object' } },
        errors: { type: 'array', items: { type: 'object' } },
        status: { type: 'string' },
        metadata: { type: 'object' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Insufficient permissions for some tasks',
  })
  @ApiResponse({
    status: HttpStatus.REQUEST_TIMEOUT,
    description: 'Operation timeout',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Rate limit exceeded',
  })
  async batchDeleteTasks(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() batchDto: BatchDeleteTasksDto,
  ): Promise<BatchDeleteTasksResultDto> {
    const result = await this.tasksService.batchDeleteTasks(
      user.id,
      projectId,
      batchDto,
    );

    // No transformation needed for delete operations as they only return task IDs
    return result;
  }
}
