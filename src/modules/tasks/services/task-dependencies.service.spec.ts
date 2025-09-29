import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { TaskDependenciesService } from './task-dependencies.service';
import { PrismaService } from '@database/prisma.service';
import type { Task, TaskDependency, TaskStatus } from '@prisma/client';

describe('TaskDependenciesService', () => {
  let service: TaskDependenciesService;
  let prisma: PrismaService;

  const mockTask: Task = {
    id: 'task-1',
    title: 'Test Task',
    description: null,
    status: 'TODO' as TaskStatus,
    priority: 'MEDIUM',
    position: 1,
    due_date: null,
    completed_at: null,
    is_archived: false,
    created_at: new Date(),
    updated_at: new Date(),
    project_id: 'project-1',
    assignee_id: null,
    creator_id: 'user-1',
    parent_id: null,
    recurring_pattern_id: null,
  };

  const mockDependencyTask: Task = {
    ...mockTask,
    id: 'dep-task-1',
    title: 'Dependency Task',
  };

  const mockUser = {
    id: 'user-1',
    email: 'test@example.com',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
  };

  const mockTaskDependency: TaskDependency = {
    id: 'dependency-1',
    task_id: 'task-1',
    depends_on_id: 'dep-task-1',
    created_at: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskDependenciesService,
        {
          provide: PrismaService,
          useValue: {
            task: {
              findFirst: jest.fn(),
              findUnique: jest.fn(),
              findMany: jest.fn(),
              update: jest.fn(),
            },
            taskDependency: {
              findMany: jest.fn(),
              create: jest.fn(),
              deleteMany: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<TaskDependenciesService>(TaskDependenciesService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('addDependencies', () => {
    it('should add dependencies successfully', async () => {
      const dependencyIds = ['dep-task-1', 'dep-task-2'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.task.findMany as jest.Mock).mockResolvedValueOnce([
        { ...mockDependencyTask, id: 'dep-task-1' },
        { ...mockDependencyTask, id: 'dep-task-2' },
      ]);

      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([]);

      (prisma.taskDependency.create as jest.Mock)
        .mockResolvedValueOnce({
          ...mockTaskDependency,
          depends_on_id: 'dep-task-1',
        })
        .mockResolvedValueOnce({
          ...mockTaskDependency,
          depends_on_id: 'dep-task-2',
        });

      // Mock checkForCycle to return false (no cycle)
      jest.spyOn(service as any, 'checkForCycle').mockResolvedValue(false);

      const result = await service.addDependencies(
        'task-1',
        dependencyIds,
        userId,
      );

      expect(result).toHaveLength(2);
      expect(prisma.taskDependency.create).toHaveBeenCalledTimes(2);
    });

    it('should throw BadRequestException for self-dependency', async () => {
      const dependencyIds = ['task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      await expect(
        service.addDependencies('task-1', dependencyIds, userId),
      ).rejects.toThrow(
        new BadRequestException('A task cannot depend on itself'),
      );
    });

    it('should throw BadRequestException for dependencies not in same project', async () => {
      const dependencyIds = ['dep-task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.task.findMany as jest.Mock).mockResolvedValueOnce([]);

      await expect(
        service.addDependencies('task-1', dependencyIds, userId),
      ).rejects.toThrow(
        new BadRequestException(
          'Some dependencies do not exist or are not in the same project',
        ),
      );
    });

    it('should throw ConflictException for circular dependency', async () => {
      const dependencyIds = ['dep-task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.task.findMany as jest.Mock).mockResolvedValueOnce([
        mockDependencyTask,
      ]);

      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([]);

      // Mock checkForCycle to return true (cycle detected)
      jest.spyOn(service as any, 'checkForCycle').mockResolvedValue(true);

      await expect(
        service.addDependencies('task-1', dependencyIds, userId),
      ).rejects.toThrow(ConflictException);
    });

    it('should skip existing dependencies', async () => {
      const dependencyIds = ['dep-task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.task.findMany as jest.Mock).mockResolvedValueOnce([
        mockDependencyTask,
      ]);

      // Return existing dependency
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        mockTaskDependency,
      ]);

      const result = await service.addDependencies(
        'task-1',
        dependencyIds,
        userId,
      );

      expect(result).toHaveLength(1);
      expect(prisma.taskDependency.create).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when task not found', async () => {
      const dependencyIds = ['dep-task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);

      await expect(
        service.addDependencies('task-1', dependencyIds, userId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeDependencies', () => {
    it('should remove dependencies successfully', async () => {
      const dependencyIds = ['dep-task-1', 'dep-task-2'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.taskDependency.deleteMany as jest.Mock).mockResolvedValueOnce({
        count: 2,
      });

      const result = await service.removeDependencies(
        'task-1',
        dependencyIds,
        userId,
      );

      expect(result).toEqual({ count: 2 });
      expect(prisma.taskDependency.deleteMany).toHaveBeenCalledWith({
        where: {
          task_id: 'task-1',
          depends_on_id: { in: dependencyIds },
        },
      });
    });

    it('should throw NotFoundException when task not found', async () => {
      const dependencyIds = ['dep-task-1'];
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);

      await expect(
        service.removeDependencies('task-1', dependencyIds, userId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getDependencies', () => {
    it('should return task dependencies', async () => {
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on: {
            ...mockDependencyTask,
            assignee: mockUser,
          },
        },
      ]);

      const result = await service.getDependencies('task-1', userId);

      expect(result).toHaveLength(1);
      expect(result[0]).toBeDefined();
      expect(result[0]!.id).toBe('dep-task-1');
      expect(prisma.taskDependency.findMany).toHaveBeenCalledWith({
        where: { task_id: 'task-1' },
        include: {
          depends_on: {
            include: {
              assignee: {
                select: {
                  id: true,
                  email: true,
                  username: true,
                  first_name: true,
                  last_name: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: new Date('asc') },
      });
    });

    it('should throw NotFoundException when task not found', async () => {
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);

      await expect(service.getDependencies('task-1', userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getDependents', () => {
    it('should return task dependents', async () => {
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          task: {
            ...mockTask,
            id: 'dependent-task-1',
            assignee: mockUser,
          },
        },
      ]);

      const result = await service.getDependents('task-1', userId);

      expect(result).toHaveLength(1);
      expect(result[0]).toBeDefined();
      expect(result[0]!.id).toBe('dependent-task-1');
      expect(prisma.taskDependency.findMany).toHaveBeenCalledWith({
        where: { depends_on_id: 'task-1' },
        include: {
          task: {
            include: {
              assignee: {
                select: {
                  id: true,
                  email: true,
                  username: true,
                  first_name: true,
                  last_name: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: new Date('asc') },
      });
    });

    it('should throw NotFoundException when task not found', async () => {
      const userId = 'user-1';

      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);

      await expect(service.getDependents('task-1', userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('canCompleteTask', () => {
    it('should return true when all dependencies are completed', async () => {
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-1',
            title: 'Dependency Task',
            status: 'COMPLETED' as TaskStatus,
          },
        },
      ]);

      const result = await service.canCompleteTask('task-1');

      expect(result.canComplete).toBe(true);
      expect(result.blockingTasks).toHaveLength(0);
    });

    it('should return false with blocking tasks when dependencies are not completed', async () => {
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-1',
            title: 'Dependency Task 1',
            status: 'COMPLETED' as TaskStatus,
          },
        },
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-2',
            title: 'Dependency Task 2',
            status: 'IN_PROGRESS' as TaskStatus,
          },
        },
      ]);

      const result = await service.canCompleteTask('task-1');

      expect(result.canComplete).toBe(false);
      expect(result.blockingTasks).toHaveLength(1);
      expect(result.blockingTasks[0]).toBeDefined();
      expect(result.blockingTasks[0]!.id).toBe('dep-task-2');
      expect(result.blockingTasks[0]!.status).toBe('IN_PROGRESS');
    });

    it('should return true when task has no dependencies', async () => {
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([]);

      const result = await service.canCompleteTask('task-1');

      expect(result.canComplete).toBe(true);
      expect(result.blockingTasks).toHaveLength(0);
    });
  });

  describe('getDependencyChain', () => {
    it('should return full dependency chain', async () => {
      const visited = new Set<string>();

      // First call for task-1
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on_id: 'dep-task-1',
          depends_on: {
            ...mockDependencyTask,
            id: 'dep-task-1',
            assignee: mockUser,
          },
        },
      ]);

      // Second call for dep-task-1
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on_id: 'dep-task-2',
          depends_on: {
            ...mockDependencyTask,
            id: 'dep-task-2',
            title: 'Deep Dependency',
            assignee: mockUser,
          },
        },
      ]);

      // Third call for dep-task-2 (no more dependencies)
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([]);

      const result = await service.getDependencyChain('task-1', visited);

      expect(result).toHaveLength(2);
      expect(result[0]).toBeDefined();
      expect(result[1]).toBeDefined();
      expect(result[0]!.id).toBe('dep-task-1');
      expect(result[1]!.id).toBe('dep-task-2');
    });

    it('should handle circular dependencies gracefully', async () => {
      const visited = new Set<string>(['task-1']);

      const result = await service.getDependencyChain('task-1', visited);

      expect(result).toHaveLength(0);
      expect(prisma.taskDependency.findMany).not.toHaveBeenCalled();
    });

    it('should remove duplicates in dependency chain', async () => {
      const visited = new Set<string>();

      // Mock a scenario where the same dependency appears multiple times
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on_id: 'dep-task-1',
          depends_on: {
            ...mockDependencyTask,
            id: 'dep-task-1',
            assignee: mockUser,
          },
        },
        {
          ...mockTaskDependency,
          depends_on_id: 'dep-task-2',
          depends_on: {
            ...mockDependencyTask,
            id: 'dep-task-2',
            assignee: mockUser,
          },
        },
      ]);

      // dep-task-1 has no dependencies
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([]);

      // dep-task-2 depends on dep-task-1 (already in chain)
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on_id: 'dep-task-1',
          depends_on: {
            ...mockDependencyTask,
            id: 'dep-task-1',
            assignee: mockUser,
          },
        },
      ]);

      const result = await service.getDependencyChain('task-1', visited);

      // Should have dep-task-1 and dep-task-2, but dep-task-1 should appear only once
      expect(result).toHaveLength(2);
      const ids = result.map(t => t.id);
      expect(ids).toEqual(['dep-task-1', 'dep-task-2']);
    });
  });

  describe('validateDependenciesForStatusChange', () => {
    it('should not throw when changing to non-COMPLETED status', async () => {
      await expect(
        service.validateDependenciesForStatusChange(
          'task-1',
          'IN_PROGRESS' as TaskStatus,
        ),
      ).resolves.not.toThrow();

      expect(prisma.taskDependency.findMany).not.toHaveBeenCalled();
    });

    it('should not throw when all dependencies are completed', async () => {
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-1',
            title: 'Dependency Task',
            status: 'COMPLETED' as TaskStatus,
          },
        },
      ]);

      await expect(
        service.validateDependenciesForStatusChange(
          'task-1',
          'COMPLETED' as TaskStatus,
        ),
      ).resolves.not.toThrow();
    });

    it('should throw BadRequestException when dependencies are not completed', async () => {
      (prisma.taskDependency.findMany as jest.Mock).mockResolvedValueOnce([
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-1',
            title: 'Dependency Task 1',
            status: 'TODO' as TaskStatus,
          },
        },
        {
          ...mockTaskDependency,
          depends_on: {
            id: 'dep-task-2',
            title: 'Dependency Task 2',
            status: 'IN_PROGRESS' as TaskStatus,
          },
        },
      ]);

      await expect(
        service.validateDependenciesForStatusChange(
          'task-1',
          'COMPLETED' as TaskStatus,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Cannot complete task. The following dependencies must be completed first: "Dependency Task 1" (TODO), "Dependency Task 2" (IN_PROGRESS)',
        ),
      );
    });
  });

  describe('checkForCycle (private method)', () => {
    it('should detect a direct cycle', async () => {
      // Mock task-1 depends on dep-task-1
      (prisma.taskDependency.findMany as jest.Mock)
        .mockResolvedValueOnce([
          { depends_on_id: 'task-1' }, // dep-task-1 depends on task-1 (cycle!)
        ])
        .mockResolvedValueOnce([]); // task-1 has no other dependencies

      const result = await (service as any).checkForCycle(
        'dep-task-1',
        'task-1',
      );

      expect(result).toBe(true);
    });

    it('should detect an indirect cycle', async () => {
      // Chain: dep-task-1 -> dep-task-2 -> task-1
      (prisma.taskDependency.findMany as jest.Mock)
        .mockResolvedValueOnce([
          { depends_on_id: 'dep-task-2' }, // dep-task-1 depends on dep-task-2
        ])
        .mockResolvedValueOnce([
          { depends_on_id: 'task-1' }, // dep-task-2 depends on task-1 (cycle!)
        ]);

      const result = await (service as any).checkForCycle(
        'dep-task-1',
        'task-1',
      );

      expect(result).toBe(true);
    });

    it('should return false when no cycle exists', async () => {
      (prisma.taskDependency.findMany as jest.Mock)
        .mockResolvedValueOnce([{ depends_on_id: 'dep-task-2' }])
        .mockResolvedValueOnce([{ depends_on_id: 'dep-task-3' }])
        .mockResolvedValueOnce([]); // dep-task-3 has no dependencies

      const result = await (service as any).checkForCycle(
        'dep-task-1',
        'task-1',
      );

      expect(result).toBe(false);
    });
  });

  describe('validateTaskAccess (private method)', () => {
    it('should return task when user is project owner', async () => {
      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      const result = await (service as any).validateTaskAccess(
        'task-1',
        'user-1',
      );

      expect(result).toEqual({
        ...mockTask,
        project: { id: 'project-1' },
      });
    });

    it('should return task when user is project member', async () => {
      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
        ...mockTask,
        project: { id: 'project-1' },
      });

      const result = await (service as any).validateTaskAccess(
        'task-1',
        'member-1',
      );

      expect(result).toEqual({
        ...mockTask,
        project: { id: 'project-1' },
      });
    });

    it('should throw NotFoundException when task not found', async () => {
      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);

      await expect(
        (service as any).validateTaskAccess('task-1', 'user-1'),
      ).rejects.toThrow(
        new NotFoundException('Task not found or you do not have access to it'),
      );
    });
  });
});
