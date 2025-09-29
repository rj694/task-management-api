import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@database';
import { ConfigService } from '@nestjs/config';
import { Configuration } from '@config/configuration.interface';

/**
 * Cache warming strategy configuration
 */
export interface CacheWarmingConfig {
  enabled: boolean;
  strategies: {
    projects: boolean;
    recentTasks: boolean;
    activeUsers: boolean;
    popularTags: boolean;
  };
  intervals: {
    projects: string;
    recentTasks: string;
    activeUsers: string;
    popularTags: string;
  };
  limits: {
    projectsPerBatch: number;
    tasksPerProject: number;
    activeUsersPeriodDays: number;
    popularTagsLimit: number;
  };
}

/**
 * Cache warming statistics
 */
export interface CacheWarmingStats {
  strategy: string;
  startTime: Date;
  endTime: Date;
  duration: number;
  itemsWarmed: number;
  errors: number;
  success: boolean;
}

/**
 * Service for proactively warming application caches
 *
 * Implements intelligent cache warming strategies to improve
 * application performance by pre-loading frequently accessed data.
 */
@Injectable()
export class CacheWarmingService {
  private readonly logger = new Logger(CacheWarmingService.name);
  private readonly config: CacheWarmingConfig;
  private readonly warmingStats: Map<string, CacheWarmingStats[]> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<Configuration>,
  ) {
    const cacheConfig = this.configService.get('cache');
    this.config = cacheConfig?.warming || {
      enabled: true,
      strategies: {
        projects: true,
        recentTasks: true,
        activeUsers: true,
        popularTags: true,
      },
      intervals: {
        projects: '0 */6 * * *', // Every 6 hours
        recentTasks: '0 */2 * * *', // Every 2 hours
        activeUsers: '0 8 * * *', // Daily at 8 AM
        popularTags: '0 */12 * * *', // Every 12 hours
      },
      limits: {
        projectsPerBatch: 50,
        tasksPerProject: 100,
        activeUsersPeriodDays: 7,
        popularTagsLimit: 100,
      },
    };
  }

  /**
   * Warm project-related caches
   * Runs every 6 hours by default
   */
  @Cron(CronExpression.EVERY_6_HOURS)
  async warmProjectCaches(): Promise<void> {
    if (!this.config.enabled || !this.config.strategies.projects) {
      return;
    }

    const strategy = 'projects';
    const startTime = new Date();
    let itemsWarmed = 0;
    let errors = 0;

    try {
      this.logger.log('Starting project cache warming');

      // Get active projects (not archived, have recent activity)
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 30); // Projects with activity in last 30 days

      const activeProjects = await this.prisma.project.findMany({
        where: {
          is_archived: false,
          OR: [
            { updated_at: { gte: recentDate } },
            {
              tasks: {
                some: {
                  updated_at: { gte: recentDate },
                },
              },
            },
          ],
        },
        take: this.config.limits.projectsPerBatch,
        select: {
          id: true,
          name: true,
          updated_at: true,
        },
        orderBy: {
          updated_at: 'desc',
        },
      });

      // Warm cache for each project
      for (const project of activeProjects) {
        try {
          await this.warmProjectData(project.id);
          itemsWarmed++;
        } catch (error) {
          errors++;
          this.logger.warn(
            `Failed to warm cache for project ${project.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
          );
        }
      }

      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors,
        success: errors === 0,
      });

      this.logger.log(
        `Project cache warming completed: ${itemsWarmed} projects warmed, ${errors} errors, ${duration}ms`,
      );
    } catch (error) {
      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors: errors + 1,
        success: false,
      });

      this.logger.error(
        `Project cache warming failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Warm recent task caches
   * Runs every 2 hours by default
   */
  @Cron(CronExpression.EVERY_2_HOURS)
  async warmRecentTaskCaches(): Promise<void> {
    if (!this.config.enabled || !this.config.strategies.recentTasks) {
      return;
    }

    const strategy = 'recentTasks';
    const startTime = new Date();
    let itemsWarmed = 0;
    let errors = 0;

    try {
      this.logger.log('Starting recent task cache warming');

      // Get recently updated tasks
      const recentDate = new Date();
      recentDate.setHours(recentDate.getHours() - 4); // Tasks updated in last 4 hours

      const recentTasks = await this.prisma.task.findMany({
        where: {
          updated_at: { gte: recentDate },
          is_archived: false,
        },
        take: this.config.limits.tasksPerProject * 5, // Limit total tasks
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
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          _count: {
            select: {
              comments: true,
              tags: true,
            },
          },
        },
        orderBy: {
          updated_at: 'desc',
        },
      });

      // Tasks are now "warmed" by being loaded with full relations
      itemsWarmed = recentTasks.length;

      // Also warm related project member data
      const projectIds = [...new Set(recentTasks.map(task => task.project_id))];
      for (const projectId of projectIds) {
        try {
          await this.warmProjectMemberData(projectId);
        } catch (error) {
          errors++;
          this.logger.warn(
            `Failed to warm project member data for ${projectId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
          );
        }
      }

      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors,
        success: errors === 0,
      });

      this.logger.log(
        `Recent task cache warming completed: ${itemsWarmed} tasks warmed, ${errors} errors, ${duration}ms`,
      );
    } catch (error) {
      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors: errors + 1,
        success: false,
      });

      this.logger.error(
        `Recent task cache warming failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Warm active user caches
   * Runs daily at 8 AM by default
   */
  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async warmActiveUserCaches(): Promise<void> {
    if (!this.config.enabled || !this.config.strategies.activeUsers) {
      return;
    }

    const strategy = 'activeUsers';
    const startTime = new Date();
    let itemsWarmed = 0;
    const errors = 0;

    try {
      this.logger.log('Starting active user cache warming');

      // Get users who have been active recently
      const recentDate = new Date();
      recentDate.setDate(
        recentDate.getDate() - this.config.limits.activeUsersPeriodDays,
      );

      const activeUsers = await this.prisma.user.findMany({
        where: {
          is_active: true,
          OR: [
            { updated_at: { gte: recentDate } },
            {
              created_tasks: {
                some: {
                  updated_at: { gte: recentDate },
                },
              },
            },
            {
              assigned_tasks: {
                some: {
                  updated_at: { gte: recentDate },
                },
              },
            },
            {
              project_members: {
                some: {
                  project: {
                    updated_at: { gte: recentDate },
                  },
                },
              },
            },
          ],
        },
        include: {
          project_members: {
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  color: true,
                },
              },
            },
          },
          owned_projects: {
            where: {
              is_archived: false,
            },
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
        },
        orderBy: {
          updated_at: 'desc',
        },
      });

      itemsWarmed = activeUsers.length;

      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors,
        success: true,
      });

      this.logger.log(
        `Active user cache warming completed: ${itemsWarmed} users warmed, ${duration}ms`,
      );
    } catch (error) {
      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors: errors + 1,
        success: false,
      });

      this.logger.error(
        `Active user cache warming failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Warm popular tag caches
   * Runs every 12 hours by default
   */
  @Cron(CronExpression.EVERY_12_HOURS)
  async warmPopularTagCaches(): Promise<void> {
    if (!this.config.enabled || !this.config.strategies.popularTags) {
      return;
    }

    const strategy = 'popularTags';
    const startTime = new Date();
    let itemsWarmed = 0;
    const errors = 0;

    try {
      this.logger.log('Starting popular tag cache warming');

      // Get most frequently used tags
      const popularTags = await this.prisma.tag.findMany({
        include: {
          _count: true,
          task_tags: {
            take: 10, // Sample task tags for each tag
            include: {
              task: {
                select: {
                  id: true,
                  title: true,
                  status: true,
                  priority: true,
                  project_id: true,
                },
              },
            },
          },
        },
        orderBy: {
          task_tags: {
            _count: 'desc',
          },
        },
        take: this.config.limits.popularTagsLimit,
      });

      itemsWarmed = popularTags.length;

      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors,
        success: true,
      });

      this.logger.log(
        `Popular tag cache warming completed: ${itemsWarmed} tags warmed, ${duration}ms`,
      );
    } catch (error) {
      const endTime = new Date();
      const duration = endTime.getTime() - startTime.getTime();

      this.recordWarmingStats(strategy, {
        strategy,
        startTime,
        endTime,
        duration,
        itemsWarmed,
        errors: errors + 1,
        success: false,
      });

      this.logger.error(
        `Popular tag cache warming failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Manually trigger cache warming for all strategies
   */
  async warmAllCaches(): Promise<CacheWarmingStats[]> {
    this.logger.log('Starting manual cache warming for all strategies');

    const results = await Promise.allSettled([
      this.warmProjectCaches(),
      this.warmRecentTaskCaches(),
      this.warmActiveUserCaches(),
      this.warmPopularTagCaches(),
    ]);

    const stats: CacheWarmingStats[] = [];
    results.forEach((result, index) => {
      const strategies = [
        'projects',
        'recentTasks',
        'activeUsers',
        'popularTags',
      ];
      const strategy = strategies[index];
      if (strategy) {
        const recentStats = this.getRecentStats(strategy);
        if (recentStats) {
          stats.push(recentStats);
        }
      }
    });

    this.logger.log(
      `Manual cache warming completed for ${stats.length} strategies`,
    );
    return stats;
  }

  /**
   * Get cache warming statistics
   */
  getWarmingStats(): Map<string, CacheWarmingStats[]> {
    return new Map(this.warmingStats);
  }

  /**
   * Get recent statistics for a specific strategy
   */
  getRecentStats(strategy: string): CacheWarmingStats | undefined {
    const strategyStats = this.warmingStats.get(strategy);
    return strategyStats && strategyStats.length > 0
      ? strategyStats[strategyStats.length - 1]
      : undefined;
  }

  /**
   * Clear old statistics (keep last 100 entries per strategy)
   */
  cleanupOldStats(): void {
    for (const [strategy, stats] of this.warmingStats.entries()) {
      if (stats.length > 100) {
        this.warmingStats.set(strategy, stats.slice(-100));
      }
    }
  }

  /**
   * Warm cache for a specific project
   */
  private async warmProjectData(projectId: string): Promise<void> {
    // Load project with members
    await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: {
          include: {
            user: {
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
        owner: {
          select: {
            id: true,
            email: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
        tasks: {
          where: {
            is_archived: false,
          },
          take: this.config.limits.tasksPerProject,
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
            creator: {
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
            _count: {
              select: {
                comments: true,
                tags: true,
              },
            },
          },
          orderBy: [{ position: 'asc' }, { updated_at: 'desc' }],
        },
        _count: {
          select: {
            tasks: true,
            members: true,
          },
        },
      },
    });
  }

  /**
   * Warm cache for project member data
   */
  private async warmProjectMemberData(projectId: string): Promise<void> {
    await this.prisma.projectMember.findMany({
      where: { project_id: projectId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
        project: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });
  }

  /**
   * Record warming statistics
   */
  private recordWarmingStats(strategy: string, stats: CacheWarmingStats): void {
    if (!this.warmingStats.has(strategy)) {
      this.warmingStats.set(strategy, []);
    }

    const strategyStats = this.warmingStats.get(strategy)!;
    strategyStats.push(stats);

    // Keep only last 50 stats per strategy to prevent memory issues
    if (strategyStats.length > 50) {
      this.warmingStats.set(strategy, strategyStats.slice(-50));
    }
  }
}
