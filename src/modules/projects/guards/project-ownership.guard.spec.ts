import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@prisma/client';

import { ProjectOwnershipGuard } from './project-ownership.guard';
import { ProjectsService } from '../services';

describe('ProjectOwnershipGuard', () => {
  let guard: ProjectOwnershipGuard;
  let projectsService: jest.Mocked<ProjectsService>;

  // Mock ExecutionContext
  const createMockExecutionContext = (
    user?: User | null,
    projectId?: string,
  ): ExecutionContext => ({
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: jest.fn().mockReturnValue({
        user,
        params: { id: projectId },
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
    const mockProjectsService = {
      isOwner: jest.fn(),
      exists: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectOwnershipGuard,
        {
          provide: ProjectsService,
          useValue: mockProjectsService,
        },
      ],
    }).compile();

    guard = module.get<ProjectOwnershipGuard>(ProjectOwnershipGuard);
    projectsService = module.get(ProjectsService);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('canActivate', () => {
    it('should allow access when user is project owner', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.isOwner.mockResolvedValue(true);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(projectsService.isOwner).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should deny access when user is not project owner', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.isOwner.mockResolvedValue(false);
      projectsService.exists.mockResolvedValue(true);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Only project owners can perform this action'),
      );
      expect(projectsService.isOwner).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should throw ForbiddenException when user is not authenticated', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(null, projectId);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('User not authenticated'),
      );
      expect(projectsService.isOwner).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when project ID is missing', async () => {
      const context = createMockExecutionContext(mockUser, undefined);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Project ID is required'),
      );
      expect(projectsService.isOwner).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when project does not exist', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      // Simulate database error (project not found)
      projectsService.isOwner.mockRejectedValue(new Error('Project not found'));

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
      expect(projectsService.isOwner).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should re-throw ForbiddenException from service', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      const forbiddenError = new ForbiddenException('Custom forbidden message');
      projectsService.isOwner.mockRejectedValue(forbiddenError);

      await expect(guard.canActivate(context)).rejects.toThrow(forbiddenError);
      expect(projectsService.isOwner).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should handle database connection errors gracefully', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.isOwner.mockRejectedValue(
        new Error('Database connection failed'),
      );

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
      expect(projectsService.isOwner).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });
  });
});
