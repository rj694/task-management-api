import { Injectable, Scope } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '@database';
import { BaseDataLoaderService } from './base-dataloader.service';

/**
 * DataLoader for batch loading users
 *
 * Optimises database queries by batching multiple user lookups into a single query.
 * Reduces N+1 query problems when loading users for multiple entities.
 *
 * Example usage:
 * - Loading assignees for multiple tasks
 * - Loading creators for multiple projects
 * - Loading participants for multiple activities
 */
@Injectable({ scope: Scope.REQUEST })
export class UserDataLoader extends BaseDataLoaderService<string, User> {
  constructor(private readonly prisma: PrismaService) {
    super('UserDataLoader');
  }

  /**
   * Batch load users by their IDs
   */
  protected async batchLoadFn(
    userIds: readonly string[],
  ): Promise<(User | Error)[]> {
    try {
      const startTime = Date.now();

      // Fetch all users with the given IDs in a single query
      const users = await this.prisma.user.findMany({
        where: {
          id: { in: userIds as string[] },
        },
      });

      const duration = Date.now() - startTime;
      this.logger.debug(
        `Batch loaded ${users.length} users from ${userIds.length} IDs in ${duration}ms`,
      );

      // Return users in the same order as requested, with Errors for missing users
      const results = this.handleMissingEntities(
        userIds,
        users,
        user => user.id,
      );

      this.logBatchStats(userIds, results);
      return results;
    } catch (error) {
      this.logger.error('Error batch loading users:', error);
      // Return an error for each requested ID
      return userIds.map(() => error as Error);
    }
  }

  /**
   * Load user with selected fields only
   * Useful for reducing data transfer when only specific fields are needed
   */
  async loadUserSummary(
    userId: string,
  ): Promise<Pick<
    User,
    'id' | 'email' | 'username' | 'first_name' | 'last_name'
  > | null> {
    try {
      // This bypasses the DataLoader and directly queries for specific fields
      // Use when you need different field selection than the default
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          username: true,
          first_name: true,
          last_name: true,
        },
      });

      return user;
    } catch (error) {
      this.logger.error(`Error loading user summary for ${userId}:`, error);
      return null;
    }
  }

  /**
   * Prime the cache with multiple users
   * Useful after creating or updating users
   */
  primeMany(users: User[]): void {
    for (const user of users) {
      this.prime(user.id, user);
    }
  }

  /**
   * Clear cache for specific users
   * Call this after updating or deleting users
   */
  clearMany(userIds: string[]): void {
    for (const userId of userIds) {
      this.clear(userId);
    }
  }
}
