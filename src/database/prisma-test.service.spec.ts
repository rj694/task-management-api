import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { User, Project, ProjectMember } from '@prisma/client';
import * as argon2 from 'argon2';

import { PrismaTestService } from './prisma-test.service';

// Mock argon2 but not PrismaClient - we want the real service instance
jest.mock('argon2');

// Mock logger to avoid console output during tests
jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

describe('PrismaTestService', () => {
  let service: PrismaTestService;

  const mockUser1: Partial<User> = {
    id: 'user-1',
    email: 'seed_user1_test@example.com',
    username: 'seeduser1_test',
    first_name: 'Seed',
    last_name: 'User One',
    password: 'hashedPassword1',
    created_at: new Date(),
    updated_at: new Date(),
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
  };

  const mockUser2: Partial<User> = {
    id: 'user-2',
    email: 'seed_user2_test@example.com',
    username: 'seeduser2_test',
    first_name: 'Seed',
    last_name: 'User Two',
    password: 'hashedPassword2',
    created_at: new Date(),
    updated_at: new Date(),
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
  };

  const mockProject: Partial<Project> = {
    id: 'project-1',
    name: 'Seed Project test',
    description: 'A seeded project for testing',
    color: '#3b82f6',
    owner_id: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
    is_archived: false,
  };

  const mockProjectMember: Partial<ProjectMember> = {
    id: 'member-1',
    user_id: 'user-2',
    project_id: 'project-1',
    role: 'MEMBER',
    joined_at: new Date(),
  };

  beforeEach(async () => {
    // Reset all mocks
    jest.clearAllMocks();

    // Mock argon2
    jest
      .spyOn(argon2, 'hash')
      .mockResolvedValueOnce('hashedPassword1')
      .mockResolvedValueOnce('hashedPassword2');

    const module: TestingModule = await Test.createTestingModule({
      providers: [PrismaTestService],
    }).compile();

    service = module.get<PrismaTestService>(PrismaTestService);

    // Mock all Prisma operations on the service instance
    jest
      .spyOn(service.user, 'create')
      .mockResolvedValueOnce(mockUser1 as User)
      .mockResolvedValueOnce(mockUser2 as User);

    jest
      .spyOn(service.project, 'create')
      .mockResolvedValue(mockProject as Project);
    jest
      .spyOn(service.projectMember, 'create')
      .mockResolvedValue(mockProjectMember as ProjectMember);

    jest.spyOn(service.task, 'createMany').mockResolvedValue({ count: 2 });

    // Mock all deleteMany operations
    jest.spyOn(service.activity, 'deleteMany').mockResolvedValue({ count: 0 });
    jest.spyOn(service.taskTag, 'deleteMany').mockResolvedValue({ count: 0 });
    jest.spyOn(service.tag, 'deleteMany').mockResolvedValue({ count: 0 });
    jest
      .spyOn(service.taskComment, 'deleteMany')
      .mockResolvedValue({ count: 0 });
    jest.spyOn(service.task, 'deleteMany').mockResolvedValue({ count: 0 });
    jest
      .spyOn(service.projectMember, 'deleteMany')
      .mockResolvedValue({ count: 0 });
    jest.spyOn(service.project, 'deleteMany').mockResolvedValue({ count: 0 });
    jest
      .spyOn(service.refreshToken, 'deleteMany')
      .mockResolvedValue({ count: 0 });
    jest.spyOn(service.user, 'deleteMany').mockResolvedValue({ count: 0 });

    // Mock the $on method for error handling
    jest
      .spyOn(
        service as unknown as { $on: (event: string, cb: () => void) => void },
        '$on',
      )
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('constructor', () => {
    it('should create service with proper configuration', () => {
      expect(service).toBeDefined();
      expect(typeof service.cleanDatabase).toBe('function');
      expect(typeof service.seedTestData).toBe('function');
      expect(typeof service.resetTestDatabase).toBe('function');
    });

    it('should be properly configured', () => {
      // Just verify the service was instantiated and has the expected methods
      expect(service.$on).toBeDefined();
      expect(typeof service.$on).toBe('function');
    });
  });

  describe('cleanDatabase', () => {
    it('should successfully clean database in correct order', async () => {
      // Act
      await service.cleanDatabase();

      // Assert - verify deleteMany was called for each entity in the correct order
      expect(service.activity.deleteMany).toHaveBeenCalledWith({});
      expect(service.taskTag.deleteMany).toHaveBeenCalledWith({});
      expect(service.tag.deleteMany).toHaveBeenCalledWith({});
      expect(service.taskComment.deleteMany).toHaveBeenCalledWith({});
      expect(service.task.deleteMany).toHaveBeenCalledWith({});
      expect(service.projectMember.deleteMany).toHaveBeenCalledWith({});
      expect(service.project.deleteMany).toHaveBeenCalledWith({});
      expect(service.refreshToken.deleteMany).toHaveBeenCalledWith({});
      expect(service.user.deleteMany).toHaveBeenCalledWith({});

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Test database cleaned successfully',
      );
    });

    it('should retry cleanup on failure', async () => {
      // Arrange - make first attempt fail, second succeed
      (service.activity.deleteMany as jest.Mock)
        .mockRejectedValueOnce(new Error('Database error'))
        .mockResolvedValue({ count: 0 });

      // Act
      await service.cleanDatabase();

      // Assert - should have been called twice (initial + retry)
      expect(service.activity.deleteMany).toHaveBeenCalledTimes(2);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to clean test database',
        expect.any(Error),
      );
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Test database cleaned successfully on retry',
      );
    });

    it('should throw error if retry also fails', async () => {
      // Arrange - make both attempts fail
      const error = new Error('Persistent database error');
      (service.activity.deleteMany as jest.Mock).mockRejectedValue(error);

      // Act & Assert
      await expect(service.cleanDatabase()).rejects.toThrow(
        'Persistent database error',
      );

      expect(service.activity.deleteMany).toHaveBeenCalledTimes(2);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to clean test database after retry',
        error,
      );
    });
  });

  describe('seedTestData', () => {
    it('should successfully seed test data', async () => {
      // Act
      await service.seedTestData();

      // Assert - verify password hashing
      expect(argon2.hash).toHaveBeenCalledWith('TestPassword123!');
      expect(argon2.hash).toHaveBeenCalledWith('TestPassword456!');

      // Verify users creation
      expect(service.user.create).toHaveBeenCalledTimes(2);
      expect(service.user.create).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({
          email: expect.stringContaining('seed_user1_'),
          username: expect.stringContaining('seeduser1_'),
          first_name: 'Seed',
          last_name: 'User One',
          password: 'hashedPassword1',
          is_verified: true,
        }),
      });

      // Verify project creation
      expect(service.project.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: expect.stringContaining('Seed Project '),
          description: 'A seeded project for testing',
          color: '#3b82f6',
          owner_id: 'user-1',
        }),
      });

      // Verify project member creation
      expect(service.projectMember.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-2',
          project_id: 'project-1',
          role: 'MEMBER',
        },
      });

      // Verify tasks creation
      expect(service.task.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            title: expect.stringContaining('Seed Task 1 '),
            description: 'First seeded test task',
            status: 'TODO',
            priority: 'MEDIUM',
          }),
          expect.objectContaining({
            title: expect.stringContaining('Seed Task 2 '),
            description: 'Second seeded test task',
            status: 'IN_PROGRESS',
            priority: 'HIGH',
          }),
        ]),
      });

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Test data seeded successfully',
      );
    });

    it('should handle seeding errors', async () => {
      // Arrange - reset the mock and make it fail
      const error = new Error('Seeding failed');
      (service.user.create as jest.Mock).mockReset().mockRejectedValue(error);

      // Act & Assert
      await expect(service.seedTestData()).rejects.toThrow('Seeding failed');
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to seed test data',
        error,
      );
    });

    it('should generate unique identifiers', async () => {
      // Act
      await service.seedTestData();

      // Verify emails contain unique identifiers (don't test the specific format since crypto is not mocked)
      const firstUserCall = (service.user.create as jest.Mock).mock.calls[0][0];
      expect(firstUserCall.data.email).toMatch(/^seed_user1_.+@example\.com$/);
      expect(firstUserCall.data.username).toMatch(/^seeduser1_.+$/);
    });
  });

  describe('resetTestDatabase', () => {
    it('should clean and then seed database', async () => {
      // Setup mocks for both clean and seed operations
      const cleanSpy = jest.spyOn(service, 'cleanDatabase').mockResolvedValue();
      const seedSpy = jest.spyOn(service, 'seedTestData').mockResolvedValue();

      // Act
      await service.resetTestDatabase();

      // Assert
      expect(cleanSpy).toHaveBeenCalled();
      expect(seedSpy).toHaveBeenCalled();

      cleanSpy.mockRestore();
      seedSpy.mockRestore();
    });

    it('should handle errors during reset', async () => {
      // Arrange
      const error = new Error('Reset failed');
      jest.spyOn(service, 'cleanDatabase').mockRejectedValue(error);

      // Act & Assert
      await expect(service.resetTestDatabase()).rejects.toThrow('Reset failed');
    });
  });
});
