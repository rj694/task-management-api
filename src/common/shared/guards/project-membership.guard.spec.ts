import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ExecutionContext,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { v4 as uuidv4 } from 'uuid';

import { ProjectMembershipGuard } from './project-membership.guard';
import type { IProjectAccessService } from '../../interfaces';

describe('ProjectMembershipGuard', () => {
  let guard: ProjectMembershipGuard;
  let mockProjectAccessService: jest.Mocked<IProjectAccessService>;
  let mockModuleRef: jest.Mocked<ModuleRef>;
  let mockExecutionContext: jest.Mocked<ExecutionContext>;

  const mockUser = {
    id: uuidv4(),
    email: 'test@example.com',
    firstName: 'Test',
    lastName: 'User',
  };

  const mockProject = {
    id: uuidv4(),
    name: 'Test Project',
  };

  beforeEach(async () => {
    // Mock ProjectAccessService
    mockProjectAccessService = {
      hasAccess: jest.fn(),
      exists: jest.fn(),
    } as jest.Mocked<IProjectAccessService>;

    // Mock ModuleRef
    mockModuleRef = {
      get: jest.fn().mockReturnValue(mockProjectAccessService),
    } as unknown as jest.Mocked<ModuleRef>;

    // Create test module
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectMembershipGuard,
        {
          provide: ModuleRef,
          useValue: mockModuleRef,
        },
      ],
    }).compile();

    guard = module.get<ProjectMembershipGuard>(ProjectMembershipGuard);

    // Mock ExecutionContext
    mockExecutionContext = {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn(),
      }),
    } as unknown as jest.Mocked<ExecutionContext>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('canActivate', () => {
    describe('Project ID from params.id', () => {
      it('should allow access when user has project access via params.id', async () => {
        const mockRequest = {
          user: mockUser,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(true);

        const result = await guard.canActivate(mockExecutionContext);

        expect(result).toBe(true);
        expect(mockProjectAccessService.hasAccess).toHaveBeenCalledWith(
          mockProject.id,
          mockUser.id,
        );
      });

      it('should throw NotFoundException when project does not exist via params.id', async () => {
        const mockRequest = {
          user: mockUser,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(false);
        mockProjectAccessService.exists.mockResolvedValue(false);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          NotFoundException,
        );
        expect(mockProjectAccessService.exists).toHaveBeenCalledWith(
          mockProject.id,
        );
      });
    });

    describe('Project ID from params.projectId', () => {
      it('should allow access when user has project access via params.projectId', async () => {
        const mockRequest = {
          user: mockUser,
          params: { projectId: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(true);

        const result = await guard.canActivate(mockExecutionContext);

        expect(result).toBe(true);
        expect(mockProjectAccessService.hasAccess).toHaveBeenCalledWith(
          mockProject.id,
          mockUser.id,
        );
      });

      it('should throw ForbiddenException when user lacks access via params.projectId', async () => {
        const mockRequest = {
          user: mockUser,
          params: { projectId: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(false);
        mockProjectAccessService.exists.mockResolvedValue(true);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          new ForbiddenException('You do not have access to this project'),
        );
      });
    });

    describe('Project ID from body.projectId', () => {
      it('should allow access when user has project access via body.projectId', async () => {
        const mockRequest = {
          user: mockUser,
          params: {},
          body: { projectId: mockProject.id },
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(true);

        const result = await guard.canActivate(mockExecutionContext);

        expect(result).toBe(true);
        expect(mockProjectAccessService.hasAccess).toHaveBeenCalledWith(
          mockProject.id,
          mockUser.id,
        );
      });
    });

    describe('Parameter precedence', () => {
      it('should prioritise params.id over params.projectId', async () => {
        const paramsId = uuidv4();
        const paramsProjectId = uuidv4();

        const mockRequest = {
          user: mockUser,
          params: { id: paramsId, projectId: paramsProjectId },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(true);

        await guard.canActivate(mockExecutionContext);

        expect(mockProjectAccessService.hasAccess).toHaveBeenCalledWith(
          paramsId,
          mockUser.id,
        );
      });

      it('should prioritise params.projectId over body.projectId', async () => {
        const paramsProjectId = uuidv4();
        const bodyProjectId = uuidv4();

        const mockRequest = {
          user: mockUser,
          params: { projectId: paramsProjectId },
          body: { projectId: bodyProjectId },
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockResolvedValue(true);

        await guard.canActivate(mockExecutionContext);

        expect(mockProjectAccessService.hasAccess).toHaveBeenCalledWith(
          paramsProjectId,
          mockUser.id,
        );
      });
    });

    describe('Error cases', () => {
      it('should throw ForbiddenException when user is not authenticated', async () => {
        const mockRequest = {
          user: null,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          new ForbiddenException('User not authenticated'),
        );
      });

      it('should throw ForbiddenException when project ID is missing', async () => {
        const mockRequest = {
          user: mockUser,
          params: {},
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          new ForbiddenException('Project ID is required'),
        );
      });

      it('should throw BadRequestException for invalid UUID format', async () => {
        const invalidId = 'invalid-uuid';
        const mockRequest = {
          user: mockUser,
          params: { id: invalidId },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          new BadRequestException('Project ID must be a valid UUID'),
        );
      });
    });

    describe('Service availability', () => {
      it('should throw ForbiddenException when ProjectAccessService is not available', async () => {
        const mockRequest = {
          user: mockUser,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);

        mockModuleRef.get.mockImplementation(() => {
          throw new Error('Service not found');
        });

        const guardWithFailingService = new ProjectMembershipGuard(
          mockModuleRef,
        );

        await expect(
          guardWithFailingService.canActivate(mockExecutionContext),
        ).rejects.toThrow(
          new ForbiddenException('Project access validation is not available'),
        );
      });
    });

    describe('Database error handling', () => {
      it('should throw NotFoundException for unexpected database errors', async () => {
        const mockRequest = {
          user: mockUser,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        mockProjectAccessService.hasAccess.mockRejectedValue(
          new Error('Database connection failed'),
        );

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should preserve specific exceptions (ForbiddenException)', async () => {
        const mockRequest = {
          user: mockUser,
          params: { id: mockProject.id },
          body: {},
        };

        mockExecutionContext.switchToHttp().getRequest = jest
          .fn()
          .mockReturnValue(mockRequest);
        const specificError = new ForbiddenException('Specific error');
        mockProjectAccessService.hasAccess.mockRejectedValue(specificError);

        await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
          specificError,
        );
      });
    });
  });
});
