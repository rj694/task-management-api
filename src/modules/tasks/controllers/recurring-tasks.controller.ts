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
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { ProjectMembershipGuard } from '@common/shared';
import { CurrentUser } from '@common/decorators';
import { Cacheable, CacheEvict } from '@common/decorators/cache.decorator';
import { UuidValidationPipe } from '@common/pipes';
import type { User } from '@prisma/client';

import { RecurringTasksService } from '../services';
import {
  CreateRecurringTaskDto,
  UpdateRecurringTaskDto,
  RecurringTaskResponseDto,
  RecurringTaskFilterDto,
  RecurringTaskFilterResponseDto,
} from '../dto';

/**
 * Controller for managing recurring task patterns
 *
 * Provides endpoints for creating, updating, and managing
 * recurring task patterns that automatically generate tasks
 * based on defined schedules.
 *
 * Updated to use ResponseTransformationService for consistent camelCase responses.
 */
@ApiTags('Recurring Tasks')
@ApiBearerAuth()
@Controller()
export class RecurringTasksController {
  constructor(private readonly recurringTasksService: RecurringTasksService) {}

  /**
   * Create a new recurring task pattern
   */
  @Post('projects/:projectId/recurring-tasks')
  @UseGuards(ProjectMembershipGuard)
  @CacheEvict(() => 'RecurringTasksController:*') // Evict all recurring task caches
  @ApiOperation({
    summary: 'Create a recurring task pattern',
    description:
      'Creates a new recurring task pattern that will automatically generate tasks ' +
      'based on the specified recurrence rules. The authenticated user must be a ' +
      'member of the project.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 201,
    description: 'Recurring task pattern created successfully',
    type: RecurringTaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid pattern configuration',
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
    @Body() createRecurringTaskDto: CreateRecurringTaskDto,
  ): Promise<RecurringTaskResponseDto> {
    const pattern = await this.recurringTasksService.create(
      user.id,
      projectId,
      createRecurringTaskDto,
    );

    return plainToInstance(RecurringTaskResponseDto, pattern, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Get all recurring task patterns for a project
   */
  @Get('projects/:projectId/recurring-tasks')
  @UseGuards(ProjectMembershipGuard)
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes (recurring patterns change infrequently)
  @ApiOperation({
    summary: 'List recurring task patterns',
    description:
      'Returns a paginated list of recurring task patterns for the specified project. ' +
      'Supports filtering by status, recurrence type, assignee, and more.',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'List of recurring task patterns',
    type: RecurringTaskFilterResponseDto,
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
  async findAll(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Query() filter: RecurringTaskFilterDto,
  ): Promise<RecurringTaskFilterResponseDto> {
    const result = await this.recurringTasksService.findAll(
      user.id,
      projectId,
      filter,
    );

    return {
      ...result,
      data: plainToInstance(RecurringTaskResponseDto, result.data, {
        excludeExtraneousValues: true,
        enableImplicitConversion: true,
        exposeDefaultValues: true,
      }),
    };
  }

  /**
   * Get a single recurring task pattern
   */
  @Get('recurring-tasks/:id')
  @Cacheable({ ttl: 600 }) // Cache for 10 minutes (individual patterns are very stable)
  @ApiOperation({
    summary: 'Get a recurring task pattern',
    description:
      'Returns detailed information about a specific recurring task pattern, ' +
      'including recent generated tasks.',
  })
  @ApiParam({
    name: 'id',
    description: 'Recurring task pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurring task pattern details',
    type: RecurringTaskResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to this pattern',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurring task pattern not found',
  })
  async findOne(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<RecurringTaskResponseDto> {
    const pattern = await this.recurringTasksService.findOne(user.id, id);

    return plainToInstance(RecurringTaskResponseDto, pattern, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Update a recurring task pattern
   */
  @Patch('recurring-tasks/:id')
  @CacheEvict(() => 'RecurringTasksController:*') // Evict all recurring task caches
  @ApiOperation({
    summary: 'Update a recurring task pattern',
    description:
      'Updates an existing recurring task pattern. Only the creator or project admin ' +
      'can update patterns. Changes to recurrence rules will affect future task generation.',
  })
  @ApiParam({
    name: 'id',
    description: 'Recurring task pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurring task pattern updated successfully',
    type: RecurringTaskResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid pattern configuration',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User cannot update this pattern',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurring task pattern not found',
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() updateRecurringTaskDto: UpdateRecurringTaskDto,
  ): Promise<RecurringTaskResponseDto> {
    const pattern = await this.recurringTasksService.update(
      user.id,
      id,
      updateRecurringTaskDto,
    );

    return plainToInstance(RecurringTaskResponseDto, pattern, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Delete a recurring task pattern
   */
  @Delete('recurring-tasks/:id')
  @CacheEvict(() => 'RecurringTasksController:*') // Evict all recurring task caches
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a recurring task pattern',
    description:
      'Deletes a recurring task pattern. Only the creator or project admin can delete patterns. ' +
      'This does not delete already generated tasks.',
  })
  @ApiParam({
    name: 'id',
    description: 'Recurring task pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 204,
    description: 'Recurring task pattern deleted successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User cannot delete this pattern',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurring task pattern not found',
  })
  async remove(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<void> {
    await this.recurringTasksService.remove(user.id, id);
  }

  /**
   * Pause a recurring task pattern
   */
  @Post('recurring-tasks/:id/pause')
  @CacheEvict(() => 'RecurringTasksController:*') // Evict all recurring task caches
  @ApiOperation({
    summary: 'Pause a recurring task pattern',
    description:
      'Pauses task generation for a recurring pattern. The pattern remains active ' +
      'but will not generate new tasks until resumed.',
  })
  @ApiParam({
    name: 'id',
    description: 'Recurring task pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurring task pattern paused successfully',
    type: RecurringTaskResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to this pattern',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurring task pattern not found',
  })
  @ApiResponse({
    status: 409,
    description: 'Pattern is already paused',
  })
  async pause(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<RecurringTaskResponseDto> {
    const pattern = await this.recurringTasksService.pause(user.id, id);

    return plainToInstance(RecurringTaskResponseDto, pattern, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }

  /**
   * Resume a paused recurring task pattern
   */
  @Post('recurring-tasks/:id/resume')
  @CacheEvict(() => 'RecurringTasksController:*') // Evict all recurring task caches
  @ApiOperation({
    summary: 'Resume a recurring task pattern',
    description:
      'Resumes task generation for a previously paused pattern. The next generation ' +
      'date will be recalculated based on the current time.',
  })
  @ApiParam({
    name: 'id',
    description: 'Recurring task pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurring task pattern resumed successfully',
    type: RecurringTaskResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 403,
    description: 'User does not have access to this pattern',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurring task pattern not found',
  })
  @ApiResponse({
    status: 409,
    description: 'Pattern is not paused',
  })
  async resume(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<RecurringTaskResponseDto> {
    const pattern = await this.recurringTasksService.resume(user.id, id);

    return plainToInstance(RecurringTaskResponseDto, pattern, {
      excludeExtraneousValues: true,
      enableImplicitConversion: true,
      exposeDefaultValues: true,
    });
  }
}
