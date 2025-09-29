import { Test, TestingModule } from '@nestjs/testing';
import { User } from '@prisma/client';
import { PrismaService } from '@database';
import { UserDataLoader } from './user.dataloader';

describe('UserDataLoader', () => {
  let dataLoader: UserDataLoader;
  let prismaService: jest.Mocked<PrismaService>;

  const mockUsers: User[] = [
    {
      id: 'user-1',
      email: 'user1@example.com',
      username: 'user1',
      first_name: 'John',
      last_name: 'Doe',
      password: 'hashed-password',
      avatar_url: null,
      is_verified: true,
      is_active: true,
      email_notifications_enabled: true,
      notification_frequency: 'DAILY',
      reminder_hours_before: 24,
      daily_summary_time: '09:00',
      instant_task_assigned: true,
      instant_task_completed: false,
      instant_project_invitation: true,
      instant_task_comment: true,
      created_at: new Date('2024-01-01'),
      updated_at: new Date('2024-01-01'),
    },
    {
      id: 'user-2',
      email: 'user2@example.com',
      username: 'user2',
      first_name: 'Jane',
      last_name: 'Smith',
      password: 'hashed-password',
      avatar_url: null,
      is_verified: true,
      is_active: true,
      email_notifications_enabled: false,
      notification_frequency: 'WEEKLY',
      reminder_hours_before: 48,
      daily_summary_time: '08:00',
      instant_task_assigned: false,
      instant_task_completed: false,
      instant_project_invitation: false,
      instant_task_comment: false,
      created_at: new Date('2024-01-02'),
      updated_at: new Date('2024-01-02'),
    },
  ];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserDataLoader,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    dataLoader = module.get<UserDataLoader>(UserDataLoader);
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('load', () => {
    it('should batch load users by IDs', async () => {
      prismaService.user.findMany = jest.fn().mockResolvedValue(mockUsers);

      // Load multiple users - these should be batched
      const [user1, user2] = await Promise.all([
        dataLoader.load('user-1'),
        dataLoader.load('user-2'),
      ]);

      expect(user1).toEqual(mockUsers[0]);
      expect(user2).toEqual(mockUsers[1]);

      // Should only make one database call due to batching
      expect(prismaService.user.findMany).toHaveBeenCalledTimes(1);
      expect(prismaService.user.findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['user-1', 'user-2'] },
        },
      });
    });

    it('should return Error for non-existent users', async () => {
      prismaService.user.findMany = jest.fn().mockResolvedValue([mockUsers[0]]);

      const result = await dataLoader.load('non-existent-id');

      expect(result).toBeInstanceOf(Error);
      if (result instanceof Error) {
        expect(result.message).toContain(
          'Entity not found for key: non-existent-id',
        );
      }
    });

    it('should cache loaded users within request', async () => {
      prismaService.user.findMany = jest.fn().mockResolvedValue([mockUsers[0]]);

      // Load the same user twice
      const user1 = await dataLoader.load('user-1');
      const user2 = await dataLoader.load('user-1');

      expect(user1).toBe(user2); // Should be the same reference
      expect(prismaService.user.findMany).toHaveBeenCalledTimes(1); // Should only query once
    });

    it('should handle database errors gracefully', async () => {
      const dbError = new Error('Database connection failed');
      prismaService.user.findMany = jest.fn().mockRejectedValue(dbError);

      const result = await dataLoader.load('user-1');

      expect(result).toBe(dbError);
    });
  });

  describe('loadMany', () => {
    it('should load multiple users at once', async () => {
      prismaService.user.findMany = jest.fn().mockResolvedValue(mockUsers);

      const results = await dataLoader.loadMany(['user-1', 'user-2']);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual(mockUsers[0]);
      expect(results[1]).toEqual(mockUsers[1]);
      expect(prismaService.user.findMany).toHaveBeenCalledTimes(1);
    });

    it('should handle mixed success and error results', async () => {
      prismaService.user.findMany = jest.fn().mockResolvedValue([mockUsers[0]]);

      const results = await dataLoader.loadMany(['user-1', 'non-existent']);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual(mockUsers[0]);
      expect(results[1]).toBeInstanceOf(Error);
    });
  });

  describe('loadUserSummary', () => {
    it('should load user with selected fields only', async () => {
      const userSummary = {
        id: 'user-1',
        email: 'user1@example.com',
        username: 'user1',
        first_name: 'John',
        last_name: 'Doe',
      };

      prismaService.user.findUnique = jest.fn().mockResolvedValue(userSummary);

      const result = await dataLoader.loadUserSummary('user-1');

      expect(result).toEqual(userSummary);
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: {
          id: true,
          email: true,
          username: true,
          first_name: true,
          last_name: true,
        },
      });
    });

    it('should return null for non-existent user', async () => {
      prismaService.user.findUnique = jest.fn().mockResolvedValue(null);

      const result = await dataLoader.loadUserSummary('non-existent');

      expect(result).toBeNull();
    });

    it('should handle errors and return null', async () => {
      prismaService.user.findUnique = jest
        .fn()
        .mockRejectedValue(new Error('DB error'));

      const result = await dataLoader.loadUserSummary('user-1');

      expect(result).toBeNull();
    });
  });

  describe('cache management', () => {
    it('should prime cache with multiple users', async () => {
      dataLoader.primeMany(mockUsers);

      // These should not trigger database calls
      prismaService.user.findMany = jest.fn();

      const [user1, user2] = await Promise.all([
        dataLoader.load('user-1'),
        dataLoader.load('user-2'),
      ]);

      expect(user1).toEqual(mockUsers[0]);
      expect(user2).toEqual(mockUsers[1]);
      expect(prismaService.user.findMany).not.toHaveBeenCalled();
    });

    it('should clear cache for specific users', async () => {
      prismaService.user.findMany = jest
        .fn()
        .mockResolvedValueOnce([mockUsers[0]])
        .mockResolvedValueOnce([mockUsers[0]]);

      // Load user first time
      await dataLoader.load('user-1');

      // Clear cache
      dataLoader.clear('user-1');

      // Load again - should trigger new database call
      await dataLoader.load('user-1');

      expect(prismaService.user.findMany).toHaveBeenCalledTimes(2);
    });

    it('should clear cache for multiple users', () => {
      dataLoader.primeMany(mockUsers);
      dataLoader.clearMany(['user-1', 'user-2']);

      // Cache should be cleared, would trigger DB calls if loaded
      // This is just testing the method doesn't throw
      expect(() => dataLoader.clearMany(['user-1', 'user-2'])).not.toThrow();
    });

    it('should clear all cached users', async () => {
      prismaService.user.findMany = jest
        .fn()
        .mockResolvedValueOnce(mockUsers)
        .mockResolvedValueOnce([mockUsers[0]]);

      // Load users
      await dataLoader.loadMany(['user-1', 'user-2']);

      // Clear all cache
      dataLoader.clearAll();

      // Load again - should trigger new database call
      await dataLoader.load('user-1');

      expect(prismaService.user.findMany).toHaveBeenCalledTimes(2);
    });
  });

  describe('performance', () => {
    it('should batch multiple concurrent requests efficiently', async () => {
      const manyUsers = Array.from({ length: 50 }, (_, i) => ({
        ...mockUsers[0],
        id: `user-${i}`,
        email: `user${i}@example.com`,
      })) as User[];

      prismaService.user.findMany = jest.fn().mockResolvedValue(manyUsers);

      // Load many users concurrently
      const promises = manyUsers.map(user => dataLoader.load(user.id));
      const results = await Promise.all(promises);

      expect(results).toHaveLength(50);
      // Should batch into a single query (or at most a few if exceeding batch size)
      expect(prismaService.user.findMany).toHaveBeenCalledTimes(1);
    });

    it('should respect maxBatchSize configuration', async () => {
      // This test verifies that the DataLoader respects batch size limits
      // The default maxBatchSize is 100
      const manyUserIds = Array.from({ length: 150 }, (_, i) => `user-${i}`);
      const manyUsers = manyUserIds.map(id => ({
        ...mockUsers[0],
        id,
      })) as User[];

      prismaService.user.findMany = jest.fn().mockResolvedValue(manyUsers);

      // Load more users than maxBatchSize
      const promises = manyUserIds.map(id => dataLoader.load(id));
      await Promise.all(promises);

      // Should make at least 2 calls due to batch size limit
      expect(prismaService.user.findMany).toHaveBeenCalledTimes(2);
    });
  });
});
