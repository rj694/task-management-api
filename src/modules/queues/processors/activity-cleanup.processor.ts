import { Processor, Process } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bull';

import { PrismaService } from '@database';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type {
  ActivityCleanupJobData,
  SessionCleanupJobData,
  JobResult,
} from '../interfaces';

/**
 * Activity cleanup processor for maintenance tasks
 *
 * Processes:
 * - Old activity log cleanup (30+ days)
 * - Expired refresh token cleanup
 * - Orphaned data cleanup
 * - Database maintenance tasks
 */
@Processor(QUEUE_NAMES.ACTIVITY_CLEANUP)
@Injectable()
export class ActivityCleanupProcessor {
  private readonly logger = new Logger(ActivityCleanupProcessor.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Process cleanup of old activity logs
   */
  @Process(JOB_TYPES.CLEANUP_OLD_ACTIVITIES)
  async processActivityCleanup(
    job: Job<ActivityCleanupJobData>,
  ): Promise<JobResult> {
    const { retentionDays, batchSize, activityTypes } = job.data;

    try {
      this.logger.log(
        `Starting activity cleanup: retention=${retentionDays} days, batch=${batchSize}`,
      );

      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

      let totalDeleted = 0;
      let hasMore = true;

      while (hasMore) {
        const whereClause = {
          created_at: {
            lt: cutoffDate,
          },
          ...(activityTypes && {
            type: {
              in: activityTypes,
            },
          }),
        };

        // Find activities to delete in batches
        const activitiesToDelete = await this.prisma.activity.findMany({
          where: whereClause,
          select: { id: true },
          take: batchSize,
          orderBy: { created_at: 'asc' },
        });

        if (activitiesToDelete.length === 0) {
          hasMore = false;
          break;
        }

        // Delete the batch
        const deleteResult = await this.prisma.activity.deleteMany({
          where: {
            id: {
              in: activitiesToDelete.map(activity => activity.id),
            },
          },
        });

        totalDeleted += deleteResult.count;
        hasMore = activitiesToDelete.length === batchSize;

        this.logger.debug(
          `Deleted ${deleteResult.count} activities (total: ${totalDeleted})`,
        );

        // Add small delay between batches to avoid overwhelming the database
        if (hasMore) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      this.logger.log(
        `Activity cleanup completed: ${totalDeleted} activities deleted`,
      );

      return {
        success: true,
        processedCount: totalDeleted,
        message: `Successfully deleted ${totalDeleted} old activities`,
      };
    } catch (error) {
      this.logger.error(
        'Failed to process activity cleanup',
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process cleanup of expired refresh tokens
   */
  @Process(JOB_TYPES.CLEANUP_OLD_SESSIONS)
  async processSessionCleanup(
    job: Job<SessionCleanupJobData>,
  ): Promise<JobResult> {
    const { batchSize } = job.data;

    try {
      this.logger.log(`Starting session cleanup with batch size ${batchSize}`);

      const now = new Date();
      let totalDeleted = 0;
      let hasMore = true;

      while (hasMore) {
        // Find expired tokens in batches
        const expiredTokens = await this.prisma.refreshToken.findMany({
          where: {
            expires_at: {
              lt: now,
            },
          },
          select: { id: true },
          take: batchSize,
          orderBy: { expires_at: 'asc' },
        });

        if (expiredTokens.length === 0) {
          hasMore = false;
          break;
        }

        // Delete the batch
        const deleteResult = await this.prisma.refreshToken.deleteMany({
          where: {
            id: {
              in: expiredTokens.map(token => token.id),
            },
          },
        });

        totalDeleted += deleteResult.count;
        hasMore = expiredTokens.length === batchSize;

        this.logger.debug(
          `Deleted ${deleteResult.count} expired tokens (total: ${totalDeleted})`,
        );

        // Add small delay between batches
        if (hasMore) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      }

      this.logger.log(
        `Session cleanup completed: ${totalDeleted} expired tokens deleted`,
      );

      return {
        success: true,
        processedCount: totalDeleted,
        message: `Successfully deleted ${totalDeleted} expired refresh tokens`,
      };
    } catch (error) {
      this.logger.error(
        'Failed to process session cleanup',
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
