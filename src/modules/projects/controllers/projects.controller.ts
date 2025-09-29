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
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import type { Request } from 'express';

import { ProjectOwnershipGuard, ProjectMembershipGuard } from '../guards';
import {
  CurrentUser,
  Cacheable,
  CacheEvict,
  CacheHeaders,
  FieldSelection,
  Debounce,
} from '@common/decorators';
import { UuidValidationPipe } from '@common/pipes';
import type { User } from '@prisma/client';

import { ProjectsService } from '../services';
import { QueueService } from '../../queues/services';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';
import type { Response } from 'express';
import * as fs from 'fs/promises';
import {
  CreateProjectDto,
  UpdateProjectDto,
  ProjectResponseDto,
  AddMemberDto,
  UpdateMemberRoleDto,
  MemberResponseDto,
  ProjectExportDto,
  ProjectExportJobCreatedDto,
} from '../dto';

interface ExportStatusResponse {
  jobId: string;
  status: string;
  progress?: number;
  createdAt: Date;
  downloadUrl?: string;
  completedAt?: Date;
  error?: string;
}

/**
 * Projects controller handling all project-related HTTP endpoints
 *
 * Provides RESTful API for project management with comprehensive
 * authentication, validation, and documentation.
 */
@ApiTags('Projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly queueService: QueueService,
    @InjectQueue(QUEUE_NAMES.EXPORT) private readonly exportQueue: Queue,
  ) {}

  /**
   * Create a new project
   *
   * Creates a project with the authenticated user as the owner.
   * The user automatically becomes the project owner with full permissions.
   */
  @Post()
  @Debounce({
    windowMs: 3000, // 3 second window
    includeBody: true, // Include project name/description in key
    message:
      'Please wait before creating another project. Duplicate requests are not allowed.',
  })
  @CacheEvict(context => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const request = context.switchToHttp().getRequest();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, prefer-destructuring
    const user = request.user;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    return `ProjectsController:findAll:user:${user?.id}:*`;
  })
  @ApiOperation({
    summary: 'Create a new project',
    description:
      'Creates a new project with the authenticated user as the owner. ' +
      'The project will be immediately available for task creation and member management. ' +
      'This endpoint is debounced for 3 seconds to prevent duplicate project creation.',
  })
  @ApiResponse({
    status: 201,
    description: 'Project created successfully',
    type: ProjectResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid project data provided',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 429,
    description:
      'Too many requests - please wait before creating another project',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 429 },
        message: {
          type: 'string',
          example:
            'Please wait before creating another project. Duplicate requests are not allowed.',
        },
        error: { type: 'string', example: 'Too Many Requests' },
        retryAfter: { type: 'number', example: 3 },
      },
    },
  })
  async create(
    @CurrentUser() user: User,
    @Body() createProjectDto: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.create(
      user.id,
      createProjectDto,
    );
    return plainToInstance(ProjectResponseDto, project, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Get all projects for the authenticated user
   *
   * Returns all projects where the user is either the owner or a member.
   * Archived projects are excluded by default but can be included via query parameter.
   */
  @Get()
  @CacheHeaders({ ttl: 300, etag: true, conditional: true })
  @FieldSelection({
    defaultFields: ['id', 'name', 'color', 'is_archived', 'updated_at'],
    alwaysInclude: ['id'],
    allowNested: true,
    maxFields: 15,
  })
  // Disable caching due to security concerns with user isolation in integration tests
  // @Cacheable({
  //   ttl: 300,
  //   key: (context) => {
  //     const request = context.switchToHttp().getRequest();
  //     const user = request.user;
  //     const query = JSON.stringify(request.query || {});
  //     return `ProjectsController:findAll:user:${user?.id || 'anonymous'}:${query}`;
  //   }
  // })
  @ApiOperation({
    summary: 'Get all user projects',
    description:
      'Retrieves all projects where the authenticated user is either the owner or a member. ' +
      'Results are ordered by last update time (most recent first).',
  })
  @ApiQuery({
    name: 'includeArchived',
    required: false,
    type: Boolean,
    description: 'Whether to include archived projects in the response',
    example: false,
  })
  @ApiQuery({
    name: 'fields',
    required: false,
    type: String,
    description:
      'Comma-separated list of fields to include in response (sparse fieldsets). Supports nested fields like "owner.email". Default: "id,name,color,is_archived,updated_at"',
    example: 'id,name,color,owner.email',
  })
  @ApiResponse({
    status: 200,
    description: 'Projects retrieved successfully',
    type: [ProjectResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async findAll(
    @CurrentUser() user: User,
    @Query('includeArchived') includeArchived?: boolean,
  ): Promise<ProjectResponseDto[]> {
    const projects = await this.projectsService.findAllForUser(
      user.id,
      includeArchived === true,
    );
    return plainToInstance(ProjectResponseDto, projects, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Get a specific project by ID
   *
   * Returns detailed information about a project if the user has access
   * (either as owner or member).
   */
  @Get(':id')
  @UseGuards(ProjectMembershipGuard)
  @CacheHeaders({ ttl: 300, etag: true, conditional: true })
  @Cacheable({
    ttl: 300,
    key: context => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const request = context.switchToHttp().getRequest();
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, prefer-destructuring
      const user = request.user;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
      const projectId = request.params?.id;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      return `ProjectsController:findById:user:${user?.id || 'anonymous'}:project:${projectId}`;
    },
  })
  @FieldSelection({
    defaultFields: [
      'id',
      'name',
      'description',
      'color',
      'is_archived',
      'created_at',
      'updated_at',
      'owner.id',
      'owner.email',
      'taskCount',
      'memberCount',
    ],
    alwaysInclude: ['id'],
    allowNested: true,
    maxFields: 20,
  })
  @ApiOperation({
    summary: 'Get project by ID',
    description:
      'Retrieves detailed information about a specific project. ' +
      'User must be either the project owner or a member to access.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiQuery({
    name: 'fields',
    required: false,
    type: String,
    description:
      'Comma-separated list of fields to include in response (sparse fieldsets). Supports nested fields like "owner.email,owner.username". Default includes all fields.',
    example: 'id,name,description,owner.email,taskCount',
  })
  @ApiResponse({
    status: 200,
    description: 'Project retrieved successfully',
    type: ProjectResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Access denied to this project',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async findOne(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.findById(id, user.id);
    return plainToInstance(ProjectResponseDto, project, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Update a project
   *
   * Updates project information. Only the project owner can update project details.
   * All fields are optional to support partial updates.
   */
  @Patch(':id')
  @UseGuards(ProjectOwnershipGuard)
  @CacheEvict(context => {
    const request = context.switchToHttp().getRequest<Request>();
    return `ProjectsController:findOne:{"id":"${request.params.id}"}:{}`;
  })
  @ApiOperation({
    summary: 'Update project',
    description:
      'Updates project information such as name, description, color, or archive status. ' +
      'Only the project owner can perform updates. Supports partial updates.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Project updated successfully',
    type: ProjectResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid update data provided',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Only project owners can update projects',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async update(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
    @Body() updateProjectDto: UpdateProjectDto,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.update(
      id,
      user.id,
      updateProjectDto,
    );
    return plainToInstance(ProjectResponseDto, project, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Archive a project
   *
   * Archives (soft deletes) a project. Archived projects are hidden from
   * normal project listings but can be restored later. Only owners can archive projects.
   */
  @Patch(':id/archive')
  @UseGuards(ProjectOwnershipGuard)
  @ApiOperation({
    summary: 'Archive project',
    description:
      'Archives a project (soft delete). The project will be hidden from normal listings ' +
      'but can be restored later. Only the project owner can archive projects.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Project archived successfully',
    type: ProjectResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Only project owners can archive projects',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async archive(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.archive(id, user.id);
    return plainToInstance(ProjectResponseDto, project, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Unarchive a project
   *
   * Restores an archived project back to active status. Only owners can
   * unarchive projects.
   */
  @Patch(':id/unarchive')
  @UseGuards(ProjectOwnershipGuard)
  @ApiOperation({
    summary: 'Unarchive project',
    description:
      'Restores an archived project back to active status. The project will become ' +
      'visible in normal listings again. Only the project owner can unarchive projects.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Project unarchived successfully',
    type: ProjectResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Only project owners can unarchive projects',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async unarchive(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.unarchive(id, user.id);
    return plainToInstance(ProjectResponseDto, project, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Hard delete a project
   *
   * Permanently deletes a project and all associated data including tasks,
   * comments, and activities. This action is irreversible and should be used
   * with extreme caution. Only project owners can perform hard deletion.
   */
  @Delete(':id')
  @UseGuards(ProjectOwnershipGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete project permanently',
    description:
      'PERMANENTLY deletes a project and ALL associated data including tasks, comments, ' +
      'activities, and member relationships. This action is IRREVERSIBLE. ' +
      'Only the project owner can perform this operation.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Project deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Only project owners can delete projects',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Authentication required',
  })
  async remove(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) id: string,
  ): Promise<void> {
    await this.projectsService.hardDelete(id, user.id);
  }

  /**
   * Get all members of a project
   *
   * Returns a list of all project members including the owner,
   * with their roles and join dates. Any project member can view
   * the member list.
   */
  @Get(':id/members')
  @UseGuards(ProjectMembershipGuard)
  @CacheHeaders({ ttl: 300, etag: true, conditional: true })
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes (member list changes moderately)
  @ApiOperation({
    summary: 'Get project members',
    description:
      'Retrieves all members of a project including the owner. ' +
      'Members are returned with their roles, user details, and join dates. ' +
      'Any project member can view the member list.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Project members retrieved successfully',
    type: [MemberResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User is not a member of this project',
  })
  async getMembers(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
  ): Promise<MemberResponseDto[]> {
    return this.projectsService.getMembers(projectId, user.id);
  }

  /**
   * Add a member to a project
   *
   * Adds a new member to the project with the specified role.
   * Only project owner or admins can add new members.
   * Users can be added by email or user ID.
   */
  @Post(':id/members')
  @Debounce({
    windowMs: 2000, // 2 second window
    includeBody: true, // Include member email/userId in key
    message: 'Please wait before adding another member to this project.',
  })
  @ApiOperation({
    summary: 'Add project member',
    description:
      'Adds a new member to the project. Only the project owner or admins can add members. ' +
      'The user to add can be specified by email or user ID. ' +
      'The default role is MEMBER if not specified.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: AddMemberDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Member added successfully',
    type: MemberResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project or user not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'User is already a project member',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Only project owner or admin can add members',
  })
  async addMember(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Body() addMemberDto: AddMemberDto,
  ): Promise<MemberResponseDto> {
    return this.projectsService.addMember(projectId, addMemberDto, user.id);
  }

  /**
   * Update a member's role
   *
   * Changes the role of an existing project member.
   * Only project owner can grant/revoke ADMIN role.
   * Project admins can change MEMBER/VIEWER roles.
   */
  @Patch(':id/members/:userId')
  @ApiOperation({
    summary: 'Update member role',
    description:
      'Updates the role of a project member. ' +
      'Only the project owner can grant or revoke ADMIN role. ' +
      'Project admins can change between MEMBER and VIEWER roles.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'userId',
    description: 'User ID of the member to update',
    example: '660e8400-e29b-41d4-a716-446655440001',
  })
  @ApiBody({ type: UpdateMemberRoleDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Member role updated successfully',
    type: MemberResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project or member not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Insufficient permissions to update member role',
  })
  async updateMemberRole(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Param('userId', UuidValidationPipe) userId: string,
    @Body() updateRoleDto: UpdateMemberRoleDto,
  ): Promise<MemberResponseDto> {
    return this.projectsService.updateMemberRole(
      projectId,
      userId,
      updateRoleDto,
      user.id,
    );
  }

  /**
   * Remove a member from a project
   *
   * Removes a member from the project. Members can remove themselves.
   * Admins can remove non-admin members. Owner can remove anyone except themselves.
   * The project owner cannot be removed.
   */
  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove project member',
    description:
      'Removes a member from the project. ' +
      'Members can remove themselves from a project. ' +
      'Admins can remove non-admin members. ' +
      'The project owner can remove any member but cannot be removed.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'userId',
    description: 'User ID of the member to remove',
    example: '660e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Member removed successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project or member not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description:
      'Insufficient permissions to remove member or attempting to remove owner',
  })
  async removeMember(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Param('userId', UuidValidationPipe) userId: string,
  ): Promise<void> {
    await this.projectsService.removeMember(projectId, userId, user.id);
  }

  /**
   * Export project report
   *
   * Generates a comprehensive project report in CSV or PDF format.
   * Includes project statistics, member list, and task breakdown.
   */
  @Post(':id/export')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Export project report',
    description:
      'Creates an export job to generate a comprehensive project report. ' +
      'The report includes project statistics, team members, and task breakdown. ' +
      'The export runs asynchronously and returns a job ID to track progress.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: ProjectExportDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Export job created successfully',
    type: ProjectExportJobCreatedDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Project not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'User is not a member of this project',
  })
  async exportProject(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Body() exportDto: ProjectExportDto,
  ): Promise<ProjectExportJobCreatedDto> {
    // Verify user has access to the project
    await this.projectsService.findById(projectId, user.id);

    const { format = 'pdf' } = exportDto;

    // Queue the export job
    const job = await this.exportQueue.add(
      'export-project-report',
      {
        userId: user.id,
        filters: { projectId },
        format,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
    );

    return {
      jobId: job.id.toString(),
      statusUrl: `/api/projects/${projectId}/export/${job.id}/status`,
      message: `Project export job created successfully. Format: ${format.toUpperCase()}`,
    };
  }

  /**
   * Check project export job status
   *
   * Returns the current status of a project export job.
   */
  @Get(':id/export/:jobId/status')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Check project export status',
    description:
      'Returns the current status of a project export job. ' +
      'When completed, includes the download URL for the exported file.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Export job identifier',
    example: '12345',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Export job status',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Export job not found',
  })
  async getProjectExportStatus(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Param('jobId') jobId: string,
  ): Promise<ExportStatusResponse> {
    const job = await this.exportQueue.getJob(jobId);

    if (!job) {
      throw new NotFoundException('Export job not found');
    }

    // Verify the job belongs to the user and project
    const jobData = job.data as {
      userId: string;
      filters?: { projectId?: string };
    };
    if (
      jobData.userId !== user.id ||
      jobData.filters?.projectId !== projectId
    ) {
      throw new NotFoundException('Export job not found');
    }

    const state = await job.getState();
    const progress = job.progress() as number | Record<string, never>;

    const response: ExportStatusResponse = {
      jobId: job.id.toString(),
      status: state,
      progress: typeof progress === 'number' ? progress : undefined,
      createdAt: new Date(job.timestamp),
    };

    if (state === 'completed') {
      response.downloadUrl = `/api/projects/${projectId}/export/${job.id}/download`;
      response.completedAt = job.finishedOn
        ? new Date(job.finishedOn)
        : undefined;
    } else if (state === 'failed') {
      response.error = job.failedReason || 'Export failed';
    }

    return response;
  }

  /**
   * Download project export
   *
   * Downloads the exported project report file.
   */
  @Get(':id/export/:jobId/download')
  @UseGuards(ProjectMembershipGuard)
  @ApiOperation({
    summary: 'Download project export',
    description:
      'Downloads the exported project report file once the export job is complete. ' +
      'The file is automatically deleted after download.',
  })
  @ApiParam({
    name: 'id',
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Export job identifier',
    example: '12345',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'File download',
    content: {
      'application/pdf': {
        schema: { type: 'string', format: 'binary' },
      },
      'text/csv': {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Export job not found or file not ready',
  })
  async downloadProjectExport(
    @CurrentUser() user: User,
    @Param('id', UuidValidationPipe) projectId: string,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const job = await this.exportQueue.getJob(jobId);

    if (!job) {
      throw new NotFoundException('Export job not found');
    }

    // Verify the job belongs to the user and project
    const jobData = job.data as {
      userId: string;
      filters?: { projectId?: string };
    };
    if (
      jobData.userId !== user.id ||
      jobData.filters?.projectId !== projectId
    ) {
      throw new NotFoundException('Export job not found');
    }

    const state = await job.getState();
    if (state !== 'completed') {
      throw new NotFoundException('Export file is not ready yet');
    }

    const result = job.returnvalue as {
      data?: { filepath: string; filename: string; format: string };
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

    // Set appropriate headers
    const contentType = format === 'pdf' ? 'application/pdf' : 'text/csv';
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': file.length.toString(),
    });

    // Schedule file deletion after download
    setTimeout(() => {
      void fs.unlink(filepath).catch(() => {
        // File might already be deleted by cleanup job
      });
    }, 60000); // Delete after 1 minute

    return new StreamableFile(file);
  }
}
