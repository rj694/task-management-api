import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { User } from '@prisma/client';

import {
  ProjectRoleGuard,
  PROJECT_ROLES_KEY,
  RequireProjectRoles,
} from './project-role.guard';
import { PrismaService } from '@database';

describe('ProjectRoleGuard', () => {
  let guard: ProjectRoleGuard;
  let reflector: jest.Mocked<Reflector>;

  const mockProjectFindUnique = jest.fn();
  const mockProjectMemberFindUnique = jest.fn();

  // Mock ExecutionContext
  const createMockExecutionContext = (
    user?: User | null,
    projectIdInParams?: string,
    projectIdInBody?: string,
  ): ExecutionContext => ({
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: jest.fn().mockReturnValue({
        user,
        params: { id: projectIdInParams },
        body: { projectId: projectIdInBody },
      }),
    }),
    getHandler: jest.fn(),
    getClass: jest.fn(),
    getArgs: jest.fn(),
    getArgByIndex: jest.fn(),
    switchToRpc: jest.fn(),
    switchToWs: jest.fn(),
    getType: jest.fn(),
  });

  // Mock user
  const mockUser: User = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'user@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed_password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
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

  // Mock project owner
  const mockOwner: User = {
    id: '550e8400-e29b-41d4-a716-446655440099',
    email: 'owner@example.com',
    username: 'owner',
    first_name: 'Project',
    last_name: 'Owner',
    password: 'hashed_password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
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

  beforeEach(async () => {
    // Clear mock implementations before each test
    jest.clearAllMocks();

    const mockPrisma = {
      project: {
        findUnique: mockProjectFindUnique,
      },
      projectMember: {
        findUnique: mockProjectMemberFindUnique,
      },
    };

    const mockReflector = {
      getAllAndOverride: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectRoleGuard,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: Reflector,
          useValue: mockReflector,
        },
      ],
    }).compile();

    guard = module.get<ProjectRoleGuard>(ProjectRoleGuard);
    reflector = module.get<Reflector>(Reflector) as jest.Mocked<Reflector>;
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('RequireProjectRoles decorator', () => {
    it('should create decorator with metadata', () => {
      // Test the decorator function (though we can't directly test SetMetadata)
      const decorator = RequireProjectRoles('ADMIN', 'MEMBER');
      expect(typeof decorator).toBe('function');
    });
  });

  describe('canActivate', () => {
    it('should allow access when no roles are specified (guard not active)', async () => {
      const context = createMockExecutionContext(
        mockUser,
        '550e8400-e29b-41d4-a716-446655440001',
      );

      reflector.getAllAndOverride.mockReturnValue(null);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
        PROJECT_ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );
    });

    it('should allow access when user is project owner (regardless of required roles)', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockOwner, projectId);

      reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: mockOwner.id,
      });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockProjectFindUnique).toHaveBeenCalledWith({
        where: { id: projectId },
        select: { owner_id: true },
      });
      // Should not check membership since owner has all permissions
      expect(mockProjectMemberFindUnique).not.toHaveBeenCalled();
    });

    it('should allow access when user has required role (ADMIN)', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'different-owner-id',
      });
      mockProjectMemberFindUnique.mockResolvedValue({
        role: 'ADMIN',
      });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockProjectMemberFindUnique).toHaveBeenCalledWith({
        where: {
          user_id_project_id: {
            user_id: mockUser.id,
            project_id: projectId,
          },
        },
        select: { role: true },
      });
    });

    it('should allow access when user has one of multiple required roles', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['ADMIN', 'MEMBER']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'different-owner-id',
      });
      mockProjectMemberFindUnique.mockResolvedValue({
        role: 'MEMBER',
      });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should deny access when user does not have required role', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'different-owner-id',
      });
      mockProjectMemberFindUnique.mockResolvedValue({
        role: 'VIEWER',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException(
          'This action requires one of the following roles: ADMIN. Your role: VIEWER',
        ),
      );
    });

    it('should work with project ID from request body', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(
        mockUser,
        undefined,
        projectId,
      );

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'different-owner-id',
      });
      mockProjectMemberFindUnique.mockResolvedValue({
        role: 'MEMBER',
      });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should throw ForbiddenException when user is not authenticated', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(null, projectId);

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('User not authenticated'),
      );
    });

    it('should throw ForbiddenException when project ID is missing', async () => {
      const context = createMockExecutionContext(
        mockUser,
        undefined,
        undefined,
      );

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Project ID is required'),
      );
    });

    it('should throw NotFoundException when project does not exist', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);
      mockProjectFindUnique.mockResolvedValue(null);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
    });

    it('should throw ForbiddenException when user is not a project member', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'different-owner-id',
      });
      mockProjectMemberFindUnique.mockResolvedValue(null);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('You are not a member of this project'),
      );
    });

    it('should handle database errors gracefully', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);
      mockProjectFindUnique.mockRejectedValue(new Error('Database error'));

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
    });

    it('should re-throw ForbiddenException and NotFoundException without wrapping', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      reflector.getAllAndOverride.mockReturnValue(['MEMBER']);

      const forbiddenError = new ForbiddenException('Custom forbidden');
      mockProjectFindUnique.mockRejectedValue(forbiddenError);

      await expect(guard.canActivate(context)).rejects.toThrow(forbiddenError);
    });
  });
});
