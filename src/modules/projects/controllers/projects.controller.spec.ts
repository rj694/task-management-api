/* eslint-disable @typescript-eslint/no-unnecessary-type-assertion */
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import type { User } from '@prisma/client';
import type { Queue, Job } from 'bull';
import type { Response } from 'express';
import * as fs from 'fs/promises';

// Mock fs/promises module to prevent spy conflicts
jest.mock('fs/promises', () => ({
  access: jest.fn(),
  readFile: jest.fn(),
}));

import { ProjectsController } from './projects.controller';
import { ProjectsService } from '../services';
import { QueueService } from '../../queues/services';
import { CreateProjectDto, UpdateProjectDto, ProjectResponseDto } from '../dto';
import { NotFoundException } from '@nestjs/common';

// Helper function to create complete Bull Job mock objects
const createMockJob = (overrides: Partial<Job> = {}): any => {
  const defaultJob: any = {
    id: 'default-job-id',
    data: {},
    opts: {
      priority: 0,
      delay: 0,
      attempts: 1,
      repeat: null as any,
      backoff: 0,
      lifo: false,
      timeout: undefined,
      jobId: undefined,
      removeOnComplete: true,
      removeOnFail: false,
      stackTraceLimit: undefined,
    },
    progress: jest.fn().mockReturnValue(0),
    attemptsMade: 0,
    timestamp: Date.now(),
    processedOn: undefined,
    finishedOn: undefined,
    failedReason: undefined,
    stacktrace: [],
    returnvalue: null,
    queue: {} as any,
    name: 'default-job',
    toJSON: jest.fn(),
    log: jest.fn(),
    getState: jest.fn().mockResolvedValue('waiting'),
    update: jest.fn(),
    remove: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
    promote: jest.fn(),
    moveToCompleted: jest.fn(),
    moveToFailed: jest.fn(),
    isCompleted: jest.fn().mockReturnValue(false),
    isFailed: jest.fn().mockReturnValue(false),
    isDelayed: jest.fn().mockReturnValue(false),
    isActive: jest.fn().mockReturnValue(false),
    isWaiting: jest.fn().mockReturnValue(true),
    isStuck: jest.fn().mockReturnValue(false),
    isPaused: jest.fn().mockReturnValue(false),
    ...overrides,
  };
  return defaultJob as any;
};

// Helper function to create complete Express Response mock objects
const createMockResponse = (overrides: Partial<Response> = {}): Response => {
  const mockResponse = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    get: jest.fn(),
    header: jest.fn().mockReturnThis(),
    sendFile: jest.fn(),
    sendStatus: jest.fn().mockReturnThis(),
    redirect: jest.fn().mockReturnThis(),
    render: jest.fn().mockReturnThis(),
    cookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
    write: jest.fn().mockReturnThis(),
    ...overrides,
  } as any;
  return mockResponse;
};

describe('ProjectsController', () => {
  let controller: ProjectsController;
  let projectsService: jest.Mocked<ProjectsService>;
  let exportQueue: jest.Mocked<Queue>;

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

  // Mock project data
  const mockProject = {
    id: '550e8400-e29b-41d4-a716-446655440001',
    name: 'Test Project',
    description: 'A test project',
    color: '#3b82f6',
    start_date: null,
    end_date: null,
    priority: 'MEDIUM' as const,
    status: 'PLANNING' as const,
    is_archived: false,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
    owner_id: mockUser.id,
    owner: {
      id: mockUser.id,
      email: mockUser.email,
      username: mockUser.username,
      first_name: mockUser.first_name,
      last_name: mockUser.last_name,
    },
    taskCount: 5,
    memberCount: 3,
  };

  const mockProjects = [mockProject];

  beforeEach(async () => {
    const mockProjectsService = {
      create: jest.fn(),
      findAllForUser: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      archive: jest.fn(),
      unarchive: jest.fn(),
      hardDelete: jest.fn(),
      getMembers: jest.fn(),
      addMember: jest.fn(),
      updateMemberRole: jest.fn(),
      removeMember: jest.fn(),
    };

    const mockQueueService = {
      addExportJob: jest.fn(),
      getExportJobStatus: jest.fn(),
      getExportJobResult: jest.fn(),
    };

    const mockExportQueue = {
      add: jest.fn(),
      getJob: jest.fn(),
      getJobs: jest.fn(),
      clean: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProjectsController],
      providers: [
        {
          provide: ProjectsService,
          useValue: mockProjectsService,
        },
        {
          provide: QueueService,
          useValue: mockQueueService,
        },
        {
          provide: 'BullQueue_export',
          useValue: mockExportQueue,
        },
      ],
    }).compile();

    controller = module.get<ProjectsController>(ProjectsController);
    projectsService = module.get(ProjectsService);
    exportQueue = module.get('BullQueue_export');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should create a new project successfully', async () => {
      const createProjectDto: CreateProjectDto = {
        name: 'New Project',
        description: 'A new test project',
        color: '#ff0000',
      };

      projectsService.create.mockResolvedValue(mockProject);

      const result = await controller.create(mockUser, createProjectDto);

      expect(projectsService.create).toHaveBeenCalledWith(
        mockUser.id,
        createProjectDto,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during creation', async () => {
      const createProjectDto: CreateProjectDto = {
        name: 'New Project',
      };

      const error = new Error('Database error');
      projectsService.create.mockRejectedValue(error);

      await expect(
        controller.create(mockUser, createProjectDto),
      ).rejects.toThrow(error);
    });

    it('should create a new project successfully with British colour spelling', async () => {
      const createProjectDto: CreateProjectDto = {
        name: 'New British Project',
        description: 'A new test project with British spelling',
        colour: '#ff0000', // British spelling
      };

      projectsService.create.mockResolvedValue(mockProject);

      const result = await controller.create(mockUser, createProjectDto);

      // The DTO transformation should normalise colour to color before reaching the service
      expect(projectsService.create).toHaveBeenCalledWith(
        mockUser.id,
        expect.objectContaining({
          name: 'New British Project',
          description: 'A new test project with British spelling',
          color: '#ff0000', // Should be normalised to American spelling
        }),
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProject, {
          excludeExtraneousValues: true,
        }),
      );
    });
  });

  describe('findAll', () => {
    it('should return all projects for user with default parameters', async () => {
      projectsService.findAllForUser.mockResolvedValue(mockProjects);

      const result = await controller.findAll(mockUser);

      expect(projectsService.findAllForUser).toHaveBeenCalledWith(
        mockUser.id,
        false,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProjects, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should include archived projects when requested', async () => {
      projectsService.findAllForUser.mockResolvedValue(mockProjects);

      const result = await controller.findAll(mockUser, true);

      expect(projectsService.findAllForUser).toHaveBeenCalledWith(
        mockUser.id,
        true,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProjects, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should exclude archived projects when explicitly false', async () => {
      projectsService.findAllForUser.mockResolvedValue(mockProjects);

      const result = await controller.findAll(mockUser, false);

      expect(projectsService.findAllForUser).toHaveBeenCalledWith(
        mockUser.id,
        false,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProjects, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during project retrieval', async () => {
      const error = new Error('Database error');
      projectsService.findAllForUser.mockRejectedValue(error);

      await expect(controller.findAll(mockUser)).rejects.toThrow(error);
    });
  });

  describe('findOne', () => {
    it('should return a specific project by ID', async () => {
      const projectId = mockProject.id;
      projectsService.findById.mockResolvedValue(mockProject);

      const result = await controller.findOne(mockUser, projectId);

      expect(projectsService.findById).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors when project not found', async () => {
      const projectId = 'non-existent-id';
      const error = new Error('Project not found');
      projectsService.findById.mockRejectedValue(error);

      await expect(controller.findOne(mockUser, projectId)).rejects.toThrow(
        error,
      );
    });
  });

  describe('update', () => {
    it('should update a project successfully', async () => {
      const projectId = mockProject.id;
      const updateProjectDto: UpdateProjectDto = {
        name: 'Updated Project Name',
        description: 'Updated description',
      };

      const updatedProject = { ...mockProject, ...updateProjectDto };
      projectsService.update.mockResolvedValue(updatedProject);

      const result = await controller.update(
        mockUser,
        projectId,
        updateProjectDto,
      );

      expect(projectsService.update).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
        updateProjectDto,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, updatedProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle empty update data', async () => {
      const projectId = mockProject.id;
      const updateProjectDto: UpdateProjectDto = {};

      projectsService.update.mockResolvedValue(mockProject);

      const result = await controller.update(
        mockUser,
        projectId,
        updateProjectDto,
      );

      expect(projectsService.update).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
        updateProjectDto,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, mockProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during update', async () => {
      const projectId = mockProject.id;
      const updateProjectDto: UpdateProjectDto = {
        name: 'Updated Name',
      };

      const error = new Error('Update failed');
      projectsService.update.mockRejectedValue(error);

      await expect(
        controller.update(mockUser, projectId, updateProjectDto),
      ).rejects.toThrow(error);
    });
  });

  describe('archive', () => {
    it('should archive a project successfully', async () => {
      const projectId = mockProject.id;
      const archivedProject = { ...mockProject, is_archived: true };

      projectsService.archive.mockResolvedValue(archivedProject);

      const result = await controller.archive(mockUser, projectId);

      expect(projectsService.archive).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, archivedProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during archiving', async () => {
      const projectId = mockProject.id;
      const error = new Error('Archive failed');
      projectsService.archive.mockRejectedValue(error);

      await expect(controller.archive(mockUser, projectId)).rejects.toThrow(
        error,
      );
    });
  });

  describe('unarchive', () => {
    it('should unarchive a project successfully', async () => {
      const projectId = mockProject.id;
      const unarchivedProject = { ...mockProject, is_archived: false };

      projectsService.unarchive.mockResolvedValue(unarchivedProject);

      const result = await controller.unarchive(mockUser, projectId);

      expect(projectsService.unarchive).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
      expect(result).toEqual(
        plainToInstance(ProjectResponseDto, unarchivedProject, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during unarchiving', async () => {
      const projectId = mockProject.id;
      const error = new Error('Unarchive failed');
      projectsService.unarchive.mockRejectedValue(error);

      await expect(controller.unarchive(mockUser, projectId)).rejects.toThrow(
        error,
      );
    });
  });

  describe('remove', () => {
    it('should delete a project successfully', async () => {
      const projectId = mockProject.id;

      projectsService.hardDelete.mockResolvedValue(undefined);

      await controller.remove(mockUser, projectId);

      expect(projectsService.hardDelete).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
    });

    it('should handle service errors during deletion', async () => {
      const projectId = mockProject.id;
      const error = new Error('Delete failed');
      projectsService.hardDelete.mockRejectedValue(error);

      await expect(controller.remove(mockUser, projectId)).rejects.toThrow(
        error,
      );
    });
  });

  describe('getMembers', () => {
    it('should return project members successfully', async () => {
      const projectId = mockProject.id;
      const mockMembers = [
        {
          id: 'member-1',
          userId: mockUser.id,
          projectId,
          role: 'ADMIN',
          joinedAt: new Date('2023-01-01T00:00:00.000Z'),
          user: {
            id: mockUser.id,
            email: mockUser.email,
            username: mockUser.username,
            firstName: mockUser.first_name,
            lastName: mockUser.last_name,
          },
        },
      ];

      projectsService.getMembers = jest.fn().mockResolvedValue(mockMembers);

      const result = await controller.getMembers(mockUser, projectId);

      expect(projectsService.getMembers).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
      expect(result).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            userId: mockMembers[0]!.userId,
            role: mockMembers[0]!.role,
          }),
        ]),
      );
    });

    it('should handle service errors when getting members', async () => {
      projectsService.getMembers = jest
        .fn()
        .mockRejectedValue(new Error('Failed to get members'));

      await expect(
        controller.getMembers(mockUser, mockProject.id),
      ).rejects.toThrow('Failed to get members');
    });
  });

  describe('addMember', () => {
    it('should add a new member to the project successfully', async () => {
      const projectId = mockProject.id;
      const addMemberDto = {
        user_id: 'new-member-id',
        role: 'MEMBER' as const,
      };
      const mockNewMember = {
        id: 'member-2',
        userId: addMemberDto.user_id,
        projectId,
        role: addMemberDto.role,
        joinedAt: new Date(),
        user: {
          id: addMemberDto.user_id,
          email: 'newmember@example.com',
          username: 'newmember',
          firstName: 'New',
          lastName: 'Member',
        },
      };

      projectsService.addMember = jest.fn().mockResolvedValue(mockNewMember);

      const result = await controller.addMember(
        mockUser,
        projectId,
        addMemberDto,
      );

      expect(projectsService.addMember).toHaveBeenCalledWith(
        projectId,
        addMemberDto,
        mockUser.id,
      );
      expect(result).toEqual(
        expect.objectContaining({
          userId: mockNewMember.userId,
          role: mockNewMember.role,
        }),
      );
    });

    it('should handle service errors when adding member', async () => {
      const addMemberDto = {
        user_id: 'new-member-id',
        role: 'MEMBER' as const,
      };

      projectsService.addMember = jest
        .fn()
        .mockRejectedValue(new Error('User not found'));

      await expect(
        controller.addMember(mockUser, mockProject.id, addMemberDto),
      ).rejects.toThrow('User not found');
    });
  });

  describe('updateMemberRole', () => {
    it('should update member role successfully', async () => {
      const projectId = mockProject.id;
      const memberId = 'member-id';
      const updateRoleDto = {
        role: 'ADMIN' as const,
      };
      const mockUpdatedMember = {
        id: memberId,
        userId: 'user-id',
        projectId,
        role: updateRoleDto.role,
        joinedAt: new Date(),
        user: {
          id: 'user-id',
          email: 'member@example.com',
          username: 'member',
          firstName: 'Member',
          lastName: 'User',
        },
      };

      projectsService.updateMemberRole = jest
        .fn()
        .mockResolvedValue(mockUpdatedMember);

      const result = await controller.updateMemberRole(
        mockUser,
        projectId,
        memberId,
        updateRoleDto,
      );

      expect(projectsService.updateMemberRole).toHaveBeenCalledWith(
        projectId,
        memberId,
        updateRoleDto,
        mockUser.id,
      );
      expect(result).toEqual(
        expect.objectContaining({
          role: updateRoleDto.role,
        }),
      );
    });

    it('should handle service errors when updating member role', async () => {
      const updateRoleDto = {
        role: 'ADMIN' as const,
      };

      projectsService.updateMemberRole = jest
        .fn()
        .mockRejectedValue(new Error('Member not found'));

      await expect(
        controller.updateMemberRole(
          mockUser,
          mockProject.id,
          'member-id',
          updateRoleDto,
        ),
      ).rejects.toThrow('Member not found');
    });
  });

  describe('removeMember', () => {
    it('should remove member from project successfully', async () => {
      const projectId = mockProject.id;
      const memberId = 'member-id';

      projectsService.removeMember = jest.fn().mockResolvedValue(undefined);

      await controller.removeMember(mockUser, projectId, memberId);

      expect(projectsService.removeMember).toHaveBeenCalledWith(
        projectId,
        memberId,
        mockUser.id,
      );
    });

    it('should handle service errors when removing member', async () => {
      projectsService.removeMember = jest
        .fn()
        .mockRejectedValue(new Error('Cannot remove project owner'));

      await expect(
        controller.removeMember(mockUser, mockProject.id, 'member-id'),
      ).rejects.toThrow('Cannot remove project owner');
    });
  });

  describe('exportProject', () => {
    it('should initiate project export successfully', async () => {
      const projectId = mockProject.id;
      const exportDto = {
        format: 'csv' as const,
      };
      const mockJobId = 'job-123';

      // Mock the service call that verifies access
      projectsService.findById.mockResolvedValue(mockProject);

      // Mock the queue add method with proper Job type
      const mockJob: Partial<Job> = {
        id: mockJobId,
        data: {
          userId: mockUser.id,
          filters: { projectId },
          format: exportDto.format,
        },
      };
      exportQueue.add.mockResolvedValue(mockJob as Job);

      const result = await controller.exportProject(
        mockUser,
        projectId,
        exportDto,
      );

      expect(projectsService.findById).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
      );
      expect(exportQueue.add).toHaveBeenCalledWith(
        'export-project-report',
        expect.objectContaining({
          userId: mockUser.id,
          filters: { projectId },
          format: exportDto.format,
        }),
        expect.any(Object),
      );
      expect(result).toEqual(
        expect.objectContaining({
          jobId: mockJobId,
          statusUrl: `/api/projects/${projectId}/export/${mockJobId}/status`,
        }),
      );
    });

    it('should handle errors when initiating export', async () => {
      const exportDto = {
        format: 'csv' as const,
      };

      // Mock the service call that verifies access
      projectsService.findById.mockResolvedValue(mockProject);

      // Mock the queue to throw an error
      exportQueue.add.mockRejectedValue(new Error('Queue service unavailable'));

      await expect(
        controller.exportProject(mockUser, mockProject.id, exportDto),
      ).rejects.toThrow('Queue service unavailable');
    });
  });

  describe('getProjectExportStatus', () => {
    it('should return export job status successfully', async () => {
      const projectId = mockProject.id;
      const jobId = 'job-123';
      const mockJobStatus = {
        id: jobId,
        status: 'completed',
        progress: 100,
        completedAt: new Date(),
        result: {
          filename: 'export.csv',
          filepath: '/exports/export.csv',
        },
      };

      const mockCompletedJob: Partial<Job> = {
        id: jobId,
        data: { userId: mockUser.id, filters: { projectId } },
        progress: jest.fn().mockReturnValue(100),
        isCompleted: jest.fn().mockReturnValue(true),
        isFailed: jest.fn().mockReturnValue(false),
        finishedOn: new Date().getTime(),
        returnvalue: mockJobStatus.result,
        failedReason: undefined,
        getState: jest.fn().mockResolvedValue('completed'),
        timestamp: Date.now(),
      };
      exportQueue.getJob.mockResolvedValue(mockCompletedJob as Job);

      const result = await controller.getProjectExportStatus(
        mockUser,
        projectId,
        jobId,
      );

      expect(exportQueue.getJob).toHaveBeenCalledWith(jobId);
      expect(result).toEqual(
        expect.objectContaining({
          jobId,
          status: 'completed',
          progress: 100,
        }),
      );
    });

    it('should handle job not found errors', async () => {
      const projectId = mockProject.id;
      const jobId = 'non-existent-job';

      exportQueue.getJob.mockResolvedValue(null);

      await expect(
        controller.getProjectExportStatus(mockUser, projectId, jobId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should handle failed export jobs', async () => {
      const projectId = mockProject.id;
      const jobId = 'job-123';

      exportQueue.getJob.mockResolvedValue(
        createMockJob({
          id: jobId,
          data: { userId: mockUser.id, filters: { projectId } },
          progress: jest.fn().mockReturnValue(50),
          isCompleted: jest.fn().mockReturnValue(false),
          isFailed: jest.fn().mockReturnValue(true),
          failedReason: 'Export failed due to database error',
          finishedOn: undefined,
          returnvalue: null,
          getState: jest.fn().mockResolvedValue('failed'),
          timestamp: Date.now(),
        }),
      );

      const result = await controller.getProjectExportStatus(
        mockUser,
        projectId,
        jobId,
      );

      expect(result).toEqual(
        expect.objectContaining({
          jobId,
          status: 'failed',
          error: 'Export failed due to database error',
        }),
      );
    });
  });

  describe('downloadProjectExport', () => {
    it('should return export file for download', async () => {
      const projectId = mockProject.id;
      const jobId = 'job-123';
      const mockFilePath = '/exports/project-export.csv';
      const mockResponse = createMockResponse({
        sendFile: jest.fn(
          (
            path: string,
            options: unknown,
            callback?: (error?: Error | null) => void,
          ) => {
            if (callback) callback(null);
          },
        ),
      });

      exportQueue.getJob.mockResolvedValue(
        createMockJob({
          id: jobId,
          data: { userId: mockUser.id, filters: { projectId } },
          isCompleted: jest.fn().mockReturnValue(true),
          returnvalue: {
            data: {
              filepath: mockFilePath,
              filename: 'project-export.csv',
              format: 'csv',
            },
          },
          getState: jest.fn().mockResolvedValue('completed'),
          progress: jest.fn().mockReturnValue(100),
          timestamp: Date.now(),
        }),
      );

      // Mock fs functions to simulate file exists
      (fs.access as jest.Mock).mockResolvedValue(undefined);
      (fs.readFile as jest.Mock).mockResolvedValue(
        Buffer.from('csv,data,test'),
      );

      const result = await controller.downloadProjectExport(
        mockUser,
        projectId,
        jobId,
        mockResponse,
      );

      expect(mockResponse.set).toHaveBeenCalledWith({
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="project-export.csv"',
        'Content-Length': '13',
      });
      expect(result).toBeDefined();
    });

    it('should handle export not ready errors', async () => {
      const projectId = mockProject.id;
      const jobId = 'job-123';
      const mockResponse = createMockResponse({
        sendFile: jest.fn(),
      });

      exportQueue.getJob.mockResolvedValue(
        createMockJob({
          id: jobId,
          data: { userId: mockUser.id, filters: { projectId } },
          isCompleted: jest.fn().mockReturnValue(false),
          returnvalue: null,
          getState: jest.fn().mockResolvedValue('active'),
          progress: jest.fn().mockReturnValue(50),
          timestamp: Date.now(),
        }),
      );

      await expect(
        controller.downloadProjectExport(
          mockUser,
          projectId,
          jobId,
          mockResponse,
        ),
      ).rejects.toThrow('Export file is not ready yet');
    });
  });
});
