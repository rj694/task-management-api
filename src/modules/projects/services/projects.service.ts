import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '@database';
import {
  ActivityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';
import { ChangeTracking } from '@common/decorators';
import { TypedWebSocketEmitterService } from '../../notifications';
import type { EventUser } from '../../notifications';
import { createUUID } from '../../notifications/interfaces/events.interface';
import type { Project, Prisma, ProjectRole } from '@prisma/client';
import type {
  CreateProjectDto,
  UpdateProjectDto,
  AddMemberDto,
  UpdateMemberRoleDto,
  MemberResponseDto,
} from '../dto';
import type { IProjectAccessService } from '@common/interfaces';

/**
 * Project with owner and counts for response DTOs
 */
export type ProjectOwnerSummary = {
  id: string;
  email: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
};

export type ProjectWithDetails = Project & {
  owner: ProjectOwnerSummary;
  taskCount?: number;
  memberCount?: number;
};

/**
 * Projects service handling all project-related business logic
 *
 * Provides comprehensive CRUD operations for projects with proper
 * authorization, validation, and activity logging.
 */
@Injectable()
export class ProjectsService implements IProjectAccessService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLoggingService: ActivityLoggingService,
    private readonly typedWebSocketEmitter: TypedWebSocketEmitterService,
    private readonly cacheService: CacheService,
    private readonly cacheWarmingService: CacheWarmingService,
  ) {}

  /**
   * Create a new project
   *
   * @param userId - ID of the user creating the project (becomes owner)
   * @param createProjectDto - Project creation data
   * @returns Created project with owner details
   */
  async create(
    userId: string,
    createProjectDto: CreateProjectDto,
  ): Promise<ProjectWithDetails> {
    // Normalise colour to color for internal consistency
    const normalizedColor =
      createProjectDto.colour || createProjectDto.color || '#3b82f6';

    const project = await this.prisma.project.create({
      data: {
        name: createProjectDto.name,
        description: createProjectDto.description,
        color: normalizedColor,
        start_date: createProjectDto.startDate
          ? new Date(createProjectDto.startDate)
          : undefined,
        end_date: createProjectDto.endDate
          ? new Date(createProjectDto.endDate)
          : undefined,
        priority: createProjectDto.priority || 'MEDIUM',
        status: createProjectDto.status || 'PLANNING',
        owner_id: userId,
      },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            members: true,
          },
        },
      },
    });

    // Log project creation activity
    await this.activityLoggingService.logActivity({
      userId,
      type: 'PROJECT_CREATED',
      description: `Created project "${project.name}"`,
      projectId: project.id,
      metadata: {
        projectName: project.name,
        projectDescription: project.description,
      },
    });

    // Emit WebSocket event for project creation
    this.typedWebSocketEmitter.emitProjectCreated({
      project: {
        id: project.id,
        name: project.name,
        description: project.description || undefined,
        color: project.color || undefined,
        ownerId: project.owner_id,
        createdAt: project.created_at,
      },
      owner: this.formatEventUser(project.owner),
    });

    return {
      ...project,
      taskCount: project._count.tasks,
      memberCount: project._count.members,
    };
  }

  /**
   * Get all projects for a user (owned or member of)
   *
   * Cached for 5 minutes to improve dashboard loading performance.
   *
   * @param userId - ID of the user requesting projects
   * @param includeArchived - Whether to include archived projects
   * @returns Array of projects with details
   */
  async findAllForUser(
    userId: string,
    includeArchived = false,
  ): Promise<ProjectWithDetails[]> {
    const cacheKey = CacheService.generateListKey('projects:user', {
      userId,
      archived: includeArchived,
    });

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const whereCondition: Prisma.ProjectWhereInput = {
          AND: [
            {
              OR: [
                { owner_id: userId },
                {
                  members: {
                    some: {
                      user_id: userId,
                    },
                  },
                },
              ],
            },
            ...(includeArchived ? [] : [{ is_archived: false }]),
          ],
        };

        const projects = await this.prisma.project.findMany({
          where: whereCondition,
          include: {
            owner: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
            _count: {
              select: {
                tasks: true,
                members: true,
              },
            },
          },
          orderBy: {
            updated_at: 'desc',
          },
        });

        return projects.map(project => ({
          ...project,
          taskCount: project._count.tasks,
          memberCount: project._count.members,
        }));
      },
      300, // 5 minutes TTL
    );
  }

  /**
   * Get a project by ID with authorization check
   *
   * Cached for 5 minutes to improve project detail loading performance.
   *
   * @param projectId - Project ID to fetch
   * @param userId - ID of user requesting the project
   * @returns Project with details
   * @throws NotFoundException if project doesn't exist
   * @throws ForbiddenException if user lacks access
   */
  async findById(
    projectId: string,
    userId: string,
  ): Promise<ProjectWithDetails> {
    const cacheKey = CacheService.generateKey(
      'project',
      projectId,
      `details:${userId}`,
    );

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const project = await this.prisma.project.findUnique({
          where: { id: projectId },
          include: {
            owner: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
            members: {
              select: {
                user_id: true,
              },
            },
            _count: {
              select: {
                tasks: true,
                members: true,
              },
            },
          },
        });

        if (!project) {
          throw new NotFoundException(`Project with ID ${projectId} not found`);
        }

        // Check if user has access (owner or member)
        const hasAccess =
          project.owner_id === userId ||
          project.members.some(member => member.user_id === userId);

        if (!hasAccess) {
          throw new ForbiddenException(
            'You do not have access to this project',
          );
        }

        return {
          ...project,
          taskCount: project._count.tasks,
          memberCount: project._count.members,
        };
      },
      300, // 5 minutes TTL
    );
  }

  /**
   * Update a project
   *
   * @param projectId - Project ID to update
   * @param userId - ID of user making the update
   * @param updateProjectDto - Update data
   * @returns Updated project with details
   * @throws NotFoundException if project doesn't exist
   * @throws ForbiddenException if user lacks permission
   */
  @ChangeTracking({
    entityType: 'Project',
    activityType: 'PROJECT_UPDATED',
    entityIdParam: 'projectId',
    beforeEntityLoader: 'findById',
    userIdParam: 'userId',
    description: 'Updated project details',
  })
  async update(
    projectId: string,
    userId: string,
    updateProjectDto: UpdateProjectDto,
  ): Promise<ProjectWithDetails> {
    // First check if project exists and user has access
    const existingProject = await this.findById(projectId, userId);

    // Only owner can update project details
    if (existingProject.owner_id !== userId) {
      throw new ForbiddenException(
        'Only project owners can update project details',
      );
    }

    // Normalise colour to color for internal consistency
    const normalizedColor =
      ((updateProjectDto as Record<string, unknown>).colour as string) ||
      updateProjectDto.color;

    const updatedProject = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(updateProjectDto.name && { name: updateProjectDto.name }),
        ...(updateProjectDto.description !== undefined && {
          description: updateProjectDto.description,
        }),
        ...(normalizedColor && { color: normalizedColor }),
        ...(updateProjectDto.startDate !== undefined && {
          start_date: updateProjectDto.startDate
            ? new Date(updateProjectDto.startDate)
            : null,
        }),
        ...(updateProjectDto.endDate !== undefined && {
          end_date: updateProjectDto.endDate
            ? new Date(updateProjectDto.endDate)
            : null,
        }),
        ...(updateProjectDto.priority && {
          priority: updateProjectDto.priority,
        }),
        ...(updateProjectDto.status && { status: updateProjectDto.status }),
        ...(updateProjectDto.isArchived !== undefined && {
          is_archived: updateProjectDto.isArchived,
        }),
      },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            members: true,
          },
        },
      },
    });

    // Activity logging and diff generation handled automatically by @ChangeTracking decorator

    // Track changes for WebSocket event
    const changes: Array<{
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }> = [];

    if (
      updateProjectDto.name &&
      updateProjectDto.name !== existingProject.name
    ) {
      changes.push({
        field: 'name',
        oldValue: existingProject.name,
        newValue: updateProjectDto.name,
      });
    }
    if (
      updateProjectDto.description !== undefined &&
      updateProjectDto.description !== existingProject.description
    ) {
      changes.push({
        field: 'description',
        oldValue: existingProject.description,
        newValue: updateProjectDto.description,
      });
    }
    if (
      updateProjectDto.color &&
      updateProjectDto.color !== existingProject.color
    ) {
      changes.push({
        field: 'color',
        oldValue: existingProject.color,
        newValue: updateProjectDto.color,
      });
    }
    if (
      updateProjectDto.startDate !== undefined &&
      updateProjectDto.startDate !== existingProject.start_date?.toISOString()
    ) {
      changes.push({
        field: 'start_date',
        oldValue: existingProject.start_date,
        newValue: updateProjectDto.startDate,
      });
    }
    if (
      updateProjectDto.endDate !== undefined &&
      updateProjectDto.endDate !== existingProject.end_date?.toISOString()
    ) {
      changes.push({
        field: 'end_date',
        oldValue: existingProject.end_date,
        newValue: updateProjectDto.endDate,
      });
    }
    if (
      updateProjectDto.priority &&
      updateProjectDto.priority !== existingProject.priority
    ) {
      changes.push({
        field: 'priority',
        oldValue: existingProject.priority,
        newValue: updateProjectDto.priority,
      });
    }
    if (
      updateProjectDto.status &&
      updateProjectDto.status !== existingProject.status
    ) {
      changes.push({
        field: 'status',
        oldValue: existingProject.status,
        newValue: updateProjectDto.status,
      });
    }
    if (
      updateProjectDto.isArchived !== undefined &&
      updateProjectDto.isArchived !== existingProject.is_archived
    ) {
      changes.push({
        field: 'is_archived',
        oldValue: existingProject.is_archived,
        newValue: updateProjectDto.isArchived,
      });
    }

    // Emit WebSocket event for project update
    if (changes.length > 0) {
      this.typedWebSocketEmitter.emitProjectUpdated({
        projectId: updatedProject.id,
        project: {
          id: updatedProject.id,
          name: updatedProject.name,
          description: updatedProject.description || undefined,
          color: updatedProject.color || undefined,
          updatedAt: updatedProject.updated_at,
        },
        updatedBy: this.formatEventUser(updatedProject.owner),
        changes,
      });
    }

    // Invalidate and re-warm caches after project update
    await this.invalidateProjectCaches(projectId, userId);

    return {
      ...updatedProject,
      taskCount: updatedProject._count.tasks,
      memberCount: updatedProject._count.members,
    };
  }

  /**
   * Archive a project (soft delete)
   *
   * @param projectId - Project ID to archive
   * @param userId - ID of user archiving the project
   * @returns Archived project
   * @throws NotFoundException if project doesn't exist
   * @throws ForbiddenException if user lacks permission
   */
  async archive(
    projectId: string,
    userId: string,
  ): Promise<ProjectWithDetails> {
    return this.update(projectId, userId, { isArchived: true });
  }

  /**
   * Unarchive a project
   *
   * @param projectId - Project ID to unarchive
   * @param userId - ID of user unarchiving the project
   * @returns Unarchived project
   * @throws NotFoundException if project doesn't exist
   * @throws ForbiddenException if user lacks permission
   */
  async unarchive(
    projectId: string,
    userId: string,
  ): Promise<ProjectWithDetails> {
    return this.update(projectId, userId, { isArchived: false });
  }

  /**
   * Hard delete a project (owner only, irreversible)
   *
   * Use with extreme caution - this will cascade delete all related data
   * including tasks, comments, activities, etc.
   *
   * @param projectId - Project ID to delete
   * @param userId - ID of user deleting the project
   * @throws NotFoundException if project doesn't exist
   * @throws ForbiddenException if user lacks permission
   */
  async hardDelete(projectId: string, userId: string): Promise<void> {
    // First check if project exists and user is owner
    const project = await this.findById(projectId, userId);

    if (project.owner_id !== userId) {
      throw new ForbiddenException('Only project owners can delete projects');
    }

    // Log deletion before removing the project
    await this.activityLoggingService.logActivity({
      userId,
      type: 'PROJECT_DELETED',
      description: `Deleted project "${project.name}"`,
      projectId: project.id,
      metadata: {
        projectName: project.name,
        taskCount: project.taskCount,
        memberCount: project.memberCount,
      },
    });

    await this.prisma.project.delete({
      where: { id: projectId },
    });
  }

  /**
   * Check if user is project owner
   *
   * Cached for 15 minutes as ownership changes are rare.
   *
   * @param projectId - Project ID to check
   * @param userId - User ID to check ownership for
   * @returns True if user owns the project
   */
  async isOwner(projectId: string, userId: string): Promise<boolean> {
    const cacheKey = CacheService.generateKey(
      'project',
      projectId,
      `owner:${userId}`,
    );

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const project = await this.prisma.project.findUnique({
          where: { id: projectId },
          select: { owner_id: true },
        });

        return project?.owner_id === userId;
      },
      900, // 15 minutes TTL
    );
  }

  /**
   * Check if a project exists
   *
   * Cached for 10 minutes to reduce database queries for existence validation.
   *
   * @param projectId - Project ID to check
   * @returns True if project exists
   */
  async exists(projectId: string): Promise<boolean> {
    const cacheKey = CacheService.generateKey('project', projectId, 'exists');

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const project = await this.prisma.project.findUnique({
          where: { id: projectId },
          select: { id: true },
        });

        return !!project;
      },
      600, // 10 minutes TTL
    );
  }

  /**
   * Check if user has access to project (owner or member)
   *
   * Cached for 5 minutes to improve authorization performance.
   *
   * @param projectId - Project ID to check
   * @param userId - User ID to check access for
   * @returns True if user has access to the project
   */
  async hasAccess(projectId: string, userId: string): Promise<boolean> {
    const cacheKey = CacheService.generateKey(
      'project',
      projectId,
      `access:${userId}`,
    );

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const project = await this.prisma.project.findUnique({
          where: { id: projectId },
          select: {
            owner_id: true,
            members: {
              select: {
                user_id: true,
              },
            },
          },
        });

        if (!project) {
          return false;
        }

        return (
          project.owner_id === userId ||
          project.members.some(member => member.user_id === userId)
        );
      },
      300, // 5 minutes TTL
    );
  }

  /**
   * Add a member to a project
   *
   * @param projectId - Project ID to add member to
   * @param addMemberDto - Member details (email or userId and role)
   * @param requestingUserId - ID of the user making the request
   * @returns Added member details
   * @throws NotFoundException if project or user not found
   * @throws ConflictException if user is already a member
   * @throws ForbiddenException if requesting user lacks permission
   */
  async addMember(
    projectId: string,
    addMemberDto: AddMemberDto,
    requestingUserId: string,
  ): Promise<MemberResponseDto> {
    // Verify project exists and get owner info
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        owner_id: true,
        members: {
          where: { user_id: requestingUserId },
          select: { role: true },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    // Check if requesting user has permission (owner or admin)
    const isOwner = project.owner_id === requestingUserId;
    const isAdmin = project.members.some(m => m.role === 'ADMIN');

    if (!isOwner && !isAdmin) {
      throw new ForbiddenException(
        'Only project owner or admin can add members',
      );
    }

    // Find the user to add by email or userId
    let userToAdd;
    if (addMemberDto.email) {
      userToAdd = await this.prisma.user.findUnique({
        where: { email: addMemberDto.email },
      });
      if (!userToAdd) {
        throw new NotFoundException('User with this email not found');
      }
    } else if (addMemberDto.userId) {
      userToAdd = await this.prisma.user.findUnique({
        where: { id: addMemberDto.userId },
      });
      if (!userToAdd) {
        throw new NotFoundException('User not found');
      }
    } else {
      throw new BadRequestException('Either email or userId must be provided');
    }

    // Check if user is already a member or owner
    if (userToAdd.id === project.owner_id) {
      throw new ConflictException('User is the project owner');
    }

    const existingMember = await this.prisma.projectMember.findUnique({
      where: {
        user_id_project_id: {
          user_id: userToAdd.id,
          project_id: projectId,
        },
      },
    });

    if (existingMember) {
      throw new ConflictException('User is already a project member');
    }

    // Add the member
    const member = await this.prisma.projectMember.create({
      data: {
        user_id: userToAdd.id,
        project_id: projectId,
        role: addMemberDto.role || 'MEMBER',
      },
      include: {
        user: true,
      },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'PROJECT_MEMBER_ADDED',
      userId: requestingUserId,
      projectId,
      description: `Added ${userToAdd.email} as ${member.role}`,
      metadata: {
        memberId: member.id,
        addedUserId: userToAdd.id,
        role: member.role,
      },
    });

    // Get user who added the member for WebSocket event
    const addedBy = await this.prisma.user.findUnique({
      where: { id: requestingUserId },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket event for member addition
    this.typedWebSocketEmitter.emitProjectMemberAdded({
      projectId,
      member: this.formatEventUser(member.user),
      role: member.role,
      addedBy: this.formatEventUser(addedBy!),
      joinedAt: member.joined_at,
    });

    return this.formatMemberResponse(member, project.owner_id);
  }

  /**
   * Remove a member from a project
   *
   * @param projectId - Project ID to remove member from
   * @param userIdToRemove - ID of the user to remove
   * @param requestingUserId - ID of the user making the request
   * @throws NotFoundException if project or member not found
   * @throws ForbiddenException if requesting user lacks permission
   */
  async removeMember(
    projectId: string,
    userIdToRemove: string,
    requestingUserId: string,
  ): Promise<void> {
    // Verify project exists and get permissions
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        owner_id: true,
        members: {
          where: {
            OR: [{ user_id: requestingUserId }, { user_id: userIdToRemove }],
          },
          select: {
            user_id: true,
            role: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    // Cannot remove the owner
    if (userIdToRemove === project.owner_id) {
      throw new ForbiddenException('Cannot remove the project owner');
    }

    const requestingMember = project.members.find(
      m => m.user_id === requestingUserId,
    );
    const memberToRemove = project.members.find(
      m => m.user_id === userIdToRemove,
    );

    // Check if member exists
    if (!memberToRemove) {
      throw new NotFoundException('Member not found in this project');
    }

    // Check permissions
    const isOwner = project.owner_id === requestingUserId;
    const isAdmin = requestingMember?.role === 'ADMIN';
    const isSelfRemoval = requestingUserId === userIdToRemove;

    // Members can remove themselves, admins can remove non-admins, owner can remove anyone
    if (
      !isSelfRemoval &&
      !isOwner &&
      (!isAdmin || memberToRemove.role === 'ADMIN')
    ) {
      throw new ForbiddenException(
        'Insufficient permissions to remove this member',
      );
    }

    // Get member details before removal for WebSocket event
    const memberToRemoveDetails = await this.prisma.user.findUnique({
      where: { id: userIdToRemove },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });

    // Remove the member
    await this.prisma.projectMember.delete({
      where: {
        user_id_project_id: {
          user_id: userIdToRemove,
          project_id: projectId,
        },
      },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'PROJECT_MEMBER_REMOVED',
      userId: requestingUserId,
      projectId,
      description: isSelfRemoval
        ? 'Left the project'
        : `Removed member from project`,
      metadata: {
        removedUserId: userIdToRemove,
        removedByUserId: requestingUserId,
      },
    });

    // Get user who removed the member for WebSocket event
    const removedBy = await this.prisma.user.findUnique({
      where: { id: requestingUserId },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket event for member removal
    this.typedWebSocketEmitter.emitProjectMemberRemoved({
      projectId,
      memberId: userIdToRemove,
      memberEmail: memberToRemoveDetails?.email || 'Unknown',
      removedBy: this.formatEventUser(removedBy!),
    });
  }

  /**
   * Update a member's role in a project
   *
   * @param projectId - Project ID
   * @param userIdToUpdate - ID of the user whose role to update
   * @param updateRoleDto - New role information
   * @param requestingUserId - ID of the user making the request
   * @returns Updated member details
   * @throws NotFoundException if project or member not found
   * @throws ForbiddenException if requesting user lacks permission
   */
  async updateMemberRole(
    projectId: string,
    userIdToUpdate: string,
    updateRoleDto: UpdateMemberRoleDto,
    requestingUserId: string,
  ): Promise<MemberResponseDto> {
    // Verify project exists
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        owner_id: true,
        members: {
          where: {
            OR: [{ user_id: requestingUserId }, { user_id: userIdToUpdate }],
          },
          select: {
            user_id: true,
            role: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    // Cannot update owner's role (owner is not a member)
    if (userIdToUpdate === project.owner_id) {
      throw new ForbiddenException("Cannot change the project owner's role");
    }

    const memberToUpdate = project.members.find(
      m => m.user_id === userIdToUpdate,
    );

    if (!memberToUpdate) {
      throw new NotFoundException('Member not found in this project');
    }

    // Check permissions - only owner or admin can update roles
    const isOwner = project.owner_id === requestingUserId;
    const requestingMember = project.members.find(
      m => m.user_id === requestingUserId,
    );
    const isAdmin = requestingMember?.role === 'ADMIN';

    // Only owner can grant/revoke ADMIN role
    if (updateRoleDto.role === 'ADMIN' || memberToUpdate.role === 'ADMIN') {
      if (!isOwner) {
        throw new ForbiddenException(
          'Only project owner can grant or revoke admin role',
        );
      }
    } else if (!isOwner && !isAdmin) {
      throw new ForbiddenException(
        'Only project owner or admin can update member roles',
      );
    }

    // Update the role
    const updatedMember = await this.prisma.projectMember.update({
      where: {
        user_id_project_id: {
          user_id: userIdToUpdate,
          project_id: projectId,
        },
      },
      data: {
        role: updateRoleDto.role,
      },
      include: {
        user: true,
      },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'PROJECT_UPDATED',
      userId: requestingUserId,
      projectId,
      description: `Changed member role to ${updateRoleDto.role}`,
      metadata: {
        action: 'member_role_updated',
        memberId: updatedMember.id,
        updatedUserId: userIdToUpdate,
        oldRole: memberToUpdate.role,
        newRole: updateRoleDto.role,
      },
    });

    // Get user who updated the role for WebSocket event
    const updatedBy = await this.prisma.user.findUnique({
      where: { id: requestingUserId },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket event for member role update
    this.typedWebSocketEmitter.emitProjectMemberRoleUpdated({
      projectId,
      member: this.formatEventUser(updatedMember.user),
      oldRole: memberToUpdate.role,
      newRole: updateRoleDto.role,
      updatedBy: this.formatEventUser(updatedBy!),
    });

    return this.formatMemberResponse(updatedMember, project.owner_id);
  }

  /**
   * Get all members of a project
   *
   * Cached for 10 minutes to improve member list loading performance.
   * Uses cached hasAccess check for authorization.
   *
   * @param projectId - Project ID to get members for
   * @param requestingUserId - ID of the user making the request
   * @returns List of project members
   * @throws NotFoundException if project not found
   * @throws ForbiddenException if user lacks access to project
   */
  async getMembers(
    projectId: string,
    requestingUserId: string,
  ): Promise<MemberResponseDto[]> {
    const cacheKey = CacheService.generateKey(
      'project',
      projectId,
      `members:${requestingUserId}`,
    );

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        // Verify project exists and user has access (this call is now cached)
        const hasAccess = await this.hasAccess(projectId, requestingUserId);

        if (!hasAccess) {
          // Use cached exists method for project validation
          const projectExists = await this.exists(projectId);

          if (!projectExists) {
            throw new NotFoundException('Project not found');
          }

          throw new ForbiddenException(
            'You do not have access to this project',
          );
        }

        // Get project with owner and all members
        const project = await this.prisma.project.findUnique({
          where: { id: projectId },
          select: {
            owner_id: true,
            owner: true,
            members: {
              include: {
                user: true,
              },
              orderBy: [
                { role: 'asc' }, // ADMIN first, then MEMBER, then VIEWER
                { joined_at: 'asc' },
              ],
            },
          },
        });

        if (!project) {
          throw new NotFoundException('Project not found');
        }

        const members: MemberResponseDto[] = [];

        // Add owner as first member
        members.push({
          id: project.owner_id, // Use owner's user ID as member ID
          userId: project.owner_id,
          email: project.owner.email,
          username: project.owner.username,
          firstName: project.owner.first_name,
          lastName: project.owner.last_name,
          avatarUrl: project.owner.avatar_url,
          role: 'ADMIN' as ProjectRole, // Owner always has admin privileges
          joinedAt: project.owner.created_at,
          isOwner: true,
        });

        // Add other members
        for (const member of project.members) {
          members.push(this.formatMemberResponse(member, project.owner_id));
        }

        return members;
      },
      600, // 10 minutes TTL
    );
  }

  /**
   * Invalidate project-related caches and trigger smart re-warming
   *
   * Called after write operations to ensure cache consistency.
   *
   * @param projectId - Project ID that was modified
   * @param userId - User ID who made the modification
   */
  private async invalidateProjectCaches(
    projectId: string,
    userId: string,
  ): Promise<void> {
    try {
      // Define cache keys to invalidate
      const keysToInvalidate = [
        // Project-specific caches
        CacheService.generateKey('project', projectId, 'exists'),
        CacheService.generateKey('project', projectId, `details:${userId}`),
        CacheService.generateKey('project', projectId, `access:${userId}`),
        CacheService.generateKey('project', projectId, `owner:${userId}`),
        CacheService.generateKey('project', projectId, `members:${userId}`),
        // User's project list cache
        CacheService.generateListKey('projects:user', {
          userId,
          archived: false,
        }),
        CacheService.generateListKey('projects:user', {
          userId,
          archived: true,
        }),
      ];

      // Invalidate caches
      await Promise.all(
        keysToInvalidate.map(key => this.cacheService.del(key)),
      );

      // Smart re-warming: re-warm critical caches with fresh data
      const relatedKeys = [
        CacheService.generateKey('project', projectId, 'exists'),
        CacheService.generateKey('project', projectId, `details:${userId}`),
        CacheService.generateListKey('projects:user', {
          userId,
          archived: false,
        }),
      ];

      await this.cacheWarmingService.warmAfterInvalidation(
        CacheService.generateKey('project', projectId, 'exists'),
        relatedKeys,
      );

      this.logger.debug(
        `Cache invalidation and re-warming completed for project ${projectId}`,
      );
    } catch (error) {
      // Log error but don't throw - cache issues shouldn't break business logic
      this.logger.warn(
        `Cache invalidation failed for project ${projectId}`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * Format member data for response
   *
   * @private
   * @param member - Member data with user relation
   * @param ownerId - Project owner ID
   * @returns Formatted member response
   */
  private formatMemberResponse(
    member: {
      id: string;
      user_id: string;
      role: ProjectRole;
      joined_at: Date;
      user: {
        email: string;
        username: string | null;
        first_name: string | null;
        last_name: string | null;
        avatar_url: string | null;
      };
    },
    ownerId: string,
  ): MemberResponseDto {
    return {
      id: member.id,
      userId: member.user_id,
      email: member.user.email,
      username: member.user.username,
      firstName: member.user.first_name,
      lastName: member.user.last_name,
      avatarUrl: member.user.avatar_url,
      role: member.role,
      joinedAt: member.joined_at,
      isOwner: member.user_id === ownerId,
    };
  }

  /**
   * Format user data for WebSocket events
   *
   * @param user - User data with required fields
   * @returns Formatted user for WebSocket events
   */
  private formatEventUser(user: {
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
  }): EventUser {
    return {
      id: createUUID(user.id),
      email: user.email,
      firstName: user.first_name || undefined,
      lastName: user.last_name || undefined,
    };
  }
}
