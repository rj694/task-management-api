import { Injectable, Scope } from '@nestjs/common';
import { Task } from '@prisma/client';
import { PrismaService } from '@database';
import { BaseDataLoaderService } from './base-dataloader.service';

/**
 * DataLoader for batch loading tasks
 *
 * Optimises database queries by batching multiple task lookups into a single query.
 * Reduces N+1 query problems when loading tasks for multiple entities.
 *
 * Example usage:
 * - Loading subtasks for multiple parent tasks
 * - Loading tasks for dependencies
 * - Loading tasks for activity logs
 */
@Injectable({ scope: Scope.REQUEST })
export class TaskDataLoader extends BaseDataLoaderService<string, Task> {
  constructor(private readonly prisma: PrismaService) {
    super('TaskDataLoader');
  }

  /**
   * Batch load tasks by their IDs
   */
  protected async batchLoadFn(
    taskIds: readonly string[],
  ): Promise<(Task | Error)[]> {
    try {
      const startTime = Date.now();

      // Fetch all tasks with the given IDs in a single query
      const tasks = await this.prisma.task.findMany({
        where: {
          id: { in: taskIds as string[] },
        },
      });

      const duration = Date.now() - startTime;
      this.logger.debug(
        `Batch loaded ${tasks.length} tasks from ${taskIds.length} IDs in ${duration}ms`,
      );

      // Return tasks in the same order as requested, with Errors for missing tasks
      const results = this.handleMissingEntities(
        taskIds,
        tasks,
        task => task.id,
      );

      this.logBatchStats(taskIds, results);
      return results;
    } catch (error) {
      this.logger.error('Error batch loading tasks:', error);
      // Return an error for each requested ID
      return taskIds.map(() => error as Error);
    }
  }

  /**
   * Load task with related entities
   * Useful when you need the complete task context
   */
  async loadWithRelations(taskId: string): Promise<
    | (Task & {
        project: { id: string; name: string; color: string | null };
        assignee: { id: string; email: string; username: string | null } | null;
        creator: { id: string; email: string; username: string | null };
      })
    | null
  > {
    try {
      const task = await this.prisma.task.findUnique({
        where: { id: taskId },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          assignee: {
            select: {
              id: true,
              email: true,
              username: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
            },
          },
        },
      });

      return task;
    } catch (error) {
      this.logger.error(
        `Error loading task with relations for ${taskId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Load tasks by project ID
   * Returns all tasks for a specific project
   */
  async loadByProject(
    projectId: string,
    includeArchived = false,
  ): Promise<Task[]> {
    try {
      const tasks = await this.prisma.task.findMany({
        where: {
          project_id: projectId,
          ...(includeArchived ? {} : { is_archived: false }),
        },
        orderBy: [{ position: 'asc' }, { created_at: 'asc' }],
      });

      // Prime the cache with loaded tasks
      this.primeMany(tasks);

      return tasks;
    } catch (error) {
      this.logger.error(`Error loading tasks for project ${projectId}:`, error);
      return [];
    }
  }

  /**
   * Load subtasks for a parent task
   */
  async loadSubtasks(parentTaskId: string): Promise<Task[]> {
    try {
      const subtasks = await this.prisma.task.findMany({
        where: {
          parent_id: parentTaskId,
          is_archived: false,
        },
        orderBy: {
          position: 'asc',
        },
      });

      // Prime the cache with loaded subtasks
      this.primeMany(subtasks);

      return subtasks;
    } catch (error) {
      this.logger.error(
        `Error loading subtasks for task ${parentTaskId}:`,
        error,
      );
      return [];
    }
  }

  /**
   * Load task summary with selected fields
   */
  async loadTaskSummary(
    taskId: string,
  ): Promise<Pick<
    Task,
    'id' | 'title' | 'status' | 'priority' | 'due_date'
  > | null> {
    try {
      const task = await this.prisma.task.findUnique({
        where: { id: taskId },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          due_date: true,
        },
      });

      return task;
    } catch (error) {
      this.logger.error(`Error loading task summary for ${taskId}:`, error);
      return null;
    }
  }

  /**
   * Prime the cache with multiple tasks
   * Useful after creating or bulk loading tasks
   */
  primeMany(tasks: Task[]): void {
    for (const task of tasks) {
      this.prime(task.id, task);
    }
  }

  /**
   * Clear cache for specific tasks
   * Call this after updating or deleting tasks
   */
  clearMany(taskIds: string[]): void {
    for (const taskId of taskIds) {
      this.clear(taskId);
    }
  }

  /**
   * Clear cache for all tasks in a project
   */
  async clearByProject(projectId: string): Promise<void> {
    try {
      const tasks = await this.prisma.task.findMany({
        where: { project_id: projectId },
        select: { id: true },
      });

      this.clearMany(tasks.map(t => t.id));
    } catch (error) {
      this.logger.error(
        `Error clearing tasks for project ${projectId}:`,
        error,
      );
    }
  }
}
