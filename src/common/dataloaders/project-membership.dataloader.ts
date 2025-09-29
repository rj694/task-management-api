import { Injectable, Scope } from '@nestjs/common';
import { ProjectMember, ProjectRole } from '@prisma/client';
import { PrismaService } from '@database';
import { BaseDataLoaderService } from './base-dataloader.service';

/**
 * Composite key for project membership lookups
 */
export interface ProjectMembershipKey {
  projectId: string;
  userId: string;
}

/**
 * DataLoader for batch loading project memberships
 *
 * Optimises database queries for checking user access to projects.
 * Reduces N+1 query problems when checking permissions for multiple users/projects.
 *
 * Example usage:
 * - Checking if users have access to multiple projects
 * - Loading member roles for bulk operations
 * - Validating permissions for batch task operations
 */
@Injectable({ scope: Scope.REQUEST })
export class ProjectMembershipDataLoader extends BaseDataLoaderService<
  string,
  ProjectMember | null
> {
  constructor(private readonly prisma: PrismaService) {
    super('ProjectMembershipDataLoader');
  }

  /**
   * Custom cache key function for composite keys
   */
  protected getDataLoaderOptions() {
    return {
      ...super.getDataLoaderOptions(),
      cacheKeyFn: (key: string) => key,
    };
  }

  /**
   * Create a composite key from project and user IDs
   */
  static createKey(projectId: string, userId: string): string {
    return `${projectId}:${userId}`;
  }

  /**
   * Parse a composite key back to its components
   */
  static parseKey(key: string): ProjectMembershipKey {
    const [projectId, userId] = key.split(':');
    if (!projectId || !userId) {
      throw new Error(`Invalid composite key format: ${key}`);
    }
    return { projectId, userId };
  }

  /**
   * Batch load project memberships by composite keys
   */
  protected async batchLoadFn(
    keys: readonly string[],
  ): Promise<(ProjectMember | null | Error)[]> {
    try {
      const startTime = Date.now();

      // Parse composite keys
      const membershipKeys = keys.map(key =>
        ProjectMembershipDataLoader.parseKey(key),
      );

      // Build OR conditions for each project-user pair
      const conditions = membershipKeys.map(({ projectId, userId }) => ({
        project_id: projectId,
        user_id: userId,
      }));

      // Fetch all memberships in a single query
      const memberships = await this.prisma.projectMember.findMany({
        where: {
          OR: conditions,
        },
      });

      const duration = Date.now() - startTime;
      this.logger.debug(
        `Batch loaded ${memberships.length} memberships from ${keys.length} keys in ${duration}ms`,
      );

      // Create a map for quick lookup
      const membershipMap = new Map<string, ProjectMember>();
      for (const membership of memberships) {
        const key = ProjectMembershipDataLoader.createKey(
          membership.project_id,
          membership.user_id,
        );
        membershipMap.set(key, membership);
      }

      // Return memberships in the same order as requested, with null for missing memberships
      const results = keys.map(key => {
        const membership = membershipMap.get(key);
        return membership || null;
      });

      return results;
    } catch (error) {
      this.logger.error('Error batch loading project memberships:', error);
      // Return an error for each requested key
      return keys.map(() => error as Error);
    }
  }

  /**
   * Check if a user has access to a project
   */
  async hasAccess(projectId: string, userId: string): Promise<boolean> {
    const key = ProjectMembershipDataLoader.createKey(projectId, userId);
    const membership = await this.load(key);
    return (
      membership !== null &&
      membership !== undefined &&
      !(membership instanceof Error)
    );
  }

  /**
   * Get user's role in a project
   */
  async getUserRole(
    projectId: string,
    userId: string,
  ): Promise<ProjectRole | null> {
    const key = ProjectMembershipDataLoader.createKey(projectId, userId);
    const membership = await this.load(key);

    if (!membership || membership instanceof Error) {
      return null;
    }

    return membership.role;
  }

  /**
   * Check if user is admin in a project
   */
  async isAdmin(projectId: string, userId: string): Promise<boolean> {
    const role = await this.getUserRole(projectId, userId);
    return role === ProjectRole.ADMIN;
  }

  /**
   * Load all memberships for a user
   */
  async loadUserMemberships(userId: string): Promise<ProjectMember[]> {
    try {
      const memberships = await this.prisma.projectMember.findMany({
        where: { user_id: userId },
      });

      // Prime the cache with loaded memberships
      for (const membership of memberships) {
        const key = ProjectMembershipDataLoader.createKey(
          membership.project_id,
          membership.user_id,
        );
        this.prime(key, membership);
      }

      return memberships;
    } catch (error) {
      this.logger.error(`Error loading memberships for user ${userId}:`, error);
      return [];
    }
  }

  /**
   * Load all memberships for a project
   */
  async loadProjectMemberships(projectId: string): Promise<ProjectMember[]> {
    try {
      const memberships = await this.prisma.projectMember.findMany({
        where: { project_id: projectId },
      });

      // Prime the cache with loaded memberships
      for (const membership of memberships) {
        const key = ProjectMembershipDataLoader.createKey(
          membership.project_id,
          membership.user_id,
        );
        this.prime(key, membership);
      }

      return memberships;
    } catch (error) {
      this.logger.error(
        `Error loading memberships for project ${projectId}:`,
        error,
      );
      return [];
    }
  }

  /**
   * Clear cache for a specific membership
   */
  clearMembership(projectId: string, userId: string): void {
    const key = ProjectMembershipDataLoader.createKey(projectId, userId);
    this.clear(key);
  }

  /**
   * Clear all cached memberships for a user
   */
  async clearUserMemberships(userId: string): Promise<void> {
    try {
      const memberships = await this.prisma.projectMember.findMany({
        where: { user_id: userId },
        select: { project_id: true },
      });

      for (const membership of memberships) {
        this.clearMembership(membership.project_id, userId);
      }
    } catch (error) {
      this.logger.error(
        `Error clearing memberships for user ${userId}:`,
        error,
      );
    }
  }

  /**
   * Clear all cached memberships for a project
   */
  async clearProjectMemberships(projectId: string): Promise<void> {
    try {
      const memberships = await this.prisma.projectMember.findMany({
        where: { project_id: projectId },
        select: { user_id: true },
      });

      for (const membership of memberships) {
        this.clearMembership(projectId, membership.user_id);
      }
    } catch (error) {
      this.logger.error(
        `Error clearing memberships for project ${projectId}:`,
        error,
      );
    }
  }
}
