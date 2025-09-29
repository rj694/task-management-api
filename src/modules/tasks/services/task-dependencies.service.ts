import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '@database/prisma.service';
import type { Task, TaskDependency, TaskStatus } from '@prisma/client';

/**
 * Service for managing task dependencies
 *
 * Handles adding, removing, and validating task dependencies including
 * circular dependency prevention and completion validation.
 */
@Injectable()
export class TaskDependenciesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Add dependencies to a task
   *
   * Validates that:
   * - Task and dependencies exist
   * - All tasks are in the same project
   * - No circular dependencies would be created
   * - No self-dependencies
   * - No duplicate dependencies
   *
   * @param taskId - The task to add dependencies to
   * @param dependencyIds - Array of task IDs that must be completed first
   * @param userId - The user making the request (for validation)
   * @returns The created dependencies
   */
  async addDependencies(
    taskId: string,
    dependencyIds: string[],
    userId: string,
  ): Promise<TaskDependency[]> {
    // Validate the task exists and user has access
    const task = await this.validateTaskAccess(taskId, userId);

    // Remove duplicates from input
    const uniqueDependencyIds = [...new Set(dependencyIds)];

    // Validate no self-dependencies
    if (uniqueDependencyIds.includes(taskId)) {
      throw new BadRequestException('A task cannot depend on itself');
    }

    // Validate all dependency tasks exist and are in the same project
    const dependencyTasks = await this.prisma.task.findMany({
      where: {
        id: { in: uniqueDependencyIds },
        project_id: task.project_id,
      },
    });

    if (dependencyTasks.length !== uniqueDependencyIds.length) {
      throw new BadRequestException(
        'Some dependencies do not exist or are not in the same project',
      );
    }

    // Check for existing dependencies
    const existingDependencies = await this.prisma.taskDependency.findMany({
      where: {
        task_id: taskId,
        depends_on_id: { in: uniqueDependencyIds },
      },
    });

    const existingDependencyIds = new Set(
      existingDependencies.map(d => d.depends_on_id),
    );
    const newDependencyIds = uniqueDependencyIds.filter(
      id => !existingDependencyIds.has(id),
    );

    if (newDependencyIds.length === 0) {
      return existingDependencies;
    }

    // Validate no circular dependencies would be created
    for (const dependencyId of newDependencyIds) {
      const wouldCreateCycle = await this.checkForCycle(dependencyId, taskId);
      if (wouldCreateCycle) {
        throw new ConflictException(
          `Adding dependency on task ${dependencyId} would create a circular dependency`,
        );
      }
    }

    // Create the new dependencies
    const createdDependencies = await Promise.all(
      newDependencyIds.map(dependencyId =>
        this.prisma.taskDependency.create({
          data: {
            task_id: taskId,
            depends_on_id: dependencyId,
          },
        }),
      ),
    );

    return [...existingDependencies, ...createdDependencies];
  }

  /**
   * Remove dependencies from a task
   *
   * @param taskId - The task to remove dependencies from
   * @param dependencyIds - Array of dependency IDs to remove
   * @param userId - The user making the request (for validation)
   * @returns Number of dependencies removed
   */
  async removeDependencies(
    taskId: string,
    dependencyIds: string[],
    userId: string,
  ): Promise<{ count: number }> {
    // Validate the task exists and user has access
    await this.validateTaskAccess(taskId, userId);

    // Delete the specified dependencies
    const result = await this.prisma.taskDependency.deleteMany({
      where: {
        task_id: taskId,
        depends_on_id: { in: dependencyIds },
      },
    });

    return { count: result.count };
  }

  /**
   * Get all dependencies for a task (tasks this task depends on)
   *
   * @param taskId - The task to get dependencies for
   * @param userId - The user making the request (for validation)
   * @returns List of tasks this task depends on
   */
  async getDependencies(taskId: string, userId: string): Promise<Task[]> {
    // Validate the task exists and user has access
    await this.validateTaskAccess(taskId, userId);

    const dependencies = await this.prisma.taskDependency.findMany({
      where: { task_id: taskId },
      include: {
        depends_on: {
          include: {
            assignee: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });

    return dependencies.map(d => d.depends_on);
  }

  /**
   * Get all dependents for a task (tasks that depend on this task)
   *
   * @param taskId - The task to get dependents for
   * @param userId - The user making the request (for validation)
   * @returns List of tasks that depend on this task
   */
  async getDependents(taskId: string, userId: string): Promise<Task[]> {
    // Validate the task exists and user has access
    await this.validateTaskAccess(taskId, userId);

    const dependents = await this.prisma.taskDependency.findMany({
      where: { depends_on_id: taskId },
      include: {
        task: {
          include: {
            assignee: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });

    return dependents.map(d => d.task);
  }

  /**
   * Check if a task can be completed based on its dependencies
   *
   * A task can only be completed if all its dependencies are completed.
   *
   * @param taskId - The task to check
   * @returns Whether the task can be completed and list of blocking tasks
   */
  async canCompleteTask(taskId: string): Promise<{
    canComplete: boolean;
    blockingTasks: Array<{
      id: string;
      title: string;
      status: TaskStatus;
    }>;
  }> {
    const dependencies = await this.prisma.taskDependency.findMany({
      where: { task_id: taskId },
      include: {
        depends_on: {
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
      },
    });

    const blockingTasks = dependencies
      .filter(d => d.depends_on.status !== 'COMPLETED')
      .map(d => d.depends_on);

    return {
      canComplete: blockingTasks.length === 0,
      blockingTasks,
    };
  }

  /**
   * Get the full dependency chain for a task
   *
   * Recursively retrieves all dependencies and their dependencies.
   *
   * @param taskId - The task to get the dependency chain for
   * @param visited - Set of already visited task IDs (for cycle detection)
   * @returns The complete dependency chain
   */
  async getDependencyChain(
    taskId: string,
    visited: Set<string> = new Set(),
  ): Promise<Task[]> {
    // Prevent infinite recursion in case of data corruption
    if (visited.has(taskId)) {
      return [];
    }
    visited.add(taskId);

    const dependencies = await this.prisma.taskDependency.findMany({
      where: { task_id: taskId },
      include: {
        depends_on: {
          include: {
            assignee: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
          },
        },
      },
    });

    const allDependencies: Task[] = [];

    for (const dep of dependencies) {
      allDependencies.push(dep.depends_on);
      const transitiveDeps = await this.getDependencyChain(
        dep.depends_on_id,
        visited,
      );
      allDependencies.push(...transitiveDeps);
    }

    // Remove duplicates while preserving order
    const seen = new Set<string>();
    return allDependencies.filter(task => {
      if (seen.has(task.id)) {
        return false;
      }
      seen.add(task.id);
      return true;
    });
  }

  /**
   * Validate all dependencies for a task before allowing status change
   *
   * @param taskId - The task to validate
   * @param newStatus - The status being changed to
   * @throws BadRequestException if dependencies are not met
   */
  async validateDependenciesForStatusChange(
    taskId: string,
    newStatus: TaskStatus,
  ): Promise<void> {
    // Only validate when changing to COMPLETED
    if (newStatus !== 'COMPLETED') {
      return;
    }

    const { canComplete, blockingTasks } = await this.canCompleteTask(taskId);

    if (!canComplete) {
      const blockingTitles = blockingTasks
        .map(t => `"${t.title}" (${t.status})`)
        .join(', ');
      throw new BadRequestException(
        `Cannot complete task. The following dependencies must be completed first: ${blockingTitles}`,
      );
    }
  }

  // ========================================
  // Private Helper Methods
  // ========================================

  /**
   * Check if adding a dependency would create a cycle
   *
   * Uses depth-first search to detect cycles in the dependency graph.
   *
   * @param fromTaskId - Starting task (would depend on toTaskId)
   * @param toTaskId - Target task (would be depended on by fromTaskId)
   * @returns True if adding the dependency would create a cycle
   */
  private async checkForCycle(
    fromTaskId: string,
    toTaskId: string,
  ): Promise<boolean> {
    // If fromTaskId can reach toTaskId through existing dependencies,
    // then adding toTaskId -> fromTaskId would create a cycle
    const visited = new Set<string>();
    const stack: string[] = [fromTaskId];

    while (stack.length > 0) {
      const currentId = stack.pop()!;

      if (currentId === toTaskId) {
        return true; // Cycle detected
      }

      if (visited.has(currentId)) {
        continue;
      }
      visited.add(currentId);

      // Get all tasks that depend on the current task
      const dependencies = await this.prisma.taskDependency.findMany({
        where: { task_id: currentId },
        select: { depends_on_id: true },
      });

      for (const dep of dependencies) {
        if (!visited.has(dep.depends_on_id)) {
          stack.push(dep.depends_on_id);
        }
      }
    }

    return false;
  }

  /**
   * Validate that a task exists and the user has access to it
   *
   * @param taskId - The task ID to validate
   * @param userId - The user ID to check access for
   * @returns The task if valid
   * @throws NotFoundException if task doesn't exist or user doesn't have access
   */
  private async validateTaskAccess(
    taskId: string,
    userId: string,
  ): Promise<Task> {
    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        project: {
          OR: [
            { owner_id: userId },
            { members: { some: { user_id: userId } } },
          ],
        },
      },
      include: {
        project: true,
      },
    });

    if (!task) {
      throw new NotFoundException(
        'Task not found or you do not have access to it',
      );
    }

    return task;
  }
}
