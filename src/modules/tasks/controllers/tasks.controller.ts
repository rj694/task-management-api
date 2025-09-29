import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
  StreamableFile,
  NotFoundException,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { ProjectMembershipGuard } from '@common/shared';
import { CurrentUser } from '@common/decorators';
import {
  Cacheable,
  CacheEvict,
  CacheHeaders,
} from '@common/decorators/cache.decorator';
import { UuidValidationPipe } from '@common/pipes';
import type { User } from '@prisma/client';

import {
  TasksService,
  TaskAttachmentsService,
  TaskDependenciesService,
  ResponseTransformationService,
} from '../services';
import { QueueService } from '../../queues/services';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';
import type { Response } from 'express';
/// <reference types="multer" />
import * as fs from 'fs/promises';
import {
  CreateTaskDto,
  CreateTaskWithProjectDto,
  CreateSubtaskDto,
  UpdateTaskDto,
  AssignTaskDto,
  TaskResponseDto,
  TaskFilterDto,
  TaskFilterResponseDto,
  ExportTasksDto,
  ExportJobCreatedDto,
  ExportJobStatusDto,
  BulkTaskUpdateDto,
  BulkTaskUpdateResponseDto,
  BulkTaskDeleteDto,
  BulkTaskDeleteResponseDto,
  DuplicateTaskDto,
  TaskAttachmentResponseDto,
  TaskAttachmentListResponseDto,
  TaskAttachmentStatsResponseDto,
  TaskAttachmentFilterDto,
  UploadTaskAttachmentDto,
  AddTaskDependenciesDto,
  RemoveTaskDependenciesDto,
  TaskDependencyResponseDto,
  DependencyValidationResponseDto,
  DependencyCountResponseDto,
  ExportFormat,
  getExportMimeType,
} from '../dto';
import { QueryParameterSuggestionInterceptor } from '@common/interceptors/query-parameter-suggestion.interceptor';

/**
 * Tasks controller handling all task-related HTTP endpoints
 *
 * Provides RESTful API for task management within projects with comprehensive
 * authentication, validation, and documentation.
 */
@ApiTags('Tasks')
@ApiBearerAuth()
@Controller()
export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
    private readonly taskAttachmentsService: TaskAttachmentsService,
    private readonly taskDependenciesService: TaskDependenciesService,
    private readonly responseTransformationService: ResponseTransformationService,
    private readonly queueService: QueueService,
    @InjectQueue(QUEUE_NAMES.EXPORT) private readonly exportQueue: Queue,
  ) {}

  /**
   * Create a new task within a project
   *
   * Creates a task in the specified project with the authenticated user as the creator.
   * User must be a member of the project to create tasks.
   */
  @Post('projects/:projectId/tasks')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:findAll:*') // Evict all task list caches
  @ApiOperation({
    summary: 'Create a new task',
    description:
      'Creates a new task within the specified project. ' +
      'The authenticated user must be a member of the project. ' +
      'If an assignee is specified, they must also be a project member.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 201,
    description: 'Task created successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid task data or assignee not a project member',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async create(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() createTaskDto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.tasksService.create(
      user.id,
      projectId,
      createTaskDto,
    );
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Create a new task (flat route)
   *
   * Creates a task with the project ID specified in the request body.
   * This is the flat route variant that doesn't require project context in the URL.
   * User must be a member of the specified project to create tasks.
   */
  @Post('tasks')
  @CacheEvict(() => 'TasksController:findAll:*') // Evict all task list caches
  @ApiOperation({
    summary: 'Create a new task (with project in body)',
    description:
      'Creates a new task with the project ID specified in the request body. ' +
      'The authenticated user must be a member of the specified project. ' +
      'If an assignee is specified, they must also be a project member. ' +
      'This flat route variant is useful for API clients that prefer flat resource structures.',
  })
  @ApiResponse({
    status: 201,
    description: 'Task created successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid task data or assignee not a project member',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the specified project',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async createWithProjectInBody(
    @CurrentUser() user: User,
    @Body() createTaskWithProjectDto: CreateTaskWithProjectDto,
  ): Promise<TaskResponseDto> {
    // Defence-in-depth validation: Explicitly check for required projectId
    if (
      !createTaskWithProjectDto.projectId ||
      !createTaskWithProjectDto.projectId.trim()
    ) {
      throw new BadRequestException('Project ID is required');
    }

    // Extract projectId from the body and delegate to the service
    const { projectId, ...createTaskDto } = createTaskWithProjectDto;

    // Validate project access (the service will also do this, but we can fail fast)
    const task = await this.tasksService.create(
      user.id,
      projectId,
      createTaskDto,
    );
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Get all tasks for a project
   *
   * Returns all tasks in the specified project where the user has access.
   * Archived tasks are excluded by default but can be included via query parameter.
   */
  @Get('projects/:projectId/tasks')
  @UseGuards(ProjectMembershipGuard)
  @CacheHeaders({ ttl: 120, etag: true, conditional: true }) // 2 minute browser cache
  @Cacheable({ ttl: 180 }) // Cache for 3 minutes (tasks change frequently)
  @ApiOperation({
    summary: 'Get all tasks for a project',
    description:
      'Retrieves all tasks in the specified project where the authenticated user has access. ' +
      'Results are ordered by position (for drag-and-drop) then by creation time.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiQuery({
    name: 'includeArchived',
    required: false,
    type: Boolean,
    description: 'Whether to include archived tasks in the response',
    example: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: [TaskResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async findAllByProject(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Query('includeArchived') includeArchived?: boolean,
  ): Promise<TaskResponseDto[]> {
    const tasks = await this.tasksService.findAllByProject(
      projectId,
      user.id,
      includeArchived === true,
    );
    return plainToInstance(TaskResponseDto, tasks, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Filter and search tasks with advanced query options
   *
   * Provides comprehensive filtering, searching, and sorting capabilities
   * for tasks within a project. Supports pagination and multiple filter criteria.
   */
  @Get('projects/:projectId/tasks/filter')
  @UseGuards(ProjectMembershipGuard)
  @UseInterceptors(QueryParameterSuggestionInterceptor)
  @Cacheable({ ttl: 120 }) // Cache for 2 minutes (filtered results change frequently)
  @ApiOperation({
    summary: 'Filter and search tasks',
    description:
      'Advanced task filtering with support for status, priority, assignee, ' +
      'dates, tags, and text search. Results are paginated and can be sorted ' +
      'by multiple fields. All filter parameters are optional.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Filtered tasks retrieved successfully',
    type: TaskFilterResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid filter parameters',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async filterTasks(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Query() filterDto: TaskFilterDto,
  ): Promise<TaskFilterResponseDto> {
    const result = await this.tasksService.filterTasks(
      user.id,
      projectId,
      filterDto,
    );

    // Use dedicated transformation service for proper field mapping
    return this.responseTransformationService.transformFilterResponse(result);
  }

  /**
   * Get all tasks accessible to the current user
   *
   * Returns tasks from all projects the user has access to, with optional filtering.
   * Supports both cursor-based and offset-based pagination.
   */
  @Get('tasks')
  @UseInterceptors(QueryParameterSuggestionInterceptor)
  @CacheHeaders({ ttl: 60, etag: true, conditional: true }) // 1 minute browser cache (more dynamic)
  @Cacheable({ ttl: 180 }) // Cache for 3 minutes (cross-project data changes frequently)
  @ApiOperation({
    summary: 'Get all user tasks',
    description:
      'Retrieves all tasks from projects the user has access to. ' +
      'Supports filtering by status, priority, assignee, and search text. ' +
      'Includes comprehensive pagination and sorting options.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search text to match against title and description',
    example: 'bug fix',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filter by task status (can be multiple)',
    isArray: true,
    enum: ['TODO', 'IN_PROGRESS', 'COMPLETED'],
    example: ['TODO', 'IN_PROGRESS'],
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    description: 'Filter by priority (can be multiple)',
    isArray: true,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
    example: ['HIGH', 'URGENT'],
  })
  @ApiQuery({
    name: 'assigneeId',
    required: false,
    description: 'Filter by assignee user ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiQuery({
    name: 'creatorId',
    required: false,
    description: 'Filter by creator user ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiQuery({
    name: 'unassigned',
    required: false,
    description: 'Filter tasks with no assignee',
    type: Boolean,
    example: true,
  })
  @ApiQuery({
    name: 'include_archived',
    required: false,
    description: 'Include archived tasks',
    type: Boolean,
    example: false,
  })
  @ApiQuery({
    name: 'sort_by',
    required: false,
    description: 'Field to sort by (default: position)',
    enum: [
      'created_at',
      'updated_at',
      'due_date',
      'priority',
      'position',
      'title',
      'status',
    ],
    example: 'position',
  })
  @ApiQuery({
    name: 'sort_order',
    required: false,
    description: 'Sort order (default: asc)',
    enum: ['asc', 'desc'],
    example: 'asc',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of items per page',
    type: Number,
    example: 20,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number for offset pagination',
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'Cursor for pagination (base64 encoded)',
    example: 'eyJpZCI6IjEyMyIsInRpbWVzdGFtcCI6IjIwMjQtMDEtMDEifQ==',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully with pagination metadata',
    type: TaskFilterResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async findAllForUser(
    @CurrentUser() user: User,
    @Query() filters: TaskFilterDto,
  ): Promise<TaskFilterResponseDto> {
    const result = await this.tasksService.filterTasksForUser(user.id, filters);

    // Use the existing transformation service method
    return this.responseTransformationService.transformFilterResponse(result);
  }

  /**
   * Get a specific task by ID
   *
   * Returns detailed information about a task if the user has access to the project.
   */
  @Get('tasks/:id')
  @CacheHeaders({ ttl: 120, etag: true, conditional: true }) // 2 minute browser cache
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes (individual tasks are relatively stable)
  @ApiOperation({
    summary: 'Get task by ID',
    description:
      'Retrieves detailed information about a specific task. ' +
      'User must have access to the project containing the task.',
  })
  @ApiParam({
    name: 'id',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Task retrieved successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task not found',
  })
  async findOne(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<TaskResponseDto> {
    const task = await this.tasksService.findById(id, user.id);
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Get a specific task by ID (nested route)
   *
   * Returns detailed information about a task if the user has access to the project.
   * This is the nested route variant that includes project context in the URL.
   */
  @Get('projects/:projectId/tasks/:taskId')
  @UseGuards(ProjectMembershipGuard)
  @CacheHeaders({ ttl: 120, etag: true, conditional: true }) // 2 minute browser cache
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes (individual tasks are relatively stable)
  @ApiOperation({
    summary: 'Get task by ID (with project context)',
    description:
      'Retrieves detailed information about a specific task. ' +
      'User must have access to the project containing the task. ' +
      'This nested route variant validates project access through the URL.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: 200,
    description: 'Task retrieved successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task or project not found',
  })
  async findOneWithProjectContext(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
  ): Promise<TaskResponseDto> {
    // Reuse the same service method as the flat route
    const task = await this.tasksService.findById(taskId, user.id);
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Update a task
   *
   * Updates task information including title, description, status, priority, and due date.
   * User must have access to the project to update tasks.
   */
  @Patch('tasks/:id')
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @ApiOperation({
    summary: 'Update a task',
    description:
      'Updates task information. All fields are optional for partial updates. ' +
      'Status transitions are automatically handled (e.g., setting completed_at when status becomes COMPLETED).',
  })
  @ApiParam({
    name: 'id',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Task updated successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid task data or assignee not a project member',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task not found',
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() updateTaskDto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.tasksService.update(id, user.id, updateTaskDto);
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Update a task (nested route)
   *
   * Updates task information including title, description, status, priority, and due date.
   * This is the nested route variant that includes project context in the URL.
   * User must have access to the project to update tasks.
   */
  @Patch('projects/:projectId/tasks/:taskId')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @ApiOperation({
    summary: 'Update a task (with project context)',
    description:
      'Updates task information. All fields are optional for partial updates. ' +
      'Status transitions are automatically handled (e.g., setting completed_at when status becomes COMPLETED). ' +
      'This nested route variant validates project access through the URL.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: 200,
    description: 'Task updated successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid task data or assignee not a project member',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task or project not found',
  })
  async updateWithProjectContext(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Body() updateTaskDto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    // Reuse the same service method as the flat route
    const task = await this.tasksService.update(taskId, user.id, updateTaskDto);
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Assign or unassign a task
   *
   * Dedicated endpoint for task assignment operations.
   * Assignee must be a member of the project.
   */
  @Patch('tasks/:id/assign')
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @ApiOperation({
    summary: 'Assign or unassign a task',
    description:
      'Assigns a task to a specific user or unassigns it by setting assigneeId to null. ' +
      'The assignee must be a member of the project.',
  })
  @ApiParam({
    name: 'id',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Task assignment updated successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Assignee is not a project member',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task not found',
  })
  async assign(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() assignTaskDto: AssignTaskDto,
  ): Promise<TaskResponseDto> {
    const task = await this.tasksService.assign(id, user.id, assignTaskDto);
    return plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Archive a task (soft delete)
   *
   * Marks a task as archived without permanently deleting it.
   * Archived tasks can be restored by updating their status.
   */
  @Patch('tasks/:id/archive')
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Archive a task',
    description:
      'Archives a task by setting its status to completed and marking it as archived. ' +
      'Archived tasks are hidden from default views but can be retrieved with includeArchived=true.',
  })
  @ApiParam({
    name: 'id',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 204,
    description: 'Task archived successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task not found',
  })
  async archive(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<void> {
    await this.tasksService.archive(id, user.id);
  }

  /**
   * Delete a task permanently
   *
   * Permanently removes a task and all associated data.
   * This operation cannot be undone.
   */
  @Delete('tasks/:id')
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a task permanently',
    description:
      'Permanently deletes a task and all associated data including comments, tags, and activity logs. ' +
      'This operation cannot be undone. Consider archiving instead for reversible removal.',
  })
  @ApiParam({
    name: 'id',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 204,
    description: 'Task deleted successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task not found',
  })
  async remove(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<void> {
    await this.tasksService.hardDelete(id, user.id);
  }

  /**
   * Delete a task permanently (nested route)
   *
   * Permanently removes a task and all associated data.
   * This is the nested route variant that includes project context in the URL.
   * This operation cannot be undone.
   */
  @Delete('projects/:projectId/tasks/:taskId')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:*') // Evict all task-related caches
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a task permanently (with project context)',
    description:
      'Permanently deletes a task and all associated data including comments, tags, and activity logs. ' +
      'This operation cannot be undone. Consider archiving instead for reversible removal. ' +
      'This nested route variant validates project access through the URL.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: 204,
    description: 'Task deleted successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the project',
  })
  @ApiResponse({
    status: 404,
    description: 'Task or project not found',
  })
  async removeWithProjectContext(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
  ): Promise<void> {
    // Reuse the same service method as the flat route
    await this.tasksService.hardDelete(taskId, user.id);
  }

  /**
   * Export tasks to CSV or PDF
   *
   * Creates an asynchronous export job to generate a CSV or PDF file of tasks.
   * The export can be filtered by project, status, and date range. Users can only
   * export tasks from projects they are members of.
   *
   * Export process:
   * 1. Create export job (this endpoint)
   * 2. Poll job status using returned statusUrl
   * 3. Download file when job is completed
   *
   * @example
   * ```json
   * {
   *   "format": "csv",
   *   "projectId": "550e8400-e29b-41d4-a716-446655440000",
   *   "status": ["TODO", "IN_PROGRESS"],
   *   "dateRange": {
   *     "start": "2024-01-01T00:00:00.000Z",
   *     "end": "2024-12-31T23:59:59.999Z"
   *   }
   * }
   * ```
   */
  @Post('tasks/export')
  @ApiOperation({
    summary: 'Export tasks to CSV or PDF',
    description:
      'Creates an asynchronous export job to generate a CSV or PDF file of tasks. ' +
      'Supports filtering by project, status, and date range. ' +
      'Returns a job ID for tracking progress and eventual file download. ' +
      'Export files are automatically cleaned up after 24 hours.',
  })
  @ApiBody({
    type: ExportTasksDto,
    description: 'Export configuration and filters',
    examples: {
      csvExport: {
        summary: 'CSV export with filters',
        value: {
          format: 'csv',
          projectId: '550e8400-e29b-41d4-a716-446655440000',
          status: ['TODO', 'IN_PROGRESS'],
          dateRange: {
            start: '2024-01-01T00:00:00.000Z',
            end: '2024-12-31T23:59:59.999Z',
          },
        },
      },
      pdfExport: {
        summary: 'PDF export all tasks',
        value: {
          format: 'pdf',
          projectId: '550e8400-e29b-41d4-a716-446655440000',
        },
      },
      filteredExport: {
        summary: 'Filtered CSV export',
        value: {
          format: 'csv',
          projectId: '550e8400-e29b-41d4-a716-446655440000',
          status: ['COMPLETED'],
          dateRange: {
            start: '2024-11-01T00:00:00.000Z',
            end: '2024-11-30T23:59:59.999Z',
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Export job created successfully',
    type: ExportJobCreatedDto,
    example: {
      jobId: '12345',
      statusUrl: '/api/tasks/export/12345/status',
      message: 'Export job created successfully. Format: CSV',
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid export parameters',
    example: {
      statusCode: 400,
      message: 'format must be one of the following values: csv, pdf',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
    example: {
      statusCode: 401,
      message: 'Authorization header is required',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to the specified project',
    example: {
      statusCode: 403,
      message: 'Access denied to project',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  async exportTasks(
    @CurrentUser() user: User,
    @Body() exportTasksDto: ExportTasksDto,
  ): Promise<ExportJobCreatedDto> {
    const { format = ExportFormat.CSV, ...filters } = exportTasksDto;

    // Convert date strings to Date objects for the job
    const jobData = {
      userId: user.id,
      filters: {
        ...filters,
        dateRange: filters.dateRange
          ? {
              start: new Date(filters.dateRange.start),
              end: new Date(filters.dateRange.end),
            }
          : undefined,
      },
    };

    // Queue the export job
    const jobType =
      format === ExportFormat.PDF ? 'export-tasks-pdf' : 'export-tasks-csv';
    const job = await this.exportQueue.add(jobType, jobData, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    return {
      jobId: job.id.toString(),
      statusUrl: `/api/tasks/export/${job.id}/status`,
      message: `Export job created successfully. Format: ${format.toUpperCase()}`,
    };
  }

  /**
   * Check export job status
   *
   * Returns the current status of an export job including progress percentage
   * and download URL when the job is completed. Poll this endpoint to track
   * export progress until status becomes 'completed'.
   *
   * Job statuses:
   * - waiting: Job is queued for processing
   * - active: Job is currently being processed
   * - completed: Job finished successfully, file ready for download
   * - failed: Job failed, error message provided
   * - delayed: Job is delayed due to system load
   *
   * @param jobId The export job identifier returned from the export creation endpoint
   */
  @Get('tasks/export/:jobId/status')
  @ApiOperation({
    summary: 'Check export job status and progress',
    description:
      'Returns the current status of an export job with progress tracking. ' +
      'Poll this endpoint to monitor export progress. When status is "completed", ' +
      'the downloadUrl will be available for file retrieval. ' +
      'Failed jobs include error details.',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Export job identifier returned from POST /tasks/export',
    example: '12345',
    schema: { type: 'string' },
  })
  @ApiResponse({
    status: 200,
    description: 'Export job status with progress information',
    type: ExportJobStatusDto,
    examples: {
      waiting: {
        summary: 'Job waiting in queue - Export job is queued for processing',
        value: {
          jobId: '12345',
          status: 'waiting',
          progress: 0,
          createdAt: '2024-01-01T12:00:00.000Z',
        },
      },
      active: {
        summary: 'Job in progress - Export job is currently being processed',
        value: {
          jobId: '12345',
          status: 'active',
          progress: 75,
          createdAt: '2024-01-01T12:00:00.000Z',
        },
      },
      completed: {
        summary:
          'Job completed successfully - Export job finished, file ready for download',
        value: {
          jobId: '12345',
          status: 'completed',
          progress: 100,
          downloadUrl: '/api/tasks/export/12345/download',
          createdAt: '2024-01-01T12:00:00.000Z',
          completedAt: '2024-01-01T12:01:30.000Z',
        },
      },
      failed: {
        summary: 'Job failed - Export job failed with error details',
        value: {
          jobId: '12345',
          status: 'failed',
          progress: 0,
          error: 'Database connection failed',
          createdAt: '2024-01-01T12:00:00.000Z',
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
    example: {
      statusCode: 401,
      message: 'Authorization header is required',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Job does not belong to the authenticated user',
    example: {
      statusCode: 403,
      message: 'Access denied to this export job',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Export job not found',
    example: {
      statusCode: 404,
      message: 'Export job not found',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  async getExportStatus(
    @CurrentUser() user: User,
    @Param('jobId') jobId: string,
  ): Promise<ExportJobStatusDto> {
    const job = await this.exportQueue.getJob(jobId);

    if (!job) {
      throw new NotFoundException('Export job not found');
    }

    // Verify the job belongs to the user
    const jobData = job.data as { userId: string };
    if (jobData.userId !== user.id) {
      throw new NotFoundException('Export job not found');
    }

    const state = await job.getState();
    const progress = job.progress() as number | Record<string, never>;

    const response: ExportJobStatusDto = {
      jobId: job.id.toString(),
      status: state,
      progress: typeof progress === 'number' ? progress : undefined,
      createdAt: new Date(job.timestamp),
    };

    if (state === 'completed') {
      response.downloadUrl = `/api/tasks/export/${job.id}/download`;
      response.completedAt = job.finishedOn
        ? new Date(job.finishedOn)
        : undefined;
    } else if (state === 'failed') {
      response.error = job.failedReason || 'Export failed';
    }

    return response;
  }

  /**
   * Download exported file
   *
   * Downloads the exported file once the export job is complete. The endpoint
   * verifies job ownership, checks completion status, and streams the file with
   * appropriate headers. Files are automatically cleaned up after download.
   *
   * Security notes:
   * - Only the job creator can download the file
   * - Files are deleted 1 minute after successful download
   * - Background cleanup removes files older than 24 hours
   *
   * @param jobId The export job identifier returned from POST /tasks/export
   * @param user The authenticated user (must be the job creator)
   * @param res Express response object for setting headers
   */
  @Get('tasks/export/:jobId/download')
  @ApiOperation({
    summary: 'Download exported CSV or PDF file',
    description:
      'Downloads the exported file once the export job is completed successfully. ' +
      'Verifies that the authenticated user created the export job and that the file is ready. ' +
      'Sets appropriate content headers for file download and schedules automatic cleanup. ' +
      'Files are automatically deleted 1 minute after download and by background cleanup after 24 hours.',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Export job identifier returned from POST /tasks/export',
    example: '12345',
    schema: { type: 'string' },
  })
  @ApiResponse({
    status: 200,
    description: 'Export file download with appropriate content headers',
    content: {
      'application/pdf': {
        schema: {
          type: 'string',
          format: 'binary',
          description: 'PDF file containing formatted task report',
        },
        example: 'Binary PDF content',
      },
      'text/csv': {
        schema: {
          type: 'string',
          format: 'binary',
          description: 'CSV file with task data in tabular format',
        },
        example:
          'id,title,status,priority,created_at\n550e8400...,Example Task,TODO,HIGH,2024-01-01T12:00:00.000Z',
      },
    },
    headers: {
      'Content-Type': {
        description: 'MIME type of the exported file',
        schema: {
          type: 'string',
          enum: ['application/pdf', 'text/csv'],
        },
        example: 'text/csv',
      },
      'Content-Disposition': {
        description: 'Attachment header with original filename',
        schema: { type: 'string' },
        example: 'attachment; filename="tasks-export-2024-01-01.csv"',
      },
      'Content-Length': {
        description: 'Size of the file in bytes',
        schema: { type: 'string' },
        example: '2048',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
    example: {
      statusCode: 401,
      message: 'Authorization header is required',
      timestamp: '2024-01-01T12:00:00.000Z',
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Export job not found, file not ready, or access denied',
    examples: {
      jobNotFound: {
        summary:
          'Export job not found - The specified job ID does not exist or belongs to another user',
        value: {
          statusCode: 404,
          message: 'Export job not found',
          timestamp: '2024-01-01T12:00:00.000Z',
        },
      },
      fileNotReady: {
        summary:
          'Export file not ready - Export job exists but is not completed yet',
        value: {
          statusCode: 404,
          message: 'Export file is not ready yet',
          timestamp: '2024-01-01T12:00:00.000Z',
        },
      },
      fileExpired: {
        summary:
          'Export file no longer available - Export file has been automatically deleted due to age',
        value: {
          statusCode: 404,
          message: 'Export file no longer available',
          timestamp: '2024-01-01T12:00:00.000Z',
        },
      },
    },
  })
  async downloadExport(
    @CurrentUser() user: User,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const job = await this.exportQueue.getJob(jobId);

    if (!job) {
      throw new NotFoundException('Export job not found');
    }

    // Verify the job belongs to the user
    const jobData = job.data as { userId: string };
    if (jobData.userId !== user.id) {
      throw new NotFoundException('Export job not found');
    }

    const state = await job.getState();
    if (state !== 'completed') {
      throw new NotFoundException('Export file is not ready yet');
    }

    const result = job.returnvalue as {
      data?: { filepath: string; filename: string; format: ExportFormat };
    };
    if (!result?.data?.filepath) {
      throw new NotFoundException('Export file not found');
    }

    const { filepath, filename, format } = result.data;

    // Check if file exists
    try {
      await fs.access(filepath);
    } catch {
      throw new NotFoundException('Export file no longer available');
    }

    // Read the file
    const file = await fs.readFile(filepath);

    // Set appropriate headers using type-safe helper
    const contentType = getExportMimeType(format);
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': file.length.toString(),
    });

    // Schedule file deletion after download (give some time for download to complete)
    setTimeout(() => {
      void fs.unlink(filepath).catch(() => {
        // File might already be deleted by cleanup job
      });
    }, 60000); // Delete after 1 minute

    return new StreamableFile(file);
  }

  /**
   * Bulk update multiple tasks
   */
  @Patch('projects/:projectId/tasks/bulk')
  @UseGuards(ProjectMembershipGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk update multiple tasks',
    description:
      'Update multiple tasks within a project in a single operation. ' +
      'Each task can have different update data (title, status, priority, assignee, etc.). ' +
      'Maximum 50 tasks can be updated per request. Returns detailed results for each task.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'UUID of the project containing the tasks to update',
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  @ApiBody({
    type: BulkTaskUpdateDto,
    description:
      'Bulk update request with array of task updates. IMPORTANT: Each update must have "taskId" and "updateData" properties. The task fields must be wrapped inside "updateData".',
    examples: {
      'simple-update': {
        summary: '✅ CORRECT: Simple status and priority updates',
        value: {
          updates: [
            {
              taskId: '550e8400-e29b-41d4-a716-446655440000',
              updateData: {
                status: 'IN_PROGRESS',
                priority: 'HIGH',
              },
            },
            {
              taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
              updateData: {
                status: 'COMPLETED',
              },
            },
          ],
        },
      },
      'comprehensive-update': {
        summary: '✅ CORRECT: Comprehensive task updates',
        value: {
          updates: [
            {
              taskId: '550e8400-e29b-41d4-a716-446655440000',
              updateData: {
                title: 'Updated task title',
                status: 'IN_PROGRESS',
                priority: 'HIGH',
                assigneeId: '660e8400-e29b-41d4-a716-446655440001',
                description: 'Updated task description with more details',
              },
            },
            {
              taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
              updateData: {
                priority: 'LOW',
                position: 10,
              },
            },
          ],
        },
      },
      'common-mistake-missing-wrapper': {
        summary:
          '❌ INCORRECT: Missing "updateData" wrapper (will fail validation)',
        description:
          'This example shows a common mistake where task update fields are placed directly in the update object instead of being wrapped in "updateData"',
        value: {
          updates: [
            {
              taskId: '550e8400-e29b-41d4-a716-446655440000',
              status: 'IN_PROGRESS', // ❌ Should be inside "updateData"
              priority: 'HIGH', // ❌ Should be inside "updateData"
            },
          ],
        },
      },
      'common-mistake-wrong-structure': {
        summary:
          '❌ INCORRECT: Wrong top-level structure (will fail validation)',
        description:
          'This example shows a mistake where "taskIds" is used instead of the correct "updates" array',
        value: {
          taskIds: ['550e8400-e29b-41d4-a716-446655440000'], // ❌ Wrong property name
          updates: {
            // ❌ Should be an array, not an object
            status: 'IN_PROGRESS',
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Bulk update results with success/failure details for each task',
    type: BulkTaskUpdateResponseDto,
    example: {
      totalProcessed: 2,
      successCount: 2,
      failureCount: 0,
      results: [
        {
          taskId: '550e8400-e29b-41d4-a716-446655440000',
          success: true,
        },
        {
          taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
          success: true,
        },
      ],
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid request data or validation errors with helpful guidance',
    examples: {
      'validation-error-missing-wrapper': {
        summary: 'Validation error: Missing updateData wrapper',
        value: {
          statusCode: 400,
          timestamp: '2024-01-01T12:00:00.000Z',
          path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
          method: 'PATCH',
          message:
            'updates must be an array of task update objects. Expected format: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
          requestId: 'req-123',
        },
      },
      'validation-error-empty-array': {
        summary: 'Validation error: Empty updates array',
        value: {
          statusCode: 400,
          timestamp: '2024-01-01T12:00:00.000Z',
          path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
          method: 'PATCH',
          message:
            'At least one task update must be provided in the updates array. Ensure your request body contains: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
          requestId: 'req-124',
        },
      },
      'validation-error-invalid-uuid': {
        summary: 'Validation error: Invalid task UUID',
        value: {
          statusCode: 400,
          timestamp: '2024-01-01T12:00:00.000Z',
          path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
          method: 'PATCH',
          message:
            'taskId must be a valid UUID format (e.g., "550e8400-e29b-41d4-a716-446655440000")',
          requestId: 'req-125',
        },
      },
      'validation-error-too-many-tasks': {
        summary: 'Validation error: Too many tasks in bulk operation',
        value: {
          statusCode: 400,
          timestamp: '2024-01-01T12:00:00.000Z',
          path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
          method: 'PATCH',
          message:
            'Maximum 50 tasks can be updated in a single bulk operation. Please reduce the number of items in the updates array.',
          requestId: 'req-126',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
    example: {
      statusCode: 403,
      timestamp: '2024-01-01T12:00:00.000Z',
      path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
      method: 'PATCH',
      message: 'Insufficient permissions to access this project',
      requestId: 'req-124',
    },
  })
  @CacheEvict('tasks:project:*')
  async bulkUpdate(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() bulkUpdateDto: BulkTaskUpdateDto,
    @CurrentUser() user: User,
  ): Promise<BulkTaskUpdateResponseDto> {
    return this.tasksService.bulkUpdate(user.id, projectId, bulkUpdateDto);
  }

  /**
   * Bulk delete multiple tasks
   */
  @Delete('projects/:projectId/tasks/bulk')
  @UseGuards(ProjectMembershipGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk delete multiple tasks',
    description:
      'Delete multiple tasks within a project in a single operation. ' +
      'All specified tasks will be permanently removed. ' +
      'Maximum 50 tasks can be deleted per request. Returns detailed results for each deletion attempt.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'UUID of the project containing the tasks to delete',
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  @ApiBody({
    type: BulkTaskDeleteDto,
    description: 'Bulk delete request with array of task IDs',
    examples: {
      'few-tasks': {
        summary: 'Delete a few tasks',
        value: {
          taskIds: [
            '550e8400-e29b-41d4-a716-446655440000',
            '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
          ],
        },
      },
      'many-tasks': {
        summary: 'Delete many tasks',
        value: {
          taskIds: [
            '550e8400-e29b-41d4-a716-446655440000',
            '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
            '7ca8c930-4dad-41d1-80b4-00c04fd430c9',
            '8da9d041-4dad-41d1-80b4-00c04fd430da',
            '9eaae152-4dad-41d1-80b4-00c04fd430eb',
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Bulk delete results with success/failure details for each task',
    type: BulkTaskDeleteResponseDto,
    example: {
      totalProcessed: 3,
      successCount: 2,
      failureCount: 1,
      results: [
        {
          taskId: '550e8400-e29b-41d4-a716-446655440000',
          success: true,
        },
        {
          taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
          success: true,
        },
        {
          taskId: '7ca8c930-4dad-41d1-80b4-00c04fd430c9',
          success: false,
          error: 'Task not found',
        },
      ],
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data or validation errors',
    example: {
      statusCode: 400,
      timestamp: '2024-01-01T12:00:00.000Z',
      path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
      method: 'DELETE',
      message: 'taskIds must be an array of UUID strings',
      requestId: 'req-125',
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
    example: {
      statusCode: 403,
      timestamp: '2024-01-01T12:00:00.000Z',
      path: '/api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks/bulk',
      method: 'DELETE',
      message: 'Insufficient permissions to access this project',
      requestId: 'req-126',
    },
  })
  @CacheEvict('tasks:project:*')
  async bulkDelete(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() bulkDeleteDto: BulkTaskDeleteDto,
    @CurrentUser() user: User,
  ): Promise<BulkTaskDeleteResponseDto> {
    return this.tasksService.bulkDelete(user.id, projectId, bulkDeleteDto);
  }

  /**
   * Duplicate an existing task
   */
  @Post('projects/:projectId/tasks/:taskId/duplicate')
  @UseGuards(ProjectMembershipGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Duplicate a task',
    description:
      'Create a duplicate of an existing task with optional customisations',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID to duplicate',
    example: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Task duplicated successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task or project not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  @CacheEvict('tasks:project:*')
  async duplicate(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Body() duplicateDto: DuplicateTaskDto,
    @CurrentUser() user: User,
  ): Promise<TaskResponseDto> {
    const duplicatedTask = await this.tasksService.duplicate(
      taskId,
      user.id,
      duplicateDto,
    );
    return plainToInstance(TaskResponseDto, duplicatedTask);
  }

  /**
   * Create a subtask under a parent task
   *
   * Creates a subtask that inherits the project from its parent.
   * Maximum nesting depth is 2 levels (task -> subtask).
   */
  @Post('projects/:projectId/tasks/:taskId/subtasks')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:findAll:*')
  @ApiOperation({
    summary: 'Create a subtask',
    description:
      'Creates a subtask under the specified parent task. ' +
      'Subtasks inherit the project from their parent and cannot be moved. ' +
      'Maximum nesting depth is 2 levels (no sub-subtasks allowed).',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Parent task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Subtask created successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Parent task not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot create subtasks under a subtask (max 2 levels)',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async createSubtask(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Body() createSubtaskDto: CreateSubtaskDto,
    @CurrentUser() user: User,
  ): Promise<TaskResponseDto> {
    const subtask = await this.tasksService.createSubtask(
      taskId,
      user.id,
      createSubtaskDto,
    );
    return plainToInstance(TaskResponseDto, subtask);
  }

  /**
   * Get all subtasks of a parent task
   *
   * Returns all subtasks ordered by position.
   */
  @Get('projects/:projectId/tasks/:taskId/subtasks')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ key: 'tasks:subtasks', ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get subtasks of a task',
    description:
      'Returns all subtasks of the specified parent task. ' +
      'Subtasks are ordered by their position.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Parent task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiQuery({
    name: 'includeArchived',
    required: false,
    description: 'Include archived subtasks',
    example: false,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subtasks retrieved successfully',
    type: [TaskResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Parent task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getSubtasks(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Query('includeArchived') includeArchived?: boolean,
    @CurrentUser() user?: User,
  ): Promise<TaskResponseDto[]> {
    const subtasks = await this.tasksService.getSubtasks(
      taskId,
      user!.id,
      includeArchived,
    );
    return subtasks.map(subtask => plainToInstance(TaskResponseDto, subtask));
  }

  /**
   * Get a task with its subtasks included
   *
   * Returns a task with all its subtasks in a nested structure.
   */
  @Get('projects/:projectId/tasks/:taskId/with-subtasks')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ key: 'tasks:with-subtasks', ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get task with subtasks',
    description:
      'Returns a task with all its subtasks included in the response. ' +
      'Useful for displaying a task hierarchy.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Task with subtasks retrieved successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getTaskWithSubtasks(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @CurrentUser() user: User,
  ): Promise<TaskResponseDto> {
    const taskWithSubtasks = await this.tasksService.getTaskWithSubtasks(
      taskId,
      user.id,
    );
    return plainToInstance(TaskResponseDto, taskWithSubtasks);
  }

  // ========================================
  // Task Attachments Endpoints
  // ========================================

  /**
   * Upload attachment to a task
   */
  @Post('projects/:projectId/tasks/:taskId/attachments')
  @UseGuards(ProjectMembershipGuard)
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload task attachment',
    description: 'Upload a file as attachment to a task',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'File upload',
    type: UploadTaskAttachmentDto,
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Attachment uploaded successfully',
    type: TaskAttachmentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid file or validation failed',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async uploadTaskAttachment(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<TaskAttachmentResponseDto> {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    // Type guard to ensure file is properly typed

    const uploadedFile = file as unknown as Express.Multer.File;
    const fileMetadata = {
      originalname: uploadedFile.originalname,

      mimetype: uploadedFile.mimetype,

      size: uploadedFile.size,

      buffer: uploadedFile.buffer,
    };

    const attachment = await this.taskAttachmentsService.createAttachment({
      taskId,
      userId: user.id,
      file: fileMetadata,
    });

    return plainToInstance(TaskAttachmentResponseDto, attachment);
  }

  /**
   * Get all attachments for a task
   */
  @Get('projects/:projectId/tasks/:taskId/attachments')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get task attachments',
    description: 'Get all attachments for a task with pagination and filtering',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of task attachments',
    type: TaskAttachmentListResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getTaskAttachments(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Query() filterDto: TaskAttachmentFilterDto,
    @CurrentUser() user: User,
  ): Promise<TaskAttachmentListResponseDto> {
    filterDto.validatePagination();

    const result = await this.taskAttachmentsService.getTaskAttachments(
      taskId,
      user.id,
      {
        mimeType: filterDto.mimeType,
        userId: filterDto.userId,
        limit: filterDto.limit,
        offset: filterDto.offset,
      },
    );

    // Apply additional filtering based on file type category
    let filteredAttachments = result.attachments;
    const mimeTypeFilter = filterDto.getMimeTypeFilter();
    if (mimeTypeFilter) {
      filteredAttachments = result.attachments.filter(attachment =>
        mimeTypeFilter.includes(attachment.mime_type),
      );
    }

    // Apply filename search filter
    if (filterDto.filename) {
      const searchTerm = filterDto.filename.toLowerCase();
      filteredAttachments = filteredAttachments.filter(attachment =>
        attachment.original_filename.toLowerCase().includes(searchTerm),
      );
    }

    const responseData = {
      attachments: filteredAttachments,
      total: result.total,
      offset: filterDto.offset || 0,
      limit: filterDto.limit || 20,
    };

    return plainToInstance(TaskAttachmentListResponseDto, responseData);
  }

  /**
   * Download task attachment
   */
  @Get('projects/:projectId/tasks/:taskId/attachments/:attachmentId')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Download task attachment',
    description: 'Download a specific task attachment file',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Attachment file content',
    schema: {
      type: 'string',
      format: 'binary',
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Attachment not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async downloadTaskAttachment(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Param('attachmentId', UuidValidationPipe) attachmentId: string,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const fileData = await this.taskAttachmentsService.downloadAttachment(
      attachmentId,
      user.id,
    );

    // Set appropriate headers
    const filename = fileData.originalName;
    const contentType = fileData.mimeType;

    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': fileData.fileSize.toString(),
    });

    return new StreamableFile(fileData.buffer);
  }

  /**
   * Delete task attachment
   */
  @Delete('projects/:projectId/tasks/:taskId/attachments/:attachmentId')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict('task-attachments')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete task attachment',
    description: 'Delete a specific task attachment',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Attachment deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Attachment not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have permission to delete this attachment',
  })
  async deleteTaskAttachment(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Param('attachmentId', UuidValidationPipe) attachmentId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.taskAttachmentsService.deleteAttachment(attachmentId, user.id);
  }

  /**
   * Get task attachment statistics
   */
  @Get('projects/:projectId/tasks/:taskId/attachments/stats')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get task attachment statistics',
    description: 'Get statistics about attachments for a task',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Attachment statistics',
    type: TaskAttachmentStatsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getTaskAttachmentStats(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @CurrentUser() user: User,
  ): Promise<TaskAttachmentStatsResponseDto> {
    const stats = await this.taskAttachmentsService.getAttachmentStats(
      taskId,
      user.id,
    );

    return plainToInstance(TaskAttachmentStatsResponseDto, stats);
  }

  // ========================================
  // Task Dependencies Endpoints
  // ========================================

  /**
   * Add dependencies to a task
   *
   * Adds one or more tasks that must be completed before this task can be completed.
   * All dependencies must be in the same project.
   */
  @Post('projects/:projectId/tasks/:taskId/dependencies')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:*') // Evict all task caches
  @ApiOperation({
    summary: 'Add dependencies to a task',
    description:
      'Adds one or more tasks that must be completed before this task can be completed',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    type: String,
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Dependencies added successfully',
    type: [TaskDependencyResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid dependencies or circular dependency detected',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async addDependencies(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Body() dto: AddTaskDependenciesDto,
    @CurrentUser() user: User,
  ): Promise<TaskDependencyResponseDto[]> {
    await this.taskDependenciesService.addDependencies(
      taskId,
      dto.dependencyIds,
      user.id,
    );

    // Return the updated list of dependencies
    const dependencies = await this.taskDependenciesService.getDependencies(
      taskId,
      user.id,
    );

    return plainToInstance(TaskDependencyResponseDto, dependencies);
  }

  /**
   * Remove dependencies from a task
   *
   * Removes one or more task dependencies.
   */
  @Delete('projects/:projectId/tasks/:taskId/dependencies')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'TasksController:*') // Evict all task caches
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove dependencies from a task',
    description: 'Removes one or more task dependencies',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    type: String,
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Dependencies removed successfully',
    type: DependencyCountResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async removeDependencies(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @Body() dto: RemoveTaskDependenciesDto,
    @CurrentUser() user: User,
  ): Promise<DependencyCountResponseDto> {
    const result = await this.taskDependenciesService.removeDependencies(
      taskId,
      dto.dependencyIds,
      user.id,
    );

    return plainToInstance(DependencyCountResponseDto, result);
  }

  /**
   * Get task dependencies
   *
   * Returns all tasks that must be completed before this task can be completed.
   */
  @Get('projects/:projectId/tasks/:taskId/dependencies')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ key: 'TasksController:getDependencies', ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get task dependencies',
    description:
      'Returns all tasks that must be completed before this task can be completed',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    type: String,
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Task dependencies retrieved successfully',
    type: [TaskDependencyResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getDependencies(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @CurrentUser() user: User,
  ): Promise<TaskDependencyResponseDto[]> {
    const dependencies = await this.taskDependenciesService.getDependencies(
      taskId,
      user.id,
    );

    return plainToInstance(TaskDependencyResponseDto, dependencies);
  }

  /**
   * Get task dependents
   *
   * Returns all tasks that depend on this task being completed.
   */
  @Get('projects/:projectId/tasks/:taskId/dependents')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ key: 'TasksController:getDependents', ttl: 300 }) // Cache for 5 minutes
  @ApiOperation({
    summary: 'Get task dependents',
    description: 'Returns all tasks that depend on this task being completed',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    type: String,
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Task dependents retrieved successfully',
    type: [TaskDependencyResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async getDependents(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @CurrentUser() user: User,
  ): Promise<TaskDependencyResponseDto[]> {
    const dependents = await this.taskDependenciesService.getDependents(
      taskId,
      user.id,
    );

    return plainToInstance(TaskDependencyResponseDto, dependents);
  }

  /**
   * Check if a task can be completed
   *
   * Validates whether all dependencies are satisfied for task completion.
   */
  @Get('projects/:projectId/tasks/:taskId/dependencies/validation')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Check if a task can be completed',
    description:
      'Validates whether all dependencies are satisfied for task completion',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    type: String,
  })
  @ApiParam({
    name: 'taskId',
    description: 'Task ID',
    type: String,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Validation result retrieved successfully',
    type: DependencyValidationResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User does not have access to the project',
  })
  async validateDependencies(
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Param('taskId', UuidValidationPipe) taskId: string,
    @CurrentUser() _user: User,
  ): Promise<DependencyValidationResponseDto> {
    const validation =
      await this.taskDependenciesService.canCompleteTask(taskId);

    return plainToInstance(DependencyValidationResponseDto, validation);
  }
}
