import { Processor, Process } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bull';

import { PrismaService } from '@database';
import { CacheService } from '@common/services';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type {
  ProjectMetricsJobData,
  ReportGenerationJobData,
  JobResult,
} from '../interfaces';

/**
 * Project statistics processor for calculating metrics and generating reports
 *
 * Processes:
 * - Project completion rate calculations
 * - Activity summaries
 * - Member performance metrics
 * - Report generation
 */
@Processor(QUEUE_NAMES.PROJECT_STATISTICS)
@Injectable()
export class ProjectStatisticsProcessor {
  private readonly logger = new Logger(ProjectStatisticsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Process project metrics calculation
   */
  @Process(JOB_TYPES.CALCULATE_PROJECT_METRICS)
  async processProjectMetrics(
    job: Job<ProjectMetricsJobData>,
  ): Promise<JobResult> {
    const { projectId, userId, metricsType } = job.data;

    try {
      this.logger.log(
        `Calculating project metrics: type=${metricsType}, projectId=${projectId || 'all'}`,
      );

      let processedCount = 0;

      if (metricsType === 'completion-rate' || metricsType === 'all') {
        processedCount += await this.calculateCompletionRates(
          projectId,
          userId,
        );
      }

      if (metricsType === 'activity-summary' || metricsType === 'all') {
        processedCount += await this.calculateActivitySummaries(
          projectId,
          userId,
        );
      }

      if (metricsType === 'member-performance' || metricsType === 'all') {
        processedCount += await this.calculateMemberPerformance(
          projectId,
          userId,
        );
      }

      return {
        success: true,
        processedCount,
        message: `Successfully calculated ${metricsType} metrics`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to calculate project metrics: ${metricsType}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process report generation
   */
  @Process(JOB_TYPES.GENERATE_REPORTS)
  async processReportGeneration(
    job: Job<ReportGenerationJobData>,
  ): Promise<JobResult> {
    const { userId, reportType, projectId, dateRange } = job.data;

    try {
      this.logger.log(
        `Generating ${reportType} report for user ${userId}, project ${projectId || 'all'}`,
      );

      let reportData: unknown;

      switch (reportType) {
        case 'project-summary':
          reportData = await this.generateProjectSummaryReport(
            projectId,
            dateRange,
          );
          break;
        case 'user-activity':
          reportData = await this.generateUserActivityReport(userId, dateRange);
          break;
        case 'task-analytics':
          reportData = await this.generateTaskAnalyticsReport(
            projectId,
            dateRange,
          );
          break;
        default:
          throw new Error(`Unknown report type: ${reportType as string}`);
      }

      // Cache the report data for retrieval
      const reportCacheKey = `report:${reportType}:${userId}:${Date.now()}`;
      await this.cacheService.set(reportCacheKey, reportData, 3600); // Cache for 1 hour

      return {
        success: true,
        processedCount: 1,
        message: `Successfully generated ${reportType} report`,
        data: { reportCacheKey },
      };
    } catch (error) {
      this.logger.error(
        `Failed to generate ${reportType} report`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Calculate completion rates for projects
   */
  private async calculateCompletionRates(
    projectId?: string,
    userId?: string,
  ): Promise<number> {
    const whereClause = {
      ...(projectId && { id: projectId }),
      ...(userId && {
        OR: [{ owner_id: userId }, { members: { some: { user_id: userId } } }],
      }),
    };

    const projects = await this.prisma.project.findMany({
      where: whereClause,
      include: {
        _count: {
          select: {
            tasks: true,
          },
        },
        tasks: {
          where: {
            status: 'COMPLETED',
            is_archived: false,
          },
        },
      },
    });

    let processedCount = 0;

    for (const project of projects) {
      const totalTasks = project._count.tasks;
      const completedTasks = project.tasks.length;
      const completionRate =
        totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

      // Cache the completion rate
      const cacheKey = CacheService.generateKey(
        'project-metrics',
        project.id,
        'completion-rate',
      );
      await this.cacheService.set(
        cacheKey,
        {
          projectId: project.id,
          totalTasks,
          completedTasks,
          completionRate,
          calculatedAt: new Date().toISOString(),
        },
        1800, // Cache for 30 minutes
      );

      processedCount++;
    }

    return processedCount;
  }

  /**
   * Calculate activity summaries for projects
   */
  private async calculateActivitySummaries(
    projectId?: string,
    userId?: string,
  ): Promise<number> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const whereClause = {
      created_at: {
        gte: thirtyDaysAgo,
      },
      ...(projectId && { project_id: projectId }),
      ...(userId && { user_id: userId }),
    };

    const activities = await this.prisma.activity.groupBy({
      by: ['project_id', 'type'],
      where: whereClause,
      _count: {
        id: true,
      },
    });

    const summaryByProject = activities.reduce(
      (acc, activity) => {
        if (!activity.project_id) return acc;

        if (!acc[activity.project_id]) {
          acc[activity.project_id] = {};
        }
        acc[activity.project_id]![activity.type] = activity._count.id;
        return acc;
      },
      {} as Record<string, Record<string, number>>,
    );

    let processedCount = 0;

    for (const [projId, activitySummary] of Object.entries(summaryByProject)) {
      const cacheKey = CacheService.generateKey(
        'project-metrics',
        projId,
        'activity-summary',
      );
      await this.cacheService.set(
        cacheKey,
        {
          projectId: projId,
          period: 'last-30-days',
          activities: activitySummary,
          calculatedAt: new Date().toISOString(),
        },
        1800, // Cache for 30 minutes
      );
      processedCount++;
    }

    return processedCount;
  }

  /**
   * Calculate member performance metrics
   */
  private async calculateMemberPerformance(
    projectId?: string,
    userId?: string,
  ): Promise<number> {
    const whereClause = {
      ...(projectId && { project_id: projectId }),
      ...(userId && {
        project: {
          OR: [
            { owner_id: userId },
            { members: { some: { user_id: userId } } },
          ],
        },
      }),
    };

    const tasksByMember = await this.prisma.task.groupBy({
      by: ['assignee_id', 'status'],
      where: {
        ...whereClause,
        assignee_id: { not: null },
        is_archived: false,
      },
      _count: {
        id: true,
      },
    });

    const memberMetrics = tasksByMember.reduce(
      (acc, task) => {
        if (!task.assignee_id) return acc;

        if (!acc[task.assignee_id]) {
          acc[task.assignee_id] = {
            total: 0,
            completed: 0,
            inProgress: 0,
            todo: 0,
            inReview: 0,
          };
        }

        acc[task.assignee_id]!.total += task._count.id;

        switch (task.status) {
          case 'COMPLETED':
            acc[task.assignee_id]!.completed += task._count.id;
            break;
          case 'IN_PROGRESS':
            acc[task.assignee_id]!.inProgress += task._count.id;
            break;
          case 'IN_REVIEW':
            acc[task.assignee_id]!.inReview += task._count.id;
            break;
          case 'TODO':
            acc[task.assignee_id]!.todo += task._count.id;
            break;
        }

        return acc;
      },
      {} as Record<
        string,
        {
          total: number;
          completed: number;
          inProgress: number;
          todo: number;
          inReview: number;
        }
      >,
    );

    let processedCount = 0;

    for (const [memberId, metrics] of Object.entries(memberMetrics)) {
      const completionRate =
        metrics.total > 0 ? (metrics.completed / metrics.total) * 100 : 0;

      const cacheKey = CacheService.generateKey(
        'member-performance',
        memberId,
        projectId || 'all',
      );
      await this.cacheService.set(
        cacheKey,
        {
          memberId,
          projectId: projectId || 'all',
          ...metrics,
          completionRate,
          calculatedAt: new Date().toISOString(),
        },
        1800, // Cache for 30 minutes
      );
      processedCount++;
    }

    return processedCount;
  }

  /**
   * Generate project summary report
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  private async generateProjectSummaryReport(
    projectId?: string,
    dateRange?: { startDate: Date; endDate: Date },
  ): Promise<unknown> {
    // Implementation would generate comprehensive project summary
    // Including tasks, members, activities, metrics, etc.
    return {
      type: 'project-summary',
      projectId,
      dateRange,
      generatedAt: new Date().toISOString(),
      // Additional report data would be calculated here
    };
  }

  /**
   * Generate user activity report
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  private async generateUserActivityReport(
    userId: string,
    dateRange: { startDate: Date; endDate: Date },
  ): Promise<unknown> {
    // Implementation would generate user activity report
    return {
      type: 'user-activity',
      userId,
      dateRange,
      generatedAt: new Date().toISOString(),
      // Additional report data would be calculated here
    };
  }

  /**
   * Generate task analytics report
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  private async generateTaskAnalyticsReport(
    projectId?: string,
    dateRange?: { startDate: Date; endDate: Date },
  ): Promise<unknown> {
    // Implementation would generate task analytics
    return {
      type: 'task-analytics',
      projectId,
      dateRange,
      generatedAt: new Date().toISOString(),
      // Additional report data would be calculated here
    };
  }
}
