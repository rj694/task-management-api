import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { validate as isValidUuid } from 'uuid';
import type { Request } from 'express';
import type { User } from '@prisma/client';

import { ProjectsService } from '../services';

/**
 * Project membership guard
 *
 * Ensures that only users who have access to a project (owners or members)
 * can perform read operations or other member-level actions.
 */
@Injectable()
export class ProjectMembershipGuard implements CanActivate {
  constructor(private readonly projectsService: ProjectsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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

    // Validate UUID format first (following REST best practices)
    if (!isValidUuid(projectId)) {
      throw new BadRequestException('Project ID must be a valid UUID');
    }

    try {
      const hasAccess = await this.projectsService.hasAccess(
        projectId,
        user.id,
      );

      if (!hasAccess) {
        // If hasAccess returns false, it means the project exists but user lacks access
        // However, we need to check if the project actually exists first
        const projectExists = await this.projectsService.exists(projectId);

        if (!projectExists) {
          throw new NotFoundException('Project not found');
        }

        throw new ForbiddenException('You do not have access to this project');
      }

      return true;
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // For any other database errors, treat as not found
      throw new NotFoundException('Project not found');
    }
  }
}
