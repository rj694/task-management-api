import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bull';

import { ActivityCleanupProcessor } from './activity-cleanup.processor';
import { PrismaService } from '@database';
import type {
  ActivityCleanupJobData,
  SessionCleanupJobData,
} from '../interfaces';

describe('ActivityCleanupProcessor', () => {
  let processor: ActivityCleanupProcessor;
  let prismaService: jest.Mocked<PrismaService>;

  const mockLogger = {
    log: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityCleanupProcessor,
        {
          provide: PrismaService,
          useValue: {
            activity: {
              findMany: jest.fn(),
              deleteMany: jest.fn(),
            },
            refreshToken: {
              findMany: jest.fn(),
              deleteMany: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    processor = module.get<ActivityCleanupProcessor>(ActivityCleanupProcessor);
    prismaService = module.get(PrismaService);

    // Mock the logger by replacing the instance property
    Object.defineProperty(processor, 'logger', {
      value: mockLogger,
      writable: true,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('processActivityCleanup', () => {
    const mockJobData: ActivityCleanupJobData = {
      timestamp: new Date(),
      retentionDays: 30,
      batchSize: 100,
      activityTypes: ['TASK_CREATED', 'TASK_UPDATED'],
    };

    it('should process activity cleanup successfully in batches', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ActivityCleanupJobData>;

      // Mock first batch of activities to delete
      const firstBatch = Array.from({ length: 100 }, (_, i) => ({
        id: `activity-${i}`,
        type: 'TASK_CREATED' as const,
        description: 'Test activity',
        created_at: new Date(),
        user_id: 'user-id',
        project_id: null,
        task_id: null,
        metadata: null,
      }));

      // Mock second batch (smaller, indicating end)
      const secondBatch = Array.from({ length: 50 }, (_, i) => ({
        id: `activity-${i + 100}`,
        type: 'TASK_UPDATED' as const,
        description: 'Test activity',
        created_at: new Date(),
        user_id: 'user-id',
        project_id: null,
        task_id: null,
        metadata: null,
      }));

      // Setup the findMany mock to return batches
      (prismaService.activity.findMany as jest.Mock)
        .mockResolvedValueOnce(firstBatch)
        .mockResolvedValueOnce(secondBatch);

      // Setup deleteMany to return count
      (prismaService.activity.deleteMany as jest.Mock)
        .mockResolvedValueOnce({ count: 100 })
        .mockResolvedValueOnce({ count: 50 });

      const result = await processor.processActivityCleanup(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(150);
      expect(result.message).toBe('Successfully deleted 150 old activities');

      expect(
        jest.mocked(prismaService.activity.findMany),
      ).toHaveBeenCalledTimes(2);
      expect(
        jest.mocked(prismaService.activity.deleteMany),
      ).toHaveBeenCalledTimes(2);
      expect(mockLogger.log).toHaveBeenCalledWith(
        'Starting activity cleanup: retention=30 days, batch=100',
      );
    });

    it('should handle activity type filters', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ActivityCleanupJobData>;

      (prismaService.activity.findMany as jest.Mock).mockResolvedValue([]);

      await processor.processActivityCleanup(mockJob);

      const expectedWhereClause = {
        created_at: {
          lt: expect.any(Date),
        },
        type: {
          in: ['TASK_CREATED', 'TASK_UPDATED'],
        },
      };

      expect(jest.mocked(prismaService.activity.findMany)).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining(expectedWhereClause),
          select: { id: true },
          take: 100,
          orderBy: { created_at: new Date('asc') },
        }),
      );
    });

    it('should handle cleanup without activity type filters', async () => {
      const jobDataWithoutTypes: ActivityCleanupJobData = {
        timestamp: new Date(),
        retentionDays: 30,
        batchSize: 100,
      };

      const mockJob = {
        data: jobDataWithoutTypes,
      } as Job<ActivityCleanupJobData>;

      (prismaService.activity.findMany as jest.Mock).mockResolvedValue([]);

      await processor.processActivityCleanup(mockJob);

      const expectedWhereClause = {
        created_at: {
          lt: expect.any(Date),
        },
      };

      // Should not include type filter
      expect(jest.mocked(prismaService.activity.findMany)).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining(expectedWhereClause),
        }),
      );
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ActivityCleanupJobData>;

      (prismaService.activity.findMany as jest.Mock).mockRejectedValue(
        new Error('Database connection error'),
      );

      const result = await processor.processActivityCleanup(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection error');
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should add delays between batches', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<ActivityCleanupJobData>;

      const firstBatch = Array.from({ length: 100 }, (_, i) => ({
        id: `activity-${i}`,
        type: 'TASK_CREATED' as const,
        description: 'Test activity',
        created_at: new Date(),
        user_id: 'user-id',
        project_id: null,
        task_id: null,
        metadata: null,
      }));

      (prismaService.activity.findMany as jest.Mock)
        .mockResolvedValueOnce(firstBatch)
        .mockResolvedValueOnce([]);

      (prismaService.activity.deleteMany as jest.Mock).mockResolvedValueOnce({
        count: 100,
      });

      // Spy on setTimeout to verify delay
      const setTimeoutSpy = jest
        .spyOn(global, 'setTimeout')
        .mockImplementation((callback: () => void) => {
          // Execute callback immediately for test
          callback();
          return {} as unknown as NodeJS.Timeout;
        });

      await processor.processActivityCleanup(mockJob);

      // Should call setTimeout for delay between batches
      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 100);
      setTimeoutSpy.mockRestore();
    });
  });

  describe('processSessionCleanup', () => {
    const mockJobData: SessionCleanupJobData = {
      timestamp: new Date(),
      batchSize: 50,
    };

    it('should process session cleanup successfully in batches', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<SessionCleanupJobData>;

      const firstBatch = Array.from({ length: 50 }, (_, i) => ({
        id: `token-${i}`,
        token: `token-value-${i}`,
        user_id: 'user-id',
        expires_at: new Date(),
        created_at: new Date(),
      }));

      const secondBatch = Array.from({ length: 25 }, (_, i) => ({
        id: `token-${i + 50}`,
        token: `token-value-${i + 50}`,
        user_id: 'user-id',
        expires_at: new Date(),
        created_at: new Date(),
      }));

      (prismaService.refreshToken.findMany as jest.Mock)
        .mockResolvedValueOnce(firstBatch)
        .mockResolvedValueOnce(secondBatch);

      (prismaService.refreshToken.deleteMany as jest.Mock)
        .mockResolvedValueOnce({ count: 50 })
        .mockResolvedValueOnce({ count: 25 });

      const result = await processor.processSessionCleanup(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(75);
      expect(result.message).toBe(
        'Successfully deleted 75 expired refresh tokens',
      );

      expect(
        jest.mocked(prismaService.refreshToken.findMany),
      ).toHaveBeenCalledTimes(2);
      expect(
        jest.mocked(prismaService.refreshToken.deleteMany),
      ).toHaveBeenCalledTimes(2);
    });

    it('should query expired tokens correctly', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<SessionCleanupJobData>;

      (prismaService.refreshToken.findMany as jest.Mock).mockResolvedValue([]);

      await processor.processSessionCleanup(mockJob);

      expect(
        jest.mocked(prismaService.refreshToken.findMany),
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            expires_at: {
              lt: expect.any(Date),
            },
          },
          select: { id: true },
          take: 50,
          orderBy: { expires_at: 'asc' },
        }),
      );
    });

    it('should handle no expired tokens', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<SessionCleanupJobData>;

      (prismaService.refreshToken.findMany as jest.Mock).mockResolvedValue([]);

      const result = await processor.processSessionCleanup(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(0);
      expect(result.message).toBe(
        'Successfully deleted 0 expired refresh tokens',
      );
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<SessionCleanupJobData>;

      (prismaService.refreshToken.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      const result = await processor.processSessionCleanup(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
});
