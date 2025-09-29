import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { User, ProjectRole } from '@prisma/client';

import { PrismaService } from '@database';

/**
 * Metadata key for required project roles
 */
export const PROJECT_ROLES_KEY = 'projectRoles';

/**
 * Decorator to set required project roles for an endpoint
 *
 * @param roles - Array of project roles that are allowed to access the endpoint
 * @example @RequireProjectRoles([ProjectRole.ADMIN, ProjectRole.MEMBER])
 */
export const RequireProjectRoles = (...roles: ProjectRole[]) =>
  SetMetadata(PROJECT_ROLES_KEY, roles);

/**
 * Project role-based guard
 *
 * Checks if the authenticated user has the required role in the specified project.
 * Used for fine-grained authorization based on project membership roles.
 */
@Injectable()
export class ProjectRoleGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<ProjectRole[]>(
      PROJECT_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no roles are specified, allow access (guard is not active)
    if (!requiredRoles) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user: User }>();
    const { user } = request;
    const params = request.params as { id?: string };
    const body = request.body as { projectId?: string } | undefined;
    const projectId = params?.id || body?.projectId;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    if (!projectId) {
      throw new ForbiddenException('Project ID is required');
    }

    try {
      // Check if user is project owner (owners have all permissions)
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { owner_id: true },
      });

      if (!project) {
        throw new NotFoundException('Project not found');
      }

      // Project owners automatically have all permissions
      if (project.owner_id === user.id) {
        return true;
      }

      // Check project membership role
      const membership = await this.prisma.projectMember.findUnique({
        where: {
          user_id_project_id: {
            user_id: user.id,
            project_id: projectId,
          },
        },
        select: { role: true },
      });

      if (!membership) {
        throw new ForbiddenException('You are not a member of this project');
      }

      // Check if user's role is in the required roles
      const hasRequiredRole = requiredRoles.includes(membership.role);

      if (!hasRequiredRole) {
        throw new ForbiddenException(
          `This action requires one of the following roles: ${requiredRoles.join(', ')}. Your role: ${membership.role}`,
        );
      }

      return true;
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      // Database or other errors
      throw new NotFoundException('Project not found');
    }
  }
}
