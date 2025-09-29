import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bull';

import { ProjectStatisticsProcessor } from './project-statistics.processor';
import { PrismaService } from '@database';
import { CacheService } from '@common/services';
import type {
  ProjectMetricsJobData,
  ReportGenerationJobData,
} from '../interfaces';

describe('ProjectStatisticsProcessor', () => {
  let processor: ProjectStatisticsProcessor;
  let prismaService: jest.Mocked<PrismaService>;
  let cacheService: jest.Mocked<CacheService>;

  const mockLogger = {
    log: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectStatisticsProcessor,
        {
          provide: PrismaService,
          useValue: {
            project: {
              findMany: jest.fn(),
            },
            activity: {
              groupBy: jest.fn(),
            },
            task: {
              groupBy: jest.fn(),
            },
          },
        },
        {
          provide: CacheService,
          useValue: {
            set: jest.fn(),
            generateKey: jest.fn(),
          },
        },
      ],
    }).compile();

    processor = module.get<ProjectStatisticsProcessor>(
      ProjectStatisticsProcessor,
    );
    prismaService = module.get(PrismaService);
    cacheService = module.get(CacheService);

    // Mock the logger by replacing the instance property
    Object.defineProperty(processor, 'logger', {
      value: mockLogger,
      writable: true,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('processProjectMetrics', () => {
    const mockJobData: ProjectMetricsJobData = {
      timestamp: new Date(),
      projectId: 'project-123',
      userId: 'user-123',
      metricsType: 'completion-rate',
    };

    it('should calculate completion rates for specific project', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ProjectMetricsJobData>;

      const mockProjects = [
        {
          id: 'project-123',
          name: 'Test Project',
          description: null,
          is_archived: false,
          owner_id: 'user-123',
          created_at: new Date(),
          updated_at: new Date(),
          _count: { tasks: 10 },
          tasks: Array(7).fill({
            id: 'task-id',
            title: 'Task',
            description: null,
            status: 'COMPLETED',
            priority: 'MEDIUM',
            due_date: null,
            position: 0,
            is_archived: false,
            project_id: 'project-123',
            assignee_id: null,
            created_by_id: 'user-123',
            created_at: new Date(),
            updated_at: new Date(),
          }),
        },
      ];

      (
        jest.mocked(prismaService).project.findMany as jest.Mock
      ).mockResolvedValue(mockProjects);

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processProjectMetrics(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(1);
      expect(result.message).toBe(
        'Successfully calculated completion-rate metrics',
      );

      // Verify cache was set with correct data
      expect(cacheService.set as unknown as jest.Mock).toHaveBeenCalledWith(
        expect.any(String) as string,
        expect.objectContaining({
          projectId: 'project-123',
          totalTasks: 10,
          completedTasks: 7,
          completionRate: 70,
          calculatedAt: expect.any(String) as string,
        }),
        1800, // 30 minutes TTL
      );
    });

    it('should calculate metrics for all projects when no projectId specified', async () => {
      const allProjectsJobData: ProjectMetricsJobData = {
        timestamp: new Date(),
        metricsType: 'all',
      };

      const mockJob = {
        data: allProjectsJobData,
      } as Job<ProjectMetricsJobData>;

      const mockProjects = [
        {
          id: 'project-1',
          name: 'Project 1',
          description: null,
          is_archived: false,
          owner_id: 'user-123',
          created_at: new Date(),
          updated_at: new Date(),
          _count: { tasks: 5 },
          tasks: Array(3).fill({
            id: 'task-id',
            title: 'Task',
            description: null,
            status: 'COMPLETED',
            priority: 'MEDIUM',
            due_date: null,
            position: 0,
            is_archived: false,
            project_id: 'project-1',
            assignee_id: null,
            created_by_id: 'user-123',
            created_at: new Date(),
            updated_at: new Date(),
          }),
        },
        {
          id: 'project-2',
          name: 'Project 2',
          description: null,
          is_archived: false,
          owner_id: 'user-123',
          created_at: new Date(),
          updated_at: new Date(),
          _count: { tasks: 8 },
          tasks: Array(8).fill({
            id: 'task-id',
            title: 'Task',
            description: null,
            status: 'COMPLETED',
            priority: 'MEDIUM',
            due_date: null,
            position: 0,
            is_archived: false,
            project_id: 'project-2',
            assignee_id: null,
            created_by_id: 'user-123',
            created_at: new Date(),
            updated_at: new Date(),
          }),
        },
      ];

      (
        jest.mocked(prismaService).project.findMany as jest.Mock
      ).mockResolvedValue(mockProjects);

      (
        jest.mocked(prismaService).activity.groupBy as jest.Mock
      ).mockResolvedValue([]);

      (jest.mocked(prismaService).task.groupBy as jest.Mock).mockResolvedValue(
        [],
      );

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processProjectMetrics(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(2);

      // Verify multiple cache sets were called
      expect(cacheService.set as unknown as jest.Mock).toHaveBeenCalledTimes(2);
    });

    it('should calculate member performance metrics', async () => {
      const memberPerformanceJobData: ProjectMetricsJobData = {
        timestamp: new Date(),
        projectId: 'project-123',
        userId: 'user-123',
        metricsType: 'member-performance',
      };

      const mockJob = {
        data: memberPerformanceJobData,
      } as Job<ProjectMetricsJobData>;

      const mockTasksByMember = [
        {
          assignee_id: 'user-1',
          status: 'COMPLETED',
          _count: { id: 3 },
        },
        {
          assignee_id: 'user-1',
          status: 'IN_PROGRESS',
          _count: { id: 2 },
        },
        {
          assignee_id: 'user-2',
          status: 'TODO',
          _count: { id: 1 },
        },
      ];

      (jest.mocked(prismaService).task.groupBy as jest.Mock).mockResolvedValue(
        mockTasksByMember,
      );

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processProjectMetrics(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(2); // 2 unique members

      // Verify cache was called for each member
      expect(cacheService.set as unknown as jest.Mock).toHaveBeenCalledTimes(2);
      expect(cacheService.set as unknown as jest.Mock).toHaveBeenCalledWith(
        expect.any(String) as string,
        expect.objectContaining({
          memberId: 'user-1',
          projectId: 'project-123',
          total: 5,
          completed: 3,
          inProgress: 2,
          todo: 0,
          inReview: 0,
          completionRate: 60,
        }),
        1800,
      );
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ProjectMetricsJobData>;

      (prismaService.project.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      const result = await processor.processProjectMetrics(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });

  describe('processReportGeneration', () => {
    const mockJobData: ReportGenerationJobData = {
      timestamp: new Date(),
      userId: 'user-123',
      reportType: 'project-summary',
      projectId: 'project-123',
      dateRange: {
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-01-31'),
      },
      format: 'pdf',
    };

    it('should generate project summary report', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ReportGenerationJobData>;

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processReportGeneration(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe(
        'Successfully generated project-summary report',
      );

      expect(cacheService.set as unknown as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('report:project-summary:user-123') as string,
        expect.objectContaining({
          type: 'project-summary',
          projectId: 'project-123',
          dateRange: mockJobData.dateRange,
          generatedAt: expect.any(String) as string,
        }),
        3600, // 1 hour TTL
      );
    });

    it('should generate user activity report', async () => {
      const userActivityJobData: ReportGenerationJobData = {
        timestamp: new Date(),
        userId: 'user-123',
        reportType: 'user-activity',
        dateRange: {
          startDate: new Date('2024-01-01'),
          endDate: new Date('2024-01-31'),
        },
        format: 'csv',
      };

      const mockJob = {
        data: userActivityJobData,
      } as Job<ReportGenerationJobData>;

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processReportGeneration(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe(
        'Successfully generated user-activity report',
      );
    });

    it('should generate task analytics report', async () => {
      const taskAnalyticsJobData: ReportGenerationJobData = {
        timestamp: new Date(),
        userId: 'user-123',
        reportType: 'task-analytics',
        projectId: 'project-123',
        dateRange: {
          startDate: new Date('2024-01-01'),
          endDate: new Date('2024-01-31'),
        },
        format: 'excel',
      };

      const mockJob = {
        data: taskAnalyticsJobData,
      } as Job<ReportGenerationJobData>;

      (jest.mocked(cacheService).set as jest.Mock).mockResolvedValue(undefined);

      const result = await processor.processReportGeneration(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe(
        'Successfully generated task-analytics report',
      );
    });

    it('should handle unknown report types', async () => {
      const unknownReportJobData: ReportGenerationJobData = {
        timestamp: new Date(),
        userId: 'user-123',
        reportType: 'unknown-type' as any,
        dateRange: {
          startDate: new Date('2024-01-01'),
          endDate: new Date('2024-01-31'),
        },
        format: 'pdf',
      };

      const mockJob = {
        data: unknownReportJobData,
      } as Job<ReportGenerationJobData>;

      const result = await processor.processReportGeneration(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown report type');
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ReportGenerationJobData>;

      (jest.mocked(cacheService).set as jest.Mock).mockRejectedValue(
        new Error('Cache error'),
      );

      const result = await processor.processReportGeneration(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Cache error');
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
});
