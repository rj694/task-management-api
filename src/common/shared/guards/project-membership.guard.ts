import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { validate as isValidUuid } from 'uuid';
import type { Request } from 'express';
import type { User } from '@prisma/client';
import type { IProjectAccessService } from '../../interfaces';

/**
 * Project membership guard
 *
 * Ensures that only users who have access to a project (owners or members)
 * can perform read operations or other member-level actions.
 *
 * Uses lazy loading to avoid circular dependencies with project services.
 */
@Injectable()
export class ProjectMembershipGuard implements CanActivate {
  private projectAccessService: IProjectAccessService | null = null;

  constructor(private readonly moduleRef: ModuleRef) {}

  /**
   * Lazily get the project access service to avoid circular dependencies
   */
  private async getProjectAccessService(): Promise<IProjectAccessService> {
    if (!this.projectAccessService) {
      try {
        this.projectAccessService = this.moduleRef.get(
          'IProjectAccessService',
          {
            strict: false,
          },
        );
      } catch {
        // If IProjectAccessService is not available, throw appropriate error
        throw new ForbiddenException(
          'Project access validation is not available',
        );
      }
    }

    if (!this.projectAccessService) {
      throw new ForbiddenException(
        'Project access validation is not available',
      );
    }

    return this.projectAccessService;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: User }>();
    const { user } = request;
    const params = request.params as { id?: string; projectId?: string };
    const body = request.body as { projectId?: string } | undefined;
    const projectId = params?.id || params?.projectId || body?.projectId;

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
      const projectAccessService = await this.getProjectAccessService();
      const hasAccess = await projectAccessService.hasAccess(
        projectId,
        user.id,
      );

      if (!hasAccess) {
        // If hasAccess returns false, it means the project exists but user lacks access
        // However, we need to check if the project actually exists first
        const projectExists = await projectAccessService.exists(projectId);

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
