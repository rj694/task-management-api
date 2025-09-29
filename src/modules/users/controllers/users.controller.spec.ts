import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import type { User } from '@prisma/client';

import { UsersController } from './users.controller';
import { UsersService, type UserSearchResult } from '../services';
import {
  UserResponseDto,
  UpdateProfileDto,
  ChangePasswordDto,
  UserSearchDto,
} from '../dto';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: jest.Mocked<UsersService>;

  // Mock user data
  const mockUser: User = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashedpassword',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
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

  // Mock user response data
  const mockUserResponse: UserResponseDto = {
    id: mockUser.id,
    email: mockUser.email,
    username: mockUser.username!,
    firstName: mockUser.first_name!,
    lastName: mockUser.last_name!,
    avatarUrl: mockUser.avatar_url || undefined,
    isVerified: mockUser.is_verified,
    isActive: mockUser.is_active,
    createdAt: mockUser.created_at,
    updatedAt: mockUser.updated_at,
  };

  // Mock search results
  const mockSearchResults: UserSearchResult = {
    users: [mockUserResponse],
    totalCount: 1,
    hasNextPage: false,
    nextCursor: undefined,
  };

  beforeEach(async () => {
    const mockUsersService = {
      getCurrentUser: jest.fn(),
      updateProfile: jest.fn(),
      changePassword: jest.fn(),
      searchUsers: jest.fn(),
      deleteAccount: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    usersService = module.get(UsersService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getCurrentUser', () => {
    it('should return current user profile successfully', async () => {
      usersService.getCurrentUser.mockResolvedValue(mockUserResponse);

      const result = await controller.getCurrentUser(mockUser);

      expect(usersService.getCurrentUser).toHaveBeenCalledWith(mockUser.id);
      expect(result).toEqual(
        plainToInstance(UserResponseDto, mockUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors when user not found', async () => {
      const error = new Error('User not found');
      usersService.getCurrentUser.mockRejectedValue(error);

      await expect(controller.getCurrentUser(mockUser)).rejects.toThrow(error);
      expect(usersService.getCurrentUser).toHaveBeenCalledWith(mockUser.id);
    });
  });

  describe('updateProfile', () => {
    it('should update user profile successfully', async () => {
      const updateProfileDto: UpdateProfileDto = {
        firstName: 'Updated',
        lastName: 'Name',
        username: 'updateduser',
      };

      const updatedUserResponse = {
        ...mockUserResponse,
        firstName: 'Updated',
        lastName: 'Name',
        username: 'updateduser',
      };

      usersService.updateProfile.mockResolvedValue(updatedUserResponse);

      const result = await controller.updateProfile(mockUser, updateProfileDto);

      expect(usersService.updateProfile).toHaveBeenCalledWith(
        mockUser.id,
        updateProfileDto,
      );
      expect(result).toEqual(
        plainToInstance(UserResponseDto, updatedUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle partial profile updates', async () => {
      const updateProfileDto: UpdateProfileDto = {
        firstName: 'Updated',
      };

      const updatedUserResponse = {
        ...mockUserResponse,
        firstName: 'Updated',
      };

      usersService.updateProfile.mockResolvedValue(updatedUserResponse);

      const result = await controller.updateProfile(mockUser, updateProfileDto);

      expect(usersService.updateProfile).toHaveBeenCalledWith(
        mockUser.id,
        updateProfileDto,
      );
      expect(result).toEqual(
        plainToInstance(UserResponseDto, updatedUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle empty update data', async () => {
      const updateProfileDto: UpdateProfileDto = {};

      usersService.updateProfile.mockResolvedValue(mockUserResponse);

      const result = await controller.updateProfile(mockUser, updateProfileDto);

      expect(usersService.updateProfile).toHaveBeenCalledWith(
        mockUser.id,
        updateProfileDto,
      );
      expect(result).toEqual(
        plainToInstance(UserResponseDto, mockUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should update profile with single name field', async () => {
      const updateProfileDto = plainToInstance(UpdateProfileDto, {
        name: 'Updated Full Name',
      });

      const updatedUserResponse = {
        ...mockUserResponse,
        firstName: 'Updated',
        lastName: 'Full Name',
      };

      usersService.updateProfile.mockResolvedValue(updatedUserResponse);

      const result = await controller.updateProfile(mockUser, updateProfileDto);

      // The DTO transformation should have split the name
      expect(updateProfileDto.firstName).toBe('Updated');
      expect(updateProfileDto.lastName).toBe('Full Name');

      expect(usersService.updateProfile).toHaveBeenCalledWith(
        mockUser.id,
        updateProfileDto,
      );
      expect(result).toEqual(
        plainToInstance(UserResponseDto, updatedUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle name field with priority over camelCase fields', async () => {
      const updateProfileDto = plainToInstance(UpdateProfileDto, {
        name: 'Name Field',
        firstName: 'Should',
        lastName: 'Be Overridden',
        first_name: 'Priority',
        last_name: 'Name',
      });

      const updatedUserResponse = {
        ...mockUserResponse,
        firstName: 'Priority',
        lastName: 'Name',
      };

      usersService.updateProfile.mockResolvedValue(updatedUserResponse);

      const result = await controller.updateProfile(mockUser, updateProfileDto);

      // The Transform decorators should prioritise snake_case
      expect(updateProfileDto.firstName).toBe('Priority');
      expect(updateProfileDto.lastName).toBe('Name');

      expect(usersService.updateProfile).toHaveBeenCalledWith(
        mockUser.id,
        updateProfileDto,
      );
      expect(result).toEqual(
        plainToInstance(UserResponseDto, updatedUserResponse, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during profile update', async () => {
      const updateProfileDto: UpdateProfileDto = {
        username: 'existinguser',
      };

      const error = new Error('Username is already taken');
      usersService.updateProfile.mockRejectedValue(error);

      await expect(
        controller.updateProfile(mockUser, updateProfileDto),
      ).rejects.toThrow(error);
    });
  });

  describe('changePassword', () => {
    it('should change password successfully', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'currentpassword',
        newPassword: 'newpassword123',
      };

      usersService.changePassword.mockResolvedValue(undefined);

      await controller.changePassword(mockUser, changePasswordDto);

      expect(usersService.changePassword).toHaveBeenCalledWith(
        mockUser.id,
        changePasswordDto,
      );
    });

    it('should handle incorrect current password', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'wrongpassword',
        newPassword: 'newpassword123',
      };

      const error = new Error('Current password is incorrect');
      usersService.changePassword.mockRejectedValue(error);

      await expect(
        controller.changePassword(mockUser, changePasswordDto),
      ).rejects.toThrow(error);
    });

    it('should handle same password error', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'currentpassword',
        newPassword: 'currentpassword',
      };

      const error = new Error(
        'New password must be different from current password',
      );
      usersService.changePassword.mockRejectedValue(error);

      await expect(
        controller.changePassword(mockUser, changePasswordDto),
      ).rejects.toThrow(error);
    });

    it('should handle service errors during password change', async () => {
      const changePasswordDto: ChangePasswordDto = {
        currentPassword: 'currentpassword',
        newPassword: 'newpassword123',
      };

      const error = new Error('Database error');
      usersService.changePassword.mockRejectedValue(error);

      await expect(
        controller.changePassword(mockUser, changePasswordDto),
      ).rejects.toThrow(error);
    });
  });

  describe('searchUsers', () => {
    it('should search users with default parameters', async () => {
      const searchDto: UserSearchDto = {};

      usersService.searchUsers.mockResolvedValue(mockSearchResults);

      const result = await controller.searchUsers(searchDto);

      expect(usersService.searchUsers).toHaveBeenCalledWith(searchDto);
      expect(result).toEqual(mockSearchResults);
    });

    it('should search users with query parameter', async () => {
      const searchDto: UserSearchDto = {
        q: 'john',
      };

      usersService.searchUsers.mockResolvedValue(mockSearchResults);

      const result = await controller.searchUsers(searchDto);

      expect(usersService.searchUsers).toHaveBeenCalledWith(searchDto);
      expect(result).toEqual(mockSearchResults);
    });

    it('should search users with pagination parameters', async () => {
      const searchDto: UserSearchDto = {
        q: 'user',
        limit: 10,
        cursor: 'cursor-id',
        sort: 'desc',
      };

      const paginatedResults: UserSearchResult = {
        users: [mockUserResponse],
        totalCount: 25,
        hasNextPage: true,
        nextCursor: 'next-cursor-id',
      };

      usersService.searchUsers.mockResolvedValue(paginatedResults);

      const result = await controller.searchUsers(searchDto);

      expect(usersService.searchUsers).toHaveBeenCalledWith(searchDto);
      expect(result).toEqual(paginatedResults);
    });

    it('should handle empty search results', async () => {
      const searchDto: UserSearchDto = {
        q: 'nonexistentuser',
      };

      const emptyResults: UserSearchResult = {
        users: [],
        totalCount: 0,
        hasNextPage: false,
        nextCursor: undefined,
      };

      usersService.searchUsers.mockResolvedValue(emptyResults);

      const result = await controller.searchUsers(searchDto);

      expect(usersService.searchUsers).toHaveBeenCalledWith(searchDto);
      expect(result).toEqual(emptyResults);
    });

    it('should handle service errors during search', async () => {
      const searchDto: UserSearchDto = {
        q: 'test',
      };

      const error = new Error('Database error');
      usersService.searchUsers.mockRejectedValue(error);

      await expect(controller.searchUsers(searchDto)).rejects.toThrow(error);
    });
  });

  describe('deleteAccount', () => {
    it('should delete account successfully', async () => {
      usersService.deleteAccount.mockResolvedValue(undefined);

      await controller.deleteAccount(mockUser);

      expect(usersService.deleteAccount).toHaveBeenCalledWith(mockUser.id);
    });

    it('should handle user not found during deletion', async () => {
      const error = new Error('User not found or account is already inactive');
      usersService.deleteAccount.mockRejectedValue(error);

      await expect(controller.deleteAccount(mockUser)).rejects.toThrow(error);
    });

    it('should handle service errors during account deletion', async () => {
      const error = new Error('Database error');
      usersService.deleteAccount.mockRejectedValue(error);

      await expect(controller.deleteAccount(mockUser)).rejects.toThrow(error);
    });
  });
});
