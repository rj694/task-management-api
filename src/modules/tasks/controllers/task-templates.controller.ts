import {
  Controller,
  Get,
  Post,
  Put,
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
  ApiQuery,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import type { User } from '@prisma/client';

import { ProjectMembershipGuard } from '@common/shared';
import { CurrentUser } from '@common/decorators';
import { UuidValidationPipe } from '@common/pipes';
import { TaskTemplatesService } from '../services';
import {
  CreateTaskTemplateDto,
  UpdateTaskTemplateDto,
  TaskTemplateResponseDto,
  CreateTaskFromTemplateDto,
} from '../dto';

/**
 * Controller for task template operations
 *
 * Handles CRUD operations for task templates and creating tasks from templates
 */
@ApiTags('Task Templates')
@ApiBearerAuth('JWT-auth')
@Controller()
export class TaskTemplatesController {
  constructor(private readonly taskTemplatesService: TaskTemplatesService) {}

  /**
   * Create a new task template
   */
  @Post('projects/:projectId/task-templates')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Create task template',
    description: 'Create a new task template within a project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Task template created successfully',
    type: Object, // TaskTemplateResponseDto
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Access denied to project',
  })
  async createProjectTemplate(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
    @Body() createTaskTemplateDto: CreateTaskTemplateDto,
  ) {
    // Set project ID in DTO
    const dto = { ...createTaskTemplateDto, project_id: projectId };

    const template = await this.taskTemplatesService.create(user.id, dto);

    return plainToInstance(
      TaskTemplateResponseDto,
      {
        id: template.id,
        name: template.name,
        description: template.description,
        priority: template.priority,
        category: template.category,
        tags: template.tags,
        estimatedHours: template.estimated_hours,
        checklist: template.checklist,
        isPublic: template.is_public,
        isActive: template.is_active,
        usageCount: template.usage_count,
        createdAt: template.created_at,
        updatedAt: template.updated_at,
        projectId: template.project_id,
        createdById: template.created_by_id,
        project: template.project,
        createdBy: {
          id: template.created_by.id,
          email: template.created_by.email,
          username: template.created_by.username,
          firstName: template.created_by.first_name,
          lastName: template.created_by.last_name,
        },
      },
      {
        excludeExtraneousValues: true,
      },
    );
  }

  /**
   * Create a personal task template (not tied to a project)
   */
  @Post('task-templates')
  @ApiOperation({
    summary: 'Create personal task template',
    description: 'Create a personal task template not tied to any project',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Personal task template created successfully',
    type: Object, // TaskTemplateResponseDto
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async createPersonalTemplate(
    @CurrentUser() user: User,
    @Body() createTaskTemplateDto: CreateTaskTemplateDto,
  ) {
    const template = await this.taskTemplatesService.create(
      user.id,
      createTaskTemplateDto,
    );

    return plainToInstance(
      TaskTemplateResponseDto,
      {
        id: template.id,
        name: template.name,
        description: template.description,
        priority: template.priority,
        category: template.category,
        tags: template.tags,
        estimatedHours: template.estimated_hours,
        checklist: template.checklist,
        isPublic: template.is_public,
        isActive: template.is_active,
        usageCount: template.usage_count,
        createdAt: template.created_at,
        updatedAt: template.updated_at,
        projectId: template.project_id,
        createdById: template.created_by_id,
        project: template.project,
        createdBy: {
          id: template.created_by.id,
          email: template.created_by.email,
          username: template.created_by.username,
          firstName: template.created_by.first_name,
          lastName: template.created_by.last_name,
        },
      },
      {
        excludeExtraneousValues: true,
      },
    );
  }

  /**
   * Get all task templates accessible to the user
   */
  @Get('task-templates')
  @ApiOperation({
    summary: 'List task templates',
    description: 'Get all task templates accessible to the current user',
  })
  @ApiQuery({
    name: 'projectId',
    required: false,
    description: 'Filter by project ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiQuery({
    name: 'includePublic',
    required: false,
    description: 'Include public templates',
    example: true,
    type: Boolean,
  })
  @ApiQuery({
    name: 'onlyActive',
    required: false,
    description: 'Only return active templates',
    example: true,
    type: Boolean,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Templates retrieved successfully',
    type: [Object], // TaskTemplateResponseDto[]
  })
  async findAll(
    @CurrentUser() user: User,
    @Query('projectId') projectId?: string,
    @Query('includePublic') includePublic?: string,
    @Query('onlyActive') onlyActive?: string,
  ) {
    const includePublicBool = includePublic === 'false' ? false : true;
    const onlyActiveBool = onlyActive === 'false' ? false : true;

    const templates = await this.taskTemplatesService.findAll(
      user.id,
      projectId,
      includePublicBool,
      onlyActiveBool,
    );

    return templates.map(template =>
      plainToInstance(
        TaskTemplateResponseDto,
        {
          id: template.id,
          name: template.name,
          description: template.description,
          priority: template.priority,
          category: template.category,
          tags: template.tags,
          estimatedHours: template.estimated_hours,
          checklist: template.checklist,
          isPublic: template.is_public,
          isActive: template.is_active,
          usageCount: template.usage_count,
          createdAt: template.created_at,
          updatedAt: template.updated_at,
          projectId: template.project_id,
          createdById: template.created_by_id,
          project: template.project,
          createdBy: {
            id: template.created_by.id,
            email: template.created_by.email,
            username: template.created_by.username,
            firstName: template.created_by.first_name,
            lastName: template.created_by.last_name,
          },
        },
        {
          excludeExtraneousValues: true,
        },
      ),
    );
  }

  /**
   * Get popular task templates
   */
  @Get('task-templates/popular')
  @ApiOperation({
    summary: 'Get popular task templates',
    description: 'Get most frequently used task templates',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Maximum number of templates to return',
    example: 10,
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Popular templates retrieved successfully',
    type: [Object], // TaskTemplateResponseDto[]
  })
  async getPopularTemplates(
    @CurrentUser() user: User,
    @Query('limit') limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 10;

    const templates = await this.taskTemplatesService.getPopularTemplates(
      user.id,
      limitNum,
    );

    return templates.map(template =>
      plainToInstance(
        TaskTemplateResponseDto,
        {
          id: template.id,
          name: template.name,
          description: template.description,
          priority: template.priority,
          category: template.category,
          tags: template.tags,
          estimatedHours: template.estimated_hours,
          checklist: template.checklist,
          isPublic: template.is_public,
          isActive: template.is_active,
          usageCount: template.usage_count,
          createdAt: template.created_at,
          updatedAt: template.updated_at,
          projectId: template.project_id,
          createdById: template.created_by_id,
          project: template.project,
          createdBy: {
            id: template.created_by.id,
            email: template.created_by.email,
            username: template.created_by.username,
            firstName: template.created_by.first_name,
            lastName: template.created_by.last_name,
          },
        },
        {
          excludeExtraneousValues: true,
        },
      ),
    );
  }

  /**
   * Get templates for a specific project
   */
  @Get('projects/:projectId/task-templates')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'List project task templates',
    description: 'Get all task templates for a specific project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Project templates retrieved successfully',
    type: [Object], // TaskTemplateResponseDto[]
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Access denied to project',
  })
  async findProjectTemplates(
    @CurrentUser() user: User,
    @Param('projectId', UuidValidationPipe) projectId: string,
  ) {
    const templates = await this.taskTemplatesService.findAll(
      user.id,
      projectId,
      true,
      true,
    );

    return templates.map(template =>
      plainToInstance(
        TaskTemplateResponseDto,
        {
          id: template.id,
          name: template.name,
          description: template.description,
          priority: template.priority,
          category: template.category,
          tags: template.tags,
          estimatedHours: template.estimated_hours,
          checklist: template.checklist,
          isPublic: template.is_public,
          isActive: template.is_active,
          usageCount: template.usage_count,
          createdAt: template.created_at,
          updatedAt: template.updated_at,
          projectId: template.project_id,
          createdById: template.created_by_id,
          project: template.project,
          createdBy: {
            id: template.created_by.id,
            email: template.created_by.email,
            username: template.created_by.username,
            firstName: template.created_by.first_name,
            lastName: template.created_by.last_name,
          },
        },
        {
          excludeExtraneousValues: true,
        },
      ),
    );
  }

  /**
   * Get a specific task template by ID
   */
  @Get('task-templates/:id')
  @ApiOperation({
    summary: 'Get task template',
    description: 'Retrieve a specific task template by ID',
  })
  @ApiParam({
    name: 'id',
    description: 'Template ID',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template retrieved successfully',
    type: Object, // TaskTemplateResponseDto
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Access denied to template',
  })
  async findOne(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ) {
    const template = await this.taskTemplatesService.findById(id, user.id);

    return plainToInstance(
      TaskTemplateResponseDto,
      {
        id: template.id,
        name: template.name,
        description: template.description,
        priority: template.priority,
        category: template.category,
        tags: template.tags,
        estimatedHours: template.estimated_hours,
        checklist: template.checklist,
        isPublic: template.is_public,
        isActive: template.is_active,
        usageCount: template.usage_count,
        createdAt: template.created_at,
        updatedAt: template.updated_at,
        projectId: template.project_id,
        createdById: template.created_by_id,
        project: template.project,
        createdBy: {
          id: template.created_by.id,
          email: template.created_by.email,
          username: template.created_by.username,
          firstName: template.created_by.first_name,
          lastName: template.created_by.last_name,
        },
      },
      {
        excludeExtraneousValues: true,
      },
    );
  }

  /**
   * Update a task template
   */
  @Put('task-templates/:id')
  @ApiOperation({
    summary: 'Update task template',
    description: 'Update an existing task template',
  })
  @ApiParam({
    name: 'id',
    description: 'Template ID',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template updated successfully',
    type: Object, // TaskTemplateResponseDto
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Permission denied to update template',
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() updateTaskTemplateDto: UpdateTaskTemplateDto,
  ) {
    const template = await this.taskTemplatesService.update(
      id,
      user.id,
      updateTaskTemplateDto,
    );

    return plainToInstance(
      TaskTemplateResponseDto,
      {
        id: template.id,
        name: template.name,
        description: template.description,
        priority: template.priority,
        category: template.category,
        tags: template.tags,
        estimatedHours: template.estimated_hours,
        checklist: template.checklist,
        isPublic: template.is_public,
        isActive: template.is_active,
        usageCount: template.usage_count,
        createdAt: template.created_at,
        updatedAt: template.updated_at,
        projectId: template.project_id,
        createdById: template.created_by_id,
        project: template.project,
        createdBy: {
          id: template.created_by.id,
          email: template.created_by.email,
          username: template.created_by.username,
          firstName: template.created_by.first_name,
          lastName: template.created_by.last_name,
        },
      },
      {
        excludeExtraneousValues: true,
      },
    );
  }

  /**
   * Delete a task template
   */
  @Delete('task-templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete task template',
    description: 'Delete a task template permanently',
  })
  @ApiParam({
    name: 'id',
    description: 'Template ID',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Template deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Permission denied to delete template',
  })
  async remove(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ) {
    await this.taskTemplatesService.delete(id, user.id);
  }

  /**
   * Create a task from a template
   */
  @Post('task-templates/:id/create-task')
  @ApiOperation({
    summary: 'Create task from template',
    description: 'Create a new task using a template as a base',
  })
  @ApiParam({
    name: 'id',
    description: 'Template ID',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Task created from template successfully',
    schema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          example: '550e8400-e29b-41d4-a716-446655440003',
          description: 'Created task ID',
        },
        title: {
          type: 'string',
          example: 'Sprint Planning Meeting',
          description: 'Task title',
        },
        projectId: {
          type: 'string',
          example: '550e8400-e29b-41d4-a716-446655440001',
          description: 'Project ID where task was created',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Access denied to template or target project',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data or assignee not a project member',
  })
  async createTaskFromTemplate(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() createTaskFromTemplateDto: CreateTaskFromTemplateDto,
  ) {
    return this.taskTemplatesService.createTaskFromTemplate(
      id,
      user.id,
      createTaskFromTemplateDto,
    );
  }
}
