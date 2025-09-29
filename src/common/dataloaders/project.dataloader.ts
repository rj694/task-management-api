import { Injectable, Scope } from '@nestjs/common';
import { Project } from '@prisma/client';
import { PrismaService } from '@database';
import { BaseDataLoaderService } from './base-dataloader.service';

/**
 * DataLoader for batch loading projects
 *
 * Optimises database queries by batching multiple project lookups into a single query.
 * Reduces N+1 query problems when loading projects for multiple entities.
 *
 * Example usage:
 * - Loading projects for multiple tasks
 * - Loading projects for user's membership list
 * - Loading projects for activity logs
 */
@Injectable({ scope: Scope.REQUEST })
export class ProjectDataLoader extends BaseDataLoaderService<string, Project> {
  constructor(private readonly prisma: PrismaService) {
    super('ProjectDataLoader');
  }

  /**
   * Batch load projects by their IDs
   */
  protected async batchLoadFn(
    projectIds: readonly string[],
  ): Promise<(Project | Error)[]> {
    try {
      const startTime = Date.now();

      // Fetch all projects with the given IDs in a single query
      const projects = await this.prisma.project.findMany({
        where: {
          id: { in: projectIds as string[] },
        },
      });

      const duration = Date.now() - startTime;
      this.logger.debug(
        `Batch loaded ${projects.length} projects from ${projectIds.length} IDs in ${duration}ms`,
      );

      // Return projects in the same order as requested, with Errors for missing projects
      const results = this.handleMissingEntities(
        projectIds,
        projects,
        project => project.id,
      );

      this.logBatchStats(projectIds, results);
      return results;
    } catch (error) {
      this.logger.error('Error batch loading projects:', error);
      // Return an error for each requested ID
      return projectIds.map(() => error as Error);
    }
  }

  /**
   * Load project with member count
   * Useful for dashboard displays
   */
  async loadWithMemberCount(
    projectId: string,
  ): Promise<(Project & { memberCount: number }) | null> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        include: {
          _count: {
            select: { members: true },
          },
        },
      });

      if (!project) return null;

      return {
        ...project,
        memberCount: project._count.members,
      };
    } catch (error) {
      this.logger.error(
        `Error loading project with member count for ${projectId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Load project summary with selected fields
   */
  async loadProjectSummary(
    projectId: string,
  ): Promise<Pick<Project, 'id' | 'name' | 'color' | 'is_archived'> | null> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          name: true,
          color: true,
          is_archived: true,
        },
      });

      return project;
    } catch (error) {
      this.logger.error(
        `Error loading project summary for ${projectId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Prime the cache with multiple projects
   * Useful after creating or bulk loading projects
   */
  primeMany(projects: Project[]): void {
    for (const project of projects) {
      this.prime(project.id, project);
    }
  }

  /**
   * Clear cache for specific projects
   * Call this after updating or deleting projects
   */
  clearMany(projectIds: string[]): void {
    for (const projectId of projectIds) {
      this.clear(projectId);
    }
  }

  /**
   * Clear cache for all projects of a specific owner
   */
  async clearByOwner(ownerId: string): Promise<void> {
    try {
      const projects = await this.prisma.project.findMany({
        where: { owner_id: ownerId },
        select: { id: true },
      });

      this.clearMany(projects.map(p => p.id));
    } catch (error) {
      this.logger.error(`Error clearing projects for owner ${ownerId}:`, error);
    }
  }
}
