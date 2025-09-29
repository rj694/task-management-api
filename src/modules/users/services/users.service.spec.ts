import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import * as argon2 from 'argon2';

import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { UsersService } from './users.service';
import { AvatarService } from './avatar.service';
import type {
  UpdateProfileDto,
  ChangePasswordDto,
  UserSearchDto,
} from '../dto';
import type { User } from '@prisma/client';

// Mock argon2
jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
  argon2id: 'argon2id',
}));

describe('UsersService', () => {
  let service: UsersService;
  let prismaService: jest.Mocked<PrismaService>;
  let activityLoggingService: jest.Mocked<ActivityLoggingService>;

  // Extract mock functions to avoid unbound method warnings
  let mockUserFindFirst: jest.MockedFunction<
    typeof prismaService.user.findFirst
  >;
  let mockUserFindUnique: jest.MockedFunction<
    typeof prismaService.user.findUnique
  >;
  let mockUserFindMany: jest.MockedFunction<typeof prismaService.user.findMany>;
  let mockUserCount: jest.MockedFunction<typeof prismaService.user.count>;
  let mockUserUpdate: jest.MockedFunction<typeof prismaService.user.update>;

  // Test data
  const mockUser: User = {
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: 'https://example.com/avatar.jpg',
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    // Notification preferences
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockInactiveUser: User = {
    ...mockUser,
    id: 'inactive-user-id',
    is_active: false,
  };

  const mockUsers: User[] = [
    mockUser,
    {
      ...mockUser,
      id: 'user-2',
      email: 'user2@example.com',
      username: 'testuser2',
    },
  ];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findFirst: jest.fn(),
              findUnique: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
              update: jest.fn(),
            },
            $transaction: jest.fn(),
          },
        },
        {
          provide: ActivityLoggingService,
          useValue: {
            logActivity: jest.fn(),
          },
        },
        {
          provide: AvatarService,
          useValue: {
            replaceAvatar: jest.fn(),
            getAvatar: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    prismaService = module.get(PrismaService);
    activityLoggingService = module.get(ActivityLoggingService);

    // Extract mock functions
    mockUserFindFirst = prismaService.user.findFirst as jest.MockedFunction<
      typeof prismaService.user.findFirst
    >;
    mockUserFindUnique = prismaService.user.findUnique as jest.MockedFunction<
      typeof prismaService.user.findUnique
    >;
    mockUserFindMany = prismaService.user.findMany as jest.MockedFunction<
      typeof prismaService.user.findMany
    >;
    mockUserCount = prismaService.user.count as jest.MockedFunction<
      typeof prismaService.user.count
    >;
    mockUserUpdate = prismaService.user.update as jest.MockedFunction<
      typeof prismaService.user.update
    >;

    // Reset mocks before each test
    jest.clearAllMocks();
  });

  describe('getCurrentUser', () => {
    it('should successfully return user profile for active user', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);

      // Act
      const result = await service.getCurrentUser(mockUser.id);

      // Assert
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: mockUser.id,
          is_active: true,
        },
      });
      expect(result.id).toBe(mockUser.id);
      expect(result.email).toBe(mockUser.email);
      expect(result.username).toBe(mockUser.username);
      expect(result.firstName).toBe(mockUser.first_name);
      expect(result.lastName).toBe(mockUser.last_name);
      expect(result.avatarUrl).toBe(mockUser.avatar_url);
      expect(result.isVerified).toBe(mockUser.is_verified);
      expect(result.isActive).toBe(mockUser.is_active);
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null);

      // Act & Assert
      await expect(service.getCurrentUser('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.getCurrentUser('non-existent-id')).rejects.toThrow(
        'User not found or account is inactive',
      );
    });

    it('should throw NotFoundException when user is inactive', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null); // Inactive users are filtered out

      // Act & Assert
      await expect(service.getCurrentUser(mockInactiveUser.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateProfile', () => {
    const updateProfileDto: UpdateProfileDto = {
      username: 'newusername',
      firstName: 'NewFirst',
      lastName: 'NewLast',
      avatarUrl: 'https://example.com/new-avatar.jpg',
    };

    it('should successfully update user profile', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserFindUnique.mockResolvedValue(null); // Username not taken
      const updatedUserDbRecord = {
        ...mockUser,
        username: updateProfileDto.username ?? null,
        first_name: updateProfileDto.firstName ?? null,
        last_name: updateProfileDto.lastName ?? null,
        avatar_url: updateProfileDto.avatarUrl ?? null,
      };
      mockUserUpdate.mockResolvedValue(updatedUserDbRecord);

      // Act
      const result = await service.updateProfile(mockUser.id, updateProfileDto);

      // Assert
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: mockUser.id,
          is_active: true,
        },
      });
      expect(mockUserFindUnique).toHaveBeenCalledWith({
        where: { username: updateProfileDto.username },
      });
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          username: updateProfileDto.username,
          first_name: updateProfileDto.firstName,
          last_name: updateProfileDto.lastName,
          avatar_url: updateProfileDto.avatarUrl,
        },
      });
      expect(result).toMatchObject({
        id: mockUser.id,
        email: mockUser.email,
        username: updateProfileDto.username,
        firstName: updateProfileDto.firstName,
        lastName: updateProfileDto.lastName,
        avatar_url: updateProfileDto.avatarUrl,
      });
      expect(activityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.updateProfile('non-existent-id', updateProfileDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when username is already taken', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserFindUnique.mockResolvedValue({ ...mockUser, id: 'other-user' }); // Username taken by other user

      // Act & Assert
      await expect(
        service.updateProfile(mockUser.id, updateProfileDto),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.updateProfile(mockUser.id, updateProfileDto),
      ).rejects.toThrow('Username is already taken');
    });

    it('should not check username uniqueness if username is unchanged', async () => {
      // Arrange
      const updateDto = { firstName: 'NewFirst' };
      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({ ...mockUser, first_name: 'NewFirst' });

      // Act
      await service.updateProfile(mockUser.id, updateDto);

      // Assert
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });

    it('should handle partial updates correctly', async () => {
      // Arrange
      const partialUpdate = { firstName: 'OnlyFirst' };
      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        first_name: 'OnlyFirst',
      });

      // Act
      await service.updateProfile(mockUser.id, partialUpdate);

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { first_name: 'OnlyFirst' },
      });
    });

    it('should update profile with name field auto-split', async () => {
      // Arrange
      const { plainToInstance } = await import('class-transformer');
      const updateDto = plainToInstance(
        await import('../dto').then(m => m.UpdateProfileDto),
        {
          name: 'John Doe',
        },
      );

      // The DTO transformation should have split the name
      expect(updateDto.firstName).toBe('John');
      expect(updateDto.lastName).toBe('Doe');

      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        first_name: 'John',
        last_name: 'Doe',
      });

      // Act
      const result = await service.updateProfile(mockUser.id, updateDto);

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });
      expect(result).toMatchObject({
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    it('should handle single word name as firstName only', async () => {
      // Arrange
      const { plainToInstance } = await import('class-transformer');
      const updateDto = plainToInstance(
        await import('../dto').then(m => m.UpdateProfileDto),
        {
          name: 'Madonna',
        },
      );

      // The DTO transformation should have set firstName only
      expect(updateDto.firstName).toBe('Madonna');
      expect(updateDto.lastName).toBeUndefined();

      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        first_name: 'Madonna',
      });

      // Act
      const result = await service.updateProfile(mockUser.id, updateDto);

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          first_name: 'Madonna',
        },
      });
      expect(result.firstName).toBe('Madonna');
    });
  });

  describe('changePassword', () => {
    const changePasswordDto: ChangePasswordDto = {
      currentPassword: 'current-password',
      newPassword: 'new-password',
    };

    beforeEach(() => {
      (argon2.hash as jest.Mock).mockResolvedValue('hashed-new-password');
    });

    it('should successfully change password', async () => {
      // Arrange
      const mockPrismaInTransaction = {
        user: {
          findFirst: jest.fn().mockResolvedValue(mockUser),
          update: jest.fn().mockResolvedValue({
            ...mockUser,
            password: 'hashed-new-password',
          }),
        },
      };

      (prismaService.$transaction as jest.Mock).mockImplementation(
        async callback => callback(mockPrismaInTransaction),
      );

      (argon2.verify as jest.Mock)
        .mockResolvedValueOnce(true) // Current password valid
        .mockResolvedValueOnce(false); // New password different

      // Act
      await service.changePassword(mockUser.id, changePasswordDto);

      // Assert
      expect(prismaService.$transaction).toHaveBeenCalled();
      expect(mockPrismaInTransaction.user.findFirst).toHaveBeenCalledWith({
        where: {
          id: mockUser.id,
          is_active: true,
        },
      });
      expect(argon2.verify).toHaveBeenCalledWith(
        mockUser.password,
        changePasswordDto.currentPassword,
      );
      expect(argon2.hash).toHaveBeenCalledWith(changePasswordDto.newPassword, {
        type: argon2.argon2id,
        memoryCost: 2 ** 16,
        timeCost: 3,
        parallelism: 1,
      });
      expect(mockPrismaInTransaction.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { password: 'hashed-new-password' },
      });
      expect(activityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      const mockPrismaInTransaction = {
        user: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
      };

      (prismaService.$transaction as jest.Mock).mockImplementation(
        async callback => callback(mockPrismaInTransaction),
      );

      // Act & Assert
      await expect(
        service.changePassword('non-existent-id', changePasswordDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw UnauthorizedException when current password is incorrect', async () => {
      // Arrange
      const mockPrismaInTransaction = {
        user: {
          findFirst: jest.fn().mockResolvedValue(mockUser),
        },
      };

      (prismaService.$transaction as jest.Mock).mockImplementation(
        async callback => callback(mockPrismaInTransaction),
      );

      (argon2.verify as jest.Mock).mockResolvedValue(false);

      // Act & Assert
      await expect(
        service.changePassword(mockUser.id, changePasswordDto),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        service.changePassword(mockUser.id, changePasswordDto),
      ).rejects.toThrow('Current password is incorrect');
    });

    it('should throw BadRequestException when new password is same as current', async () => {
      // Arrange
      const mockPrismaInTransaction = {
        user: {
          findFirst: jest.fn().mockResolvedValue(mockUser),
        },
      };

      (prismaService.$transaction as jest.Mock).mockImplementation(
        async callback => callback(mockPrismaInTransaction),
      );

      (argon2.verify as jest.Mock)
        .mockResolvedValueOnce(true) // Current password valid
        .mockResolvedValueOnce(true); // New password same as current

      // Act & Assert
      await expect(
        service.changePassword(mockUser.id, changePasswordDto),
      ).rejects.toThrow(BadRequestException);

      // Reset mocks and test the error message
      (prismaService.$transaction as jest.Mock).mockImplementation(
        async callback => callback(mockPrismaInTransaction),
      );
      (argon2.verify as jest.Mock)
        .mockResolvedValueOnce(true) // Current password valid
        .mockResolvedValueOnce(true); // New password same as current

      await expect(
        service.changePassword(mockUser.id, changePasswordDto),
      ).rejects.toThrow('New password must be different from current password');
    });
  });

  describe('searchUsers', () => {
    const searchDto: UserSearchDto = {
      q: 'test',
      limit: 10,
      cursor: undefined,
      sort: 'asc',
    };

    it('should successfully search users with query', async () => {
      // Arrange
      mockUserFindMany.mockResolvedValue(mockUsers);
      mockUserCount.mockResolvedValue(100);

      // Act
      const result = await service.searchUsers(searchDto);

      // Assert
      expect(mockUserFindMany).toHaveBeenCalledWith({
        where: {
          is_active: true,
          is_verified: true,
          OR: [
            { email: { contains: 'test', mode: 'insensitive' } },
            { username: { contains: 'test', mode: 'insensitive' } },
          ],
        },
        orderBy: { id: 'asc' },
        take: 11, // limit + 1 to check for next page
        select: {
          id: true,
          email: true,
          username: true,
          first_name: true,
          last_name: true,
          avatar_url: true,
          is_verified: true,
          is_active: true,
          created_at: true,
          updated_at: true,
        },
      });
      expect(result.users).toHaveLength(2);
      expect(result.totalCount).toBe(100);
      expect(result.hasNextPage).toBe(false);
    });

    it('should search users without query', async () => {
      // Arrange
      const searchWithoutQuery = { ...searchDto, q: undefined };
      mockUserFindMany.mockResolvedValue(mockUsers);
      mockUserCount.mockResolvedValue(50);

      // Act
      await service.searchUsers(searchWithoutQuery);

      // Assert
      expect(mockUserFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            is_active: true,
            is_verified: true,
          },
        }),
      );
    });

    it('should handle cursor-based pagination', async () => {
      // Arrange
      const searchWithCursor = { ...searchDto, cursor: 'cursor-id' };
      mockUserFindMany.mockResolvedValue(mockUsers);
      mockUserCount.mockResolvedValue(50);

      // Act
      await service.searchUsers(searchWithCursor);

      // Assert
      expect(mockUserFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { gt: 'cursor-id' },
          }),
        }),
      );
    });

    it('should detect next page correctly', async () => {
      // Arrange
      const elevenUsers = [...mockUsers, ...Array(9).fill(mockUser)];
      mockUserFindMany.mockResolvedValue(elevenUsers);
      mockUserCount.mockResolvedValue(50);

      // Act
      const result = await service.searchUsers(searchDto);

      // Assert
      expect(result.hasNextPage).toBe(true);
      expect(result.nextCursor).toBe(mockUser.id);
      expect(result.users).toHaveLength(10); // Should return only the limit
    });

    it('should handle descending sort order', async () => {
      // Arrange
      const searchDescending = { ...searchDto, sort: 'desc' as const };
      mockUserFindMany.mockResolvedValue(mockUsers);
      mockUserCount.mockResolvedValue(50);

      // Act
      await service.searchUsers(searchDescending);

      // Assert
      expect(mockUserFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { id: 'desc' },
        }),
      );
    });
  });

  describe('deleteAccount', () => {
    it('should successfully soft delete user account', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        is_active: false,
        email: `deleted_${mockUser.id}@deleted.local`,
        username: null,
      });

      // Act
      await service.deleteAccount(mockUser.id);

      // Assert
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: mockUser.id,
          is_active: true,
        },
      });
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          is_active: false,
          email: `deleted_${mockUser.id}@deleted.local`,
          username: null,
        },
      });
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUser.id,
          description: 'Account deleted (soft deletion)',
          metadata: expect.objectContaining({
            action: 'account_deletion',
            originalEmail: mockUser.email,
          }),
        }),
      );
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null);

      // Act & Assert
      await expect(service.deleteAccount('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.deleteAccount('non-existent-id')).rejects.toThrow(
        'User not found or account is already inactive',
      );
    });

    it('should throw NotFoundException when user is already inactive', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null); // Inactive users are filtered out

      // Act & Assert
      await expect(service.deleteAccount(mockInactiveUser.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getNotificationPreferences', () => {
    it('should successfully return user notification preferences', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);

      // Act
      const result = await service.getNotificationPreferences(mockUser.id);

      // Assert
      expect(result).toEqual(mockUser);
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: mockUser.id,
          is_active: true,
        },
      });
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.getNotificationPreferences('non-existent-id'),
      ).rejects.toThrow(NotFoundException);
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: 'non-existent-id',
          is_active: true,
        },
      });
    });

    it('should throw NotFoundException when user is inactive', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(null); // Inactive users are filtered out by query

      // Act & Assert
      await expect(
        service.getNotificationPreferences(mockInactiveUser.id),
      ).rejects.toThrow(NotFoundException);
      expect(mockUserFindFirst).toHaveBeenCalledWith({
        where: {
          id: mockInactiveUser.id,
          is_active: true,
        },
      });
    });

    it('should include all notification preference fields', async () => {
      // Arrange
      mockUserFindFirst.mockResolvedValue(mockUser);

      // Act
      const result = await service.getNotificationPreferences(mockUser.id);

      // Assert - verify all notification fields are present
      expect(result).toHaveProperty('email_notifications_enabled', true);
      expect(result).toHaveProperty('notification_frequency', 'DAILY');
      expect(result).toHaveProperty('reminder_hours_before', 24);
      expect(result).toHaveProperty('daily_summary_time', '09:00');
      expect(result).toHaveProperty('instant_task_assigned', true);
      expect(result).toHaveProperty('instant_task_completed', false);
      expect(result).toHaveProperty('instant_project_invitation', true);
      expect(result).toHaveProperty('instant_task_comment', true);
    });
  });

  describe('updateNotificationPreferences', () => {
    it('should update notification preferences successfully', async () => {
      // Arrange
      const updateDto = {
        emailNotificationsEnabled: false,
        notificationFrequency: 'WEEKLY' as const,
        reminderHoursBefore: 48,
        dailySummaryTime: '10:00',
        instantTaskAssigned: false,
        instantTaskCompleted: true,
        instantProjectInvitation: false,
        instantTaskComment: true,
      };

      const updatedUser = {
        ...mockUser,
        email_notifications_enabled: false,
        notification_frequency: 'WEEKLY',
        reminder_hours_before: 48,
        daily_summary_time: '10:00',
        instant_task_assigned: false,
        instant_task_completed: true,
        instant_project_invitation: false,
        instant_task_comment: true,
      };

      mockUserFindUnique.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue(updatedUser as User);

      // Act
      const result = await service.updateNotificationPreferences(
        mockUser.id,
        updateDto,
      );

      // Assert
      expect(result).toEqual(updatedUser);
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          email_notifications_enabled: false,
          notification_frequency: 'WEEKLY',
          reminder_hours_before: 48,
          daily_summary_time: '10:00',
          instant_task_assigned: false,
          instant_task_completed: true,
          instant_project_invitation: false,
          instant_task_comment: true,
        },
      });

      // Verify activity logging
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        userId: mockUser.id,
        type: 'USER_UPDATED',
        description: 'Updated notification preferences',
        metadata: {
          updatedFields: [
            'email_notifications_enabled',
            'notification_frequency',
            'reminder_hours_before',
            'daily_summary_time',
            'instant_task_assigned',
            'instant_task_completed',
            'instant_project_invitation',
            'instant_task_comment',
          ],
        },
      });
    });

    it('should update only specified notification preferences', async () => {
      // Arrange
      const partialUpdateDto = {
        emailNotificationsEnabled: false,
        notificationFrequency: 'NEVER' as const,
      };

      mockUserFindUnique.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        email_notifications_enabled: false,
        notification_frequency: 'NEVER',
      } as User);

      // Act
      await service.updateNotificationPreferences(
        mockUser.id,
        partialUpdateDto,
      );

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          email_notifications_enabled: false,
          notification_frequency: 'NEVER',
        },
      });
    });

    it('should handle empty update gracefully', async () => {
      // Arrange
      const emptyUpdateDto = {};

      mockUserFindUnique.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue(mockUser);

      // Act
      const result = await service.updateNotificationPreferences(
        mockUser.id,
        emptyUpdateDto,
      );

      // Assert
      expect(result).toEqual(mockUser);
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {},
      });
    });

    it('should throw NotFoundException when user does not exist', async () => {
      // Arrange
      mockUserFindUnique.mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.updateNotificationPreferences('non-existent-id', {
          emailNotificationsEnabled: false,
        }),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.updateNotificationPreferences('non-existent-id', {}),
      ).rejects.toThrow('User not found');
    });

    it('should throw NotFoundException for inactive user', async () => {
      // Arrange
      mockUserFindUnique.mockResolvedValue(null); // Inactive users are filtered out

      // Act & Assert
      await expect(
        service.updateNotificationPreferences(mockInactiveUser.id, {
          notificationFrequency: 'INSTANT' as const,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should validate dailySummaryTime format', async () => {
      // Arrange
      const updateDto = {
        dailySummaryTime: '09:30',
      };

      mockUserFindUnique.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        daily_summary_time: '09:30',
      } as User);

      // Act
      await service.updateNotificationPreferences(mockUser.id, updateDto);

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          daily_summary_time: '09:30',
        },
      });
    });

    it('should update all instant notification flags', async () => {
      // Arrange
      const instantNotificationDto = {
        instantTaskAssigned: true,
        instantTaskCompleted: true,
        instantProjectInvitation: true,
        instantTaskComment: true,
      };

      mockUserFindUnique.mockResolvedValue(mockUser);
      mockUserUpdate.mockResolvedValue({
        ...mockUser,
        instant_task_assigned: true,
        instant_task_completed: true,
        instant_project_invitation: true,
        instant_task_comment: true,
      } as User);

      // Act
      await service.updateNotificationPreferences(
        mockUser.id,
        instantNotificationDto,
      );

      // Assert
      expect(mockUserUpdate).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          instant_task_assigned: true,
          instant_task_completed: true,
          instant_project_invitation: true,
          instant_task_comment: true,
        },
      });
    });
  });
});
