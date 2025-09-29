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
 * Project ownership guard
 *
 * Ensures that only project owners can perform certain operations
 * such as updating project details, managing members, or deleting projects.
 */
@Injectable()
export class ProjectOwnershipGuard implements CanActivate {
  constructor(private readonly projectsService: ProjectsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: User }>();
    const { user } = request;
    const projectId = request.params?.id;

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
      const isOwner = await this.projectsService.isOwner(projectId, user.id);

      if (!isOwner) {
        // Check if project exists to determine correct error response
        const projectExists = await this.projectsService.exists(projectId);

        if (!projectExists) {
          throw new NotFoundException('Project not found');
        }

        throw new ForbiddenException(
          'Only project owners can perform this action',
        );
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
