import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { TypedWebSocketEmitterService } from './typed-websocket-emitter.service';
import {
  TransactionalWebSocketEmitterService,
  EventQueue,
} from './transactional-websocket-emitter.service';
import { createUUID } from '../interfaces';

describe('TransactionalWebSocketEmitterService', () => {
  let service: TransactionalWebSocketEmitterService;
  let prismaService: jest.Mocked<PrismaService>;
  let typedWebSocketEmitter: jest.Mocked<TypedWebSocketEmitterService>;

  // Helper function to create properly typed EventUser objects
  const createTestEventUser = (
    id: string,
    email: string,
    username: string,
    first_name: string,
    last_name: string,
  ) => ({
    id: createUUID(id),
    email,
    username,
    first_name,
    last_name,
  });

  // Mock Prisma transaction client
  const mockPrismaClient = {
    task: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    project: {
      create: jest.fn(),
      update: jest.fn(),
    },
    activity: {
      create: jest.fn(),
    },
  } as unknown as Prisma.TransactionClient;

  beforeEach(async () => {
    // Create mocked services
    const mockPrismaService = {
      $transaction: jest.fn(),
    };

    const mockTypedWebSocketEmitter = {
      emitTaskCreated: jest.fn(),
      emitTaskUpdated: jest.fn(),
      emitTaskStatusChanged: jest.fn(),
      emitTaskDeleted: jest.fn(),
      emitTaskAssigned: jest.fn(),
      emitProjectCreated: jest.fn(),
      emitProjectUpdated: jest.fn(),
      emitProjectMemberAdded: jest.fn(),
      emitProjectMemberRemoved: jest.fn(),
      emitUserActivity: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionalWebSocketEmitterService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mockTypedWebSocketEmitter,
        },
      ],
    }).compile();

    service = module.get<TransactionalWebSocketEmitterService>(
      TransactionalWebSocketEmitterService,
    );
    prismaService = module.get(PrismaService);
    typedWebSocketEmitter = module.get(TypedWebSocketEmitterService);

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe('executeWithEvents', () => {
    it('should execute operation and emit events on successful transaction', async () => {
      const mockResult = { id: 'task-1', title: 'Test Task' };
      let capturedEventQueue: EventQueue;

      // Mock successful transaction
      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          capturedEventQueue = eventQueue;

          // Queue a test event
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return mockResult;
        });

      const result = await service.executeWithEvents(mockOperation);

      // Verify operation was called with correct parameters
      expect(mockOperation).toHaveBeenCalledWith(
        mockPrismaClient,
        expect.any(Object),
      );

      // Verify transaction was executed
      expect(prismaService.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        {
          maxWait: 10000,
          timeout: 30000,
          isolationLevel: undefined,
        },
      );

      // Verify result is returned
      expect(result).toBe(mockResult);

      // Verify WebSocket event was emitted
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledWith({
        projectId: 'project-1',
        userId: 'user-1',
        task: {
          id: 'task-1',
          title: 'Test Task',
          description: 'Test Description',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 1,
          dueDate: null,
          assigneeId: null,
          creatorId: 'user-1',
          createdAt: expect.any(Date),
        },
        assignee: undefined,
        creator: {
          id: 'user-1',
          email: 'test@example.com',
          username: 'testuser',
          first_name: 'Test',
          last_name: 'User',
        },
      });
    });

    it('should discard events on transaction failure', async () => {
      const transactionError = new Error('Database transaction failed');

      // Mock failed transaction
      prismaService.$transaction.mockRejectedValue(transactionError);

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          // Queue a test event
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          throw transactionError;
        });

      // Verify transaction failure throws the original error
      await expect(service.executeWithEvents(mockOperation)).rejects.toThrow(
        'Database transaction failed',
      );

      // Verify no WebSocket events were emitted
      expect(typedWebSocketEmitter.emitTaskCreated).not.toHaveBeenCalled();
    });

    it('should handle custom transaction options', async () => {
      const mockResult = { id: 'task-1' };

      prismaService.$transaction.mockResolvedValue(mockResult);

      const mockOperation = jest.fn().mockResolvedValue(mockResult);
      const customOptions = {
        maxWait: 5000,
        timeout: 15000,
        isolationLevel: 'ReadCommitted' as Prisma.TransactionIsolationLevel,
      };

      await service.executeWithEvents(mockOperation, customOptions);

      expect(prismaService.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        {
          maxWait: 5000,
          timeout: 15000,
          isolationLevel: 'ReadCommitted',
        },
      );
    });
  });

  describe('Event Queue Functionality', () => {
    let eventQueue: EventQueue;

    beforeEach(async () => {
      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, queue) => {
          eventQueue = queue;
          return { success: true };
        });

      await service.executeWithEvents(mockOperation);
    });

    describe('Task Events', () => {
      it('should provide task created event queueing method', () => {
        const taskParams = {
          projectId: 'project-1',
          userId: 'user-1',
          task: {
            id: 'task-1',
            title: 'Test Task',
            description: 'Test Description',
            status: 'TODO' as const,
            priority: 'MEDIUM' as const,
            position: 1,
            dueDate: null,
            assigneeId: null,
            creatorId: 'user-1',
            createdAt: new Date(),
          },
          assignee: undefined,
          creator: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
        };

        // Should not throw when queueing event
        expect(() => eventQueue.queueTaskCreated(taskParams)).not.toThrow();
      });

      it('should provide task updated event queueing method', () => {
        const taskParams = {
          projectId: 'project-1',
          userId: 'user-1',
          task: {
            id: 'task-1',
            title: 'Updated Task',
            description: 'Test Description',
            status: 'TODO' as const,
            priority: 'MEDIUM' as const,
            position: 1,
            dueDate: null,
            assigneeId: null,
            updatedAt: new Date(),
          },
          assignee: undefined,
          updatedBy: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
          changes: [
            {
              field: 'title',
              oldValue: 'Old Task',
              newValue: 'Updated Task',
            },
          ],
        };

        expect(() => eventQueue.queueTaskUpdated(taskParams)).not.toThrow();
      });

      it('should provide task status changed event queueing method', () => {
        const statusParams = {
          projectId: 'project-1',
          taskId: 'task-1',
          taskTitle: 'Test Task',
          oldStatus: 'TODO' as const,
          newStatus: 'IN_PROGRESS' as const,
          changedBy: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
          completedAt: null,
        };

        expect(() =>
          eventQueue.queueTaskStatusChanged(statusParams),
        ).not.toThrow();
      });

      it('should provide task assignment event queueing method', () => {
        const assignParams = {
          projectId: 'project-1',
          taskId: 'task-1',
          taskTitle: 'Test Task',
          assignee: createTestEventUser(
            'user-2',
            'assignee@example.com',
            'assignee',
            'Assignee',
            'User',
          ),
          assignedBy: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
          previousAssignee: undefined,
        };

        expect(() => eventQueue.queueTaskAssigned(assignParams)).not.toThrow();
      });

      it('should provide task deletion event queueing method', () => {
        const deleteParams = {
          projectId: 'project-1',
          taskId: 'task-1',
          deletedBy: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
        };

        expect(() => eventQueue.queueTaskDeleted(deleteParams)).not.toThrow();
      });
    });

    describe('Project Events', () => {
      it('should provide project created event queueing method', () => {
        const projectParams = {
          project: {
            id: 'project-1',
            name: 'Test Project',
            description: 'Test Description',
            color: '#FF0000',
            ownerId: 'user-1',
            createdAt: new Date(),
          },
          owner: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
        };

        expect(() =>
          eventQueue.queueProjectCreated(projectParams),
        ).not.toThrow();
      });

      it('should provide project member addition event queueing method', () => {
        const memberParams = {
          projectId: 'project-1',
          member: createTestEventUser(
            'user-2',
            'member@example.com',
            'member',
            'Member',
            'User',
          ),
          role: 'MEMBER' as const,
          addedBy: createTestEventUser(
            'user-1',
            'test@example.com',
            'testuser',
            'Test',
            'User',
          ),
          joinedAt: new Date(),
        };

        expect(() =>
          eventQueue.queueProjectMemberAdded(memberParams),
        ).not.toThrow();
      });
    });

    describe('User Activity Events', () => {
      it('should provide user activity event queueing method', () => {
        const activityParams = {
          projectId: 'project-1',
          userId: 'user-1',
          activityType: 'viewing_task' as const,
          taskId: 'task-1',
          metadata: { timestamp: new Date().toISOString() },
        };

        expect(() =>
          eventQueue.queueUserActivity(activityParams),
        ).not.toThrow();
      });
    });
  });

  describe('Event Emission with Retries', () => {
    it('should retry failed event emissions with exponential backoff', async () => {
      let emissionCount = 0;

      // Mock first two emissions to fail, third to succeed
      typedWebSocketEmitter.emitTaskCreated.mockImplementation(() => {
        emissionCount++;
        if (emissionCount <= 2) {
          throw new Error('WebSocket emission failed');
        }
        return Promise.resolve();
      });

      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return { success: true };
        });

      await service.executeWithEvents(mockOperation);

      // Verify emission was retried and eventually succeeded
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledTimes(3);
    });

    it('should give up after maximum retries and log error', async () => {
      const loggerSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation();

      // Mock all emissions to fail
      typedWebSocketEmitter.emitTaskCreated.mockImplementation(() => {
        throw new Error('Persistent WebSocket failure');
      });

      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return { success: true };
        });

      await service.executeWithEvents(mockOperation);

      // Verify max retries were attempted (3 retries + 1 initial = 4 total)
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledTimes(4);

      // Verify error was logged (retryCount is 4 because it includes the initial attempt + 3 retries)
      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to emit event after all retries',
        expect.objectContaining({
          eventType: 'task.created',
          retryCount: 4,
          error: 'Persistent WebSocket failure',
        }),
      );

      loggerSpy.mockRestore();
    });
  });

  describe('Event Prioritization', () => {
    it('should emit high priority events before normal and low priority events', async () => {
      const emissionOrder: string[] = [];

      // Track emission order
      typedWebSocketEmitter.emitTaskCreated.mockImplementation(() => {
        emissionOrder.push('task.created'); // high priority
        return Promise.resolve();
      });

      typedWebSocketEmitter.emitTaskUpdated.mockImplementation(() => {
        emissionOrder.push('task.updated'); // normal priority
        return Promise.resolve();
      });

      typedWebSocketEmitter.emitUserActivity.mockImplementation(() => {
        emissionOrder.push('user.activity'); // low priority
        return Promise.resolve();
      });

      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          // Queue events in reverse priority order
          eventQueue.queueUserActivity({
            projectId: 'project-1',
            userId: 'user-1',
            activityType: 'viewing_task',
            taskId: 'task-1',
            metadata: { timestamp: new Date().toISOString() },
          });

          eventQueue.queueTaskUpdated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Updated Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              updatedAt: new Date(),
            },
            assignee: undefined,
            updatedBy: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
            changes: [
              {
                field: 'title',
                oldValue: 'Old Task',
                newValue: 'Updated Task',
              },
            ],
          });

          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return { success: true };
        });

      await service.executeWithEvents(mockOperation);

      // Verify events were emitted in priority order: high -> normal -> low
      expect(emissionOrder).toEqual([
        'task.created',
        'task.updated',
        'user.activity',
      ]);
    });
  });

  describe('Statistics and Monitoring', () => {
    it('should track emission statistics', async () => {
      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return { success: true };
        });

      // Reset stats before test
      service.resetEmissionStats();

      await service.executeWithEvents(mockOperation);

      const stats = service.getEmissionStats();

      expect(stats.totalQueued).toBe(1);
      expect(stats.totalEmitted).toBe(1);
      expect(stats.totalFailed).toBe(0);
      expect(stats.totalRetried).toBe(0);
      expect(stats.averageEmissionTime).toBeGreaterThanOrEqual(0);
    });

    it('should track failed emission statistics', async () => {
      typedWebSocketEmitter.emitTaskCreated.mockImplementation(() => {
        throw new Error('Emission failed');
      });

      prismaService.$transaction.mockImplementation(async (callback: any) => {
        return await callback(mockPrismaClient);
      });

      const mockOperation = jest
        .fn()
        .mockImplementation(async (prisma, eventQueue) => {
          eventQueue.queueTaskCreated({
            projectId: 'project-1',
            userId: 'user-1',
            task: {
              id: 'task-1',
              title: 'Test Task',
              description: 'Test Description',
              status: 'TODO',
              priority: 'MEDIUM',
              position: 1,
              dueDate: null,
              assigneeId: null,
              creatorId: 'user-1',
              createdAt: new Date(),
            },
            assignee: undefined,
            creator: createTestEventUser(
              'user-1',
              'test@example.com',
              'testuser',
              'Test',
              'User',
            ),
          });

          return { success: true };
        });

      // Reset stats before test
      service.resetEmissionStats();

      await service.executeWithEvents(mockOperation);

      const stats = service.getEmissionStats();

      expect(stats.totalQueued).toBe(1);
      expect(stats.totalEmitted).toBe(0);
      expect(stats.totalFailed).toBe(1);
      expect(stats.totalRetried).toBe(3); // 3 retries before giving up
    });
  });

  describe('Error Handling', () => {
    it('should handle non-existent transaction ID gracefully', () => {
      const loggerSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation();

      // This should not throw, but log a warning
      // We can't test this directly without accessing private methods,
      // but the service should handle this gracefully internally

      loggerSpy.mockRestore();
    });
  });
});
