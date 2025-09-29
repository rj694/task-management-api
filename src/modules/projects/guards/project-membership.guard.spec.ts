import { Test, TestingModule } from '@nestjs/testing';

import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@prisma/client';

import { ProjectMembershipGuard } from './project-membership.guard';
import { ProjectsService } from '../services';

describe('ProjectMembershipGuard', () => {
  let guard: ProjectMembershipGuard;
  let projectsService: jest.Mocked<ProjectsService>;

  // Mock ExecutionContext with support for both params.id and body.projectId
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
    email: 'member@example.com',
    username: 'member',
    first_name: 'Project',
    last_name: 'Member',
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
      hasAccess: jest.fn(),
      exists: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectMembershipGuard,
        {
          provide: ProjectsService,
          useValue: mockProjectsService,
        },
      ],
    }).compile();

    guard = module.get<ProjectMembershipGuard>(ProjectMembershipGuard);
    projectsService = module.get(ProjectsService);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('canActivate', () => {
    it('should allow access when user has project access (params.id)', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.hasAccess.mockResolvedValue(true);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should allow access when user has project access (body.projectId)', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(
        mockUser,
        undefined,
        projectId,
      );

      projectsService.hasAccess.mockResolvedValue(true);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should prefer params.id over body.projectId when both are present', async () => {
      const paramsProjectId = '550e8400-e29b-41d4-a716-446655440001';
      const bodyProjectId = '550e8400-e29b-41d4-a716-446655440002';
      const context = createMockExecutionContext(
        mockUser,
        paramsProjectId,
        bodyProjectId,
      );

      projectsService.hasAccess.mockResolvedValue(true);

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        paramsProjectId,
        mockUser.id,
      );
    });

    it('should deny access when user does not have project access', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.hasAccess.mockResolvedValue(false);
      projectsService.exists.mockResolvedValue(true);

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('You do not have access to this project'),
      );
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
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
      expect(projectsService.hasAccess).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when project ID is missing', async () => {
      const context = createMockExecutionContext(
        mockUser,
        undefined,
        undefined,
      );

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Project ID is required'),
      );
      expect(projectsService.hasAccess).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when project does not exist', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      // Simulate database error (project not found)
      projectsService.hasAccess.mockRejectedValue(
        new Error('Project not found'),
      );

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should re-throw ForbiddenException from service', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      const forbiddenError = new ForbiddenException(
        'Custom access denied message',
      );
      projectsService.hasAccess.mockRejectedValue(forbiddenError);

      await expect(guard.canActivate(context)).rejects.toThrow(forbiddenError);
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should handle database connection errors gracefully', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440001';
      const context = createMockExecutionContext(mockUser, projectId);

      projectsService.hasAccess.mockRejectedValue(
        new Error('Connection timeout'),
      );

      await expect(guard.canActivate(context)).rejects.toThrow(
        new NotFoundException('Project not found'),
      );
      expect(projectsService.hasAccess).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });
  });
});
