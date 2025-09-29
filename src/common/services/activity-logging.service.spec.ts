import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import type { Activity, ActivityType } from '@prisma/client';

import { ActivityLoggingService } from './activity-logging.service';
import { PrismaService } from '@database';
import type {
  ActivityLogData,
  BatchActivityLogData,
  ActivityFilter,
} from '../interfaces/activity-logging.interface';
import {
  createMockPrismaService,
  createMockActivity,
  createMockUser,
  type MockPrismaService,
} from '@test/prisma-mock.factory';

describe('ActivityLoggingService', () => {
  let service: ActivityLoggingService;
  let prismaService: MockPrismaService;

  const mockActivity: Activity = createMockActivity({
    type: 'USER_LOGIN' as ActivityType,
    description: 'User logged in',
    metadata: { requestId: 'req-123' },
    user_id: '550e8400-e29b-41d4-a716-446655440001',
  });

  const mockActivityWithRelations = {
    ...mockActivity,
    user: {
      id: '550e8400-e29b-41d4-a716-446655440001',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
    },
    project: null,
    task: null,
  };

  beforeEach(async () => {
    const mockPrismaServiceInstance = createMockPrismaService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityLoggingService,
        {
          provide: PrismaService,
          useValue: mockPrismaServiceInstance,
        },
      ],
    }).compile();

    service = module.get<ActivityLoggingService>(ActivityLoggingService);
    prismaService = module.get(PrismaService);

    // Mock Logger methods to avoid console output during tests
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('logActivity', () => {
    it('should log a single activity successfully', async () => {
      const activityData: ActivityLogData = {
        type: 'USER_LOGIN',
        description: 'User logged in',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        requestId: 'req-123',
      };

      prismaService.activity.create.mockResolvedValue(mockActivity);

      const result = await service.logActivity(activityData);

      const { create: activityCreate } = prismaService.activity;
      expect(activityCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'USER_LOGIN',
          description: 'User logged in',
          user: { connect: { id: activityData.userId } },
          project: undefined,
          task: undefined,
          metadata: expect.objectContaining({
            requestId: 'req-123',
            loggedAt: expect.any(String),
          }),
        }),
      });
      expect(result).toEqual(mockActivity);
    });

    it('should log activity with project and task IDs', async () => {
      const activityData: ActivityLogData = {
        type: 'TASK_CREATED',
        description: 'Task created',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        taskId: '550e8400-e29b-41d4-a716-446655440003',
      };

      prismaService.activity.create.mockResolvedValue(mockActivity);

      await service.logActivity(activityData);

      expect(prismaService.activity.create as jest.Mock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          project: { connect: { id: activityData.projectId } },
          task: { connect: { id: activityData.taskId } },
        }),
      });
    });

    it('should log activity with metadata including IP address and user agent', async () => {
      const activityData: ActivityLogData = {
        type: 'USER_LOGIN',
        description: 'User logged in',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0',
        metadata: { customField: 'value' },
      };

      prismaService.activity.create.mockResolvedValue(mockActivity);

      await service.logActivity(activityData);

      const { create: activityCreate } = prismaService.activity;
      expect(activityCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          metadata: expect.objectContaining({
            ipAddress: '192.168.1.1',
            userAgent: 'Mozilla/5.0',
            customField: 'value',
            loggedAt: expect.any(String),
          }),
        }),
      });
    });

    it('should handle database errors during activity logging', async () => {
      const activityData: ActivityLogData = {
        type: 'USER_LOGIN',
        description: 'User logged in',
        userId: '550e8400-e29b-41d4-a716-446655440001',
      };

      const error = new Error('Database connection failed');
      prismaService.activity.create.mockRejectedValue(error);

      await expect(service.logActivity(activityData)).rejects.toThrow(error);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to log activity',
        expect.objectContaining({
          error: 'Database connection failed',
          data: activityData,
        }),
      );
    });
  });

  describe('logActivitiesBatch', () => {
    it('should log multiple activities in batch successfully', async () => {
      const batchData: BatchActivityLogData = {
        activities: [
          {
            type: 'TASK_CREATED',
            description: 'Task 1 created',
            projectId: '550e8400-e29b-41d4-a716-446655440002',
          },
          {
            type: 'TASK_CREATED',
            description: 'Task 2 created',
            projectId: '550e8400-e29b-41d4-a716-446655440002',
          },
        ],
        userId: '550e8400-e29b-41d4-a716-446655440001',
        requestId: 'req-batch-123',
      };

      const mockActivities = [
        mockActivity,
        { ...mockActivity, id: 'activity-2' },
      ];
      prismaService.$transaction.mockResolvedValue(mockActivities);

      const result = await service.logActivitiesBatch(batchData);

      expect(prismaService.$transaction).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockActivities);
    });

    it('should return empty array for empty batch', async () => {
      const batchData: BatchActivityLogData = {
        activities: [],
        userId: '550e8400-e29b-41d4-a716-446655440001',
      };

      const result = await service.logActivitiesBatch(batchData);

      expect(result).toEqual([]);
      expect(prismaService.$transaction).not.toHaveBeenCalled();
    });

    it('should throw error for batch size exceeding limit', async () => {
      const activities = Array.from({ length: 101 }, (_, i) => ({
        type: 'TASK_CREATED' as ActivityType,
        description: `Task ${i + 1} created`,
      }));

      const batchData: BatchActivityLogData = {
        activities,
        userId: '550e8400-e29b-41d4-a716-446655440001',
      };

      await expect(service.logActivitiesBatch(batchData)).rejects.toThrow(
        'Batch size cannot exceed 100 activities',
      );
    });

    it('should handle transaction errors during batch logging', async () => {
      const batchData: BatchActivityLogData = {
        activities: [
          {
            type: 'TASK_CREATED',
            description: 'Task created',
          },
        ],
        userId: '550e8400-e29b-41d4-a716-446655440001',
      };

      const error = new Error('Transaction failed');
      prismaService.$transaction.mockRejectedValue(error);

      await expect(service.logActivitiesBatch(batchData)).rejects.toThrow(
        error,
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to log activities batch',
        expect.objectContaining({
          error: 'Transaction failed',
          batchSize: 1,
          userId: batchData.userId,
        }),
      );
    });
  });

  describe('getActivities', () => {
    it('should get activities with default pagination', async () => {
      const filter: ActivityFilter = {};

      prismaService.activity.count.mockResolvedValue(100);
      prismaService.activity.findMany.mockResolvedValue([
        mockActivityWithRelations,
      ]);

      const result = await service.getActivities(filter);

      expect(prismaService.activity.count as jest.Mock).toHaveBeenCalledWith({
        where: {},
      });
      expect(prismaService.activity.findMany as jest.Mock).toHaveBeenCalledWith(
        {
          where: {},
          include: expect.objectContaining({
            user: { select: expect.any(Object) },
            project: { select: expect.any(Object) },
            task: { select: expect.any(Object) },
          }),
          orderBy: { created_at: new Date('desc') },
          take: 51, // limit + 1
          skip: 0,
        },
      );
      expect(result).toEqual({
        activities: expect.any(Array),
        total: 100,
        hasMore: false,
        nextOffset: undefined,
      });
    });

    it('should get activities with custom filters', async () => {
      const filter: ActivityFilter = {
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        taskId: '550e8400-e29b-41d4-a716-446655440003',
        types: ['TASK_CREATED', 'TASK_UPDATED'],
        startDate: new Date('2023-01-01'),
        endDate: new Date('2023-12-31'),
        search: 'task',
        limit: 10,
        offset: 20,
      };

      prismaService.activity.count.mockResolvedValue(25);
      prismaService.activity.findMany.mockResolvedValue([
        mockActivityWithRelations,
      ]);

      await service.getActivities(filter);

      expect(prismaService.activity.findMany as jest.Mock).toHaveBeenCalledWith(
        {
          where: {
            user_id: filter.userId,
            project_id: filter.projectId,
            task_id: filter.taskId,
            type: { in: filter.types },
            created_at: {
              gte: filter.startDate,
              lte: filter.endDate,
            },
            description: {
              contains: filter.search,
              mode: 'insensitive',
            },
          },
          include: expect.any(Object),
          orderBy: { created_at: new Date('desc') },
          take: 11, // limit + 1
          skip: 20,
        },
      );
    });

    it('should handle pagination with hasMore true', async () => {
      const filter: ActivityFilter = { limit: 2 };

      const mockActivitiesWithMore = [
        mockActivityWithRelations,
        { ...mockActivityWithRelations, id: 'activity-2' },
        { ...mockActivityWithRelations, id: 'activity-3' }, // Extra one
      ];

      prismaService.activity.count.mockResolvedValue(10);
      prismaService.activity.findMany.mockResolvedValue(mockActivitiesWithMore);

      const result = await service.getActivities(filter);

      expect(result.hasMore).toBe(true);
      expect(result.nextOffset).toBe(2);
      expect(result.activities).toHaveLength(2);
    });

    it('should handle database errors during activity retrieval', async () => {
      const filter: ActivityFilter = {};
      const error = new Error('Database query failed');

      prismaService.activity.count.mockRejectedValue(error);

      await expect(service.getActivities(filter)).rejects.toThrow(error);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to get activities',
        expect.objectContaining({
          error: 'Database query failed',
          filter,
        }),
      );
    });
  });

  describe('getActivityStats', () => {
    it('should get comprehensive activity statistics', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440002';
      const startDate = new Date('2023-01-01');
      const endDate = new Date('2023-12-31');

      prismaService.activity.count.mockResolvedValue(150);
      prismaService.activity.groupBy
        .mockResolvedValueOnce([
          { type: 'TASK_CREATED' as ActivityType, _count: { type: 25 } } as any,
          { type: 'TASK_UPDATED' as ActivityType, _count: { type: 75 } } as any,
        ])
        .mockResolvedValueOnce([
          { user_id: 'user-1', _count: { user_id: 50 } } as any,
          { user_id: 'user-2', _count: { user_id: 30 } } as any,
        ]);

      prismaService.user.findMany.mockResolvedValue([
        createMockUser({
          id: 'user-1',
          email: 'user1@example.com',
          first_name: 'User',
          last_name: 'One',
        }),
        createMockUser({
          id: 'user-2',
          email: 'user2@example.com',
          first_name: null,
          last_name: null,
        }),
      ]);

      prismaService.$queryRaw.mockResolvedValue([
        { date: '2023-01-01', count: BigInt(10) },
        { date: '2023-01-02', count: BigInt(15) },
      ]);

      const result = await service.getActivityStats(
        projectId,
        startDate,
        endDate,
      );

      expect(result).toEqual({
        totalActivities: 150,
        activitiesByType: {
          TASK_CREATED: 25,
          TASK_UPDATED: 75,
        },
        mostActiveUsers: [
          {
            userId: 'user-1',
            userName: 'User One',
            activityCount: 50,
          },
          {
            userId: 'user-2',
            userName: 'user2@example.com',
            activityCount: 30,
          },
        ],
        activityTrend: [
          { date: '2023-01-01', count: 10 },
          { date: '2023-01-02', count: 15 },
        ],
      });
    });

    it('should get statistics without filters', async () => {
      prismaService.activity.count.mockResolvedValue(50);
      prismaService.activity.groupBy
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prismaService.user.findMany.mockResolvedValue([]);
      prismaService.$queryRaw.mockResolvedValue([]);

      const result = await service.getActivityStats();

      expect(prismaService.activity.count as jest.Mock).toHaveBeenCalledWith({
        where: {},
      });
      expect(result.totalActivities).toBe(50);
    });

    it('should handle database errors during statistics retrieval', async () => {
      const error = new Error('Statistics query failed');
      prismaService.activity.count.mockRejectedValue(error);

      await expect(service.getActivityStats()).rejects.toThrow(error);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to get activity statistics',
        expect.objectContaining({
          error: 'Statistics query failed',
        }),
      );
    });
  });

  describe('cleanupOldActivities', () => {
    it('should cleanup old activities with default retention', async () => {
      const mockResult = { count: 25 };
      prismaService.activity.deleteMany.mockResolvedValue(mockResult);

      const result = await service.cleanupOldActivities();

      expect(result).toBe(25);
      expect(
        prismaService.activity.deleteMany as jest.Mock,
      ).toHaveBeenCalledWith({
        where: {
          created_at: {
            lt: expect.any(Date),
          },
        },
      });
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Deleted 25 activities older than 90 days',
        expect.objectContaining({
          cutoffDate: expect.any(String),
          deletedCount: 25,
        }),
      );
    });

    it('should cleanup old activities with custom retention period', async () => {
      const mockResult = { count: 10 };
      prismaService.activity.deleteMany.mockResolvedValue(mockResult);

      const result = await service.cleanupOldActivities(30);

      expect(result).toBe(10);
      // Verify the cutoff date calculation
      const callArgs = prismaService.activity.deleteMany.mock.calls[0]?.[0];
      expect(callArgs).toBeDefined();
      const cutoffDate = callArgs?.where?.created_at?.lt;
      expect(cutoffDate).toBeDefined();
      const expectedCutoff = new Date();
      expectedCutoff.setDate(expectedCutoff.getDate() - 30);

      expect(
        Math.abs(cutoffDate.getTime() - expectedCutoff.getTime()),
      ).toBeLessThan(1000);
    });

    it('should handle database errors during cleanup', async () => {
      const error = new Error('Cleanup failed');
      prismaService.activity.deleteMany.mockRejectedValue(error);

      await expect(service.cleanupOldActivities()).rejects.toThrow(error);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to cleanup old activities',
        expect.objectContaining({
          error: 'Cleanup failed',
          retentionDays: 90,
        }),
      );
    });
  });

  describe('logActivityLegacy', () => {
    it('should log activity using legacy method', async () => {
      const logActivitySpy = jest.spyOn(service, 'logActivity');
      logActivitySpy.mockResolvedValue(mockActivity);

      const result = await service.logActivityLegacy(
        'USER_LOGIN',
        'User logged in',
        '550e8400-e29b-41d4-a716-446655440001',
        '550e8400-e29b-41d4-a716-446655440002',
        '550e8400-e29b-41d4-a716-446655440003',
        { customField: 'value' },
      );

      expect(logActivitySpy).toHaveBeenCalledWith({
        type: 'USER_LOGIN',
        description: 'User logged in',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        taskId: '550e8400-e29b-41d4-a716-446655440003',
        metadata: { customField: 'value' },
      });
      expect(result).toEqual(mockActivity);

      logActivitySpy.mockRestore();
    });
  });
});
