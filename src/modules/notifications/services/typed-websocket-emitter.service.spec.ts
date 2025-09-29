import { Test, TestingModule } from '@nestjs/testing';
import { TaskStatus, Priority, ProjectRole } from '@prisma/client';
import { TypedWebSocketEmitterService } from './typed-websocket-emitter.service';
import { WebSocketEventService } from './websocket-event.service';
import { createUUID } from '../interfaces';

describe('TypedWebSocketEmitterService', () => {
  let service: TypedWebSocketEmitterService;
  let webSocketEventService: jest.Mocked<WebSocketEventService>;

  const mockUser = {
    id: createUUID('user-123'),
    email: 'user@example.com',
    firstName: 'John',
    lastName: 'Doe',
  };

  const mockAssignee = {
    id: createUUID('assignee-456'),
    email: 'assignee@example.com',
    first_name: 'Jane',
    last_name: 'Smith',
  };

  beforeEach(async () => {
    const mockWebSocketEventService = {
      emitToProject: jest.fn(),
      emitToUser: jest.fn(),
      emitToAll: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TypedWebSocketEmitterService,
        {
          provide: WebSocketEventService,
          useValue: mockWebSocketEventService,
        },
      ],
    }).compile();

    service = module.get<TypedWebSocketEmitterService>(
      TypedWebSocketEmitterService,
    );
    webSocketEventService = module.get(WebSocketEventService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('Task Events', () => {
    describe('emitTaskCreated', () => {
      it('should emit task created event to project', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: createUUID('project-123'),
          userId: createUUID('user-123'),
          task: {
            id: createUUID('task-456'),
            title: 'Test Task',
            description: 'Task description',
            status: TaskStatus.TODO,
            priority: Priority.HIGH,
            position: 1.0,
            dueDate: mockDate,
            assigneeId: createUUID('assignee-456'),
            creatorId: createUUID('user-123'),
            createdAt: mockDate,
          },
          assignee: mockAssignee,
          creator: mockUser,
        };

        service.emitTaskCreated(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.created',
          expect.objectContaining({
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            task: expect.objectContaining({
              id: createUUID('task-456'),
              title: 'Test Task',
              description: 'Task description',
              status: TaskStatus.TODO,
              priority: Priority.HIGH,
              position: 1.0,
              projectId: 'project-123',
              assigneeId: createUUID('assignee-456'),
              creatorId: createUUID('user-123'),
              dueDate: mockISOString,
              createdAt: mockISOString,
            }),
            assignee: mockAssignee,
            creator: mockUser,
          }),
        );
      });

      it('should handle task without assignee or due date', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: createUUID('project-123'),
          userId: createUUID('user-123'),
          task: {
            id: createUUID('task-456'),
            title: 'Test Task',
            status: TaskStatus.TODO,
            priority: Priority.MEDIUM,
            position: 1.0,
            assigneeId: null,
            dueDate: null,
            creatorId: createUUID('user-123'),
            createdAt: mockDate,
          },
          creator: mockUser,
        };

        service.emitTaskCreated(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.created',
          expect.objectContaining({
            task: expect.objectContaining({
              assigneeId: undefined,
              dueDate: undefined,
            }),
            assignee: undefined,
          }),
        );
      });
    });

    describe('emitTaskUpdated', () => {
      it('should emit task updated event with changes', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: createUUID('project-123'),
          userId: createUUID('user-123'),
          task: {
            id: createUUID('task-456'),
            title: 'Updated Task',
            description: 'Updated description',
            status: TaskStatus.IN_PROGRESS,
            priority: Priority.HIGH,
            position: 2.0,
            dueDate: mockDate,
            assigneeId: createUUID('assignee-456'),
            updatedAt: mockDate,
          },
          assignee: mockAssignee,
          updatedBy: mockUser,
          changes: [
            { field: 'title', oldValue: 'Old Title', newValue: 'Updated Task' },
            {
              field: 'status',
              oldValue: TaskStatus.TODO,
              newValue: TaskStatus.IN_PROGRESS,
            },
          ],
        };

        service.emitTaskUpdated(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.updated',
          expect.objectContaining({
            task: expect.objectContaining({
              id: createUUID('task-456'),
              title: 'Updated Task',
              status: TaskStatus.IN_PROGRESS,
              dueDate: mockISOString,
              updatedAt: mockISOString,
            }),
            updatedBy: mockUser,
            changes: params.changes,
          }),
        );
      });
    });

    describe('emitTaskDeleted', () => {
      it('should emit task deleted event', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          deletedBy: mockUser,
        };

        service.emitTaskDeleted(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.deleted',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            taskId: createUUID('task-456'),
            deletedBy: mockUser,
          },
        );
      });
    });

    describe('emitTaskAssigned', () => {
      it('should emit task assigned event to both project and assignee', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          taskTitle: 'Test Task',
          assignee: mockAssignee,
          assignedBy: mockUser,
          previousAssignee: {
            id: createUUID('old-user'),
            email: 'old@example.com',
          },
        };

        service.emitTaskAssigned(params);

        const expectedEventData = {
          timestamp: mockISOString,
          userId: 'user-123',
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          taskTitle: 'Test Task',
          assignee: mockAssignee,
          assignedBy: mockUser,
          previousAssignee: params.previousAssignee,
        };

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.assigned',
          expectedEventData,
        );

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'assignee-456',
          'task.assigned',
          expectedEventData,
        );
      });

      it('should handle assignment without previous assignee', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          taskTitle: 'Test Task',
          assignee: mockAssignee,
          assignedBy: mockUser,
        };

        service.emitTaskAssigned(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.assigned',
          expect.objectContaining({
            previousAssignee: undefined,
          }),
        );
      });
    });

    describe('emitTaskStatusChanged', () => {
      it('should emit task status changed event', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          taskTitle: 'Test Task',
          oldStatus: TaskStatus.IN_PROGRESS,
          newStatus: TaskStatus.COMPLETED,
          changedBy: mockUser,
          completedAt: mockDate,
        };

        service.emitTaskStatusChanged(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.status.changed',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            taskId: createUUID('task-456'),
            taskTitle: 'Test Task',
            oldStatus: TaskStatus.IN_PROGRESS,
            newStatus: TaskStatus.COMPLETED,
            changedBy: mockUser,
            completedAt: mockISOString,
          },
        );
      });

      it('should handle status change without completion date', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          taskId: createUUID('task-456'),
          taskTitle: 'Test Task',
          oldStatus: TaskStatus.TODO,
          newStatus: TaskStatus.IN_PROGRESS,
          changedBy: mockUser,
          completedAt: null,
        };

        service.emitTaskStatusChanged(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'task.status.changed',
          expect.objectContaining({
            completedAt: undefined,
          }),
        );
      });
    });
  });

  describe('Project Events', () => {
    describe('emitProjectCreated', () => {
      it('should emit project created event to owner', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          project: {
            id: createUUID('project-123'),
            name: 'New Project',
            description: 'Project description',
            color: '#3b82f6',
            ownerId: createUUID('user-123'),
            createdAt: mockDate,
          },
          owner: mockUser,
        };

        service.emitProjectCreated(params);

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'user-123',
          'project.created',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            project: {
              ...params.project,
              createdAt: mockISOString,
            },
            owner: mockUser,
          },
        );
      });

      it('should handle project without description and color', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          project: {
            id: createUUID('project-123'),
            name: 'Minimal Project',
            ownerId: createUUID('user-123'),
            createdAt: mockDate,
          },
          owner: mockUser,
        };

        service.emitProjectCreated(params);

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'user-123',
          'project.created',
          expect.objectContaining({
            project: expect.objectContaining({
              name: 'Minimal Project',
              // description and color are not included when not provided
            }),
          }),
        );
      });
    });

    describe('emitProjectUpdated', () => {
      it('should emit project updated event to all members', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          project: {
            id: createUUID('project-123'),
            name: 'Updated Project',
            description: 'Updated description',
            color: '#ef4444',
            updatedAt: mockDate,
          },
          updatedBy: mockUser,
          changes: [
            {
              field: 'name',
              oldValue: 'Old Name',
              newValue: 'Updated Project',
            },
            { field: 'color', oldValue: '#3b82f6', newValue: '#ef4444' },
          ],
        };

        service.emitProjectUpdated(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'project.updated',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            project: {
              ...params.project,
              updatedAt: mockISOString,
            },
            updatedBy: mockUser,
            changes: params.changes,
          },
        );
      });
    });

    describe('emitProjectMemberAdded', () => {
      it('should emit member added event to project and member', () => {
        const mockDate = new Date('2023-01-01T12:00:00.000Z');
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          member: mockAssignee,
          role: ProjectRole.MEMBER,
          addedBy: mockUser,
          joinedAt: mockDate,
        };

        service.emitProjectMemberAdded(params);

        const expectedEventData = {
          timestamp: mockISOString,
          userId: 'user-123',
          projectId: 'project-123',
          member: mockAssignee,
          role: ProjectRole.MEMBER,
          addedBy: mockUser,
          joinedAt: mockISOString,
        };

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'project.member.added',
          expectedEventData,
        );

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'assignee-456',
          'project.member.added',
          expectedEventData,
        );
      });
    });

    describe('emitProjectMemberRemoved', () => {
      it('should emit member removed event to project and removed member', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          memberId: 'member-789',
          memberEmail: 'member@example.com',
          removedBy: mockUser,
        };

        service.emitProjectMemberRemoved(params);

        const expectedEventData = {
          timestamp: mockISOString,
          userId: 'user-123',
          projectId: 'project-123',
          memberId: 'member-789',
          memberEmail: 'member@example.com',
          removedBy: mockUser,
        };

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'project.member.removed',
          expectedEventData,
        );

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'member-789',
          'project.member.removed',
          expectedEventData,
        );
      });
    });

    describe('emitProjectMemberRoleUpdated', () => {
      it('should emit member role updated event to project and member', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: 'project-123',
          member: mockAssignee,
          oldRole: ProjectRole.MEMBER,
          newRole: ProjectRole.ADMIN,
          updatedBy: mockUser,
        };

        service.emitProjectMemberRoleUpdated(params);

        const expectedEventData = {
          timestamp: mockISOString,
          userId: 'user-123',
          projectId: 'project-123',
          member: mockAssignee,
          oldRole: ProjectRole.MEMBER,
          newRole: ProjectRole.ADMIN,
          updatedBy: mockUser,
        };

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'project.member.role.updated',
          expectedEventData,
        );

        expect(webSocketEventService.emitToUser).toHaveBeenCalledWith(
          'assignee-456',
          'project.member.role.updated',
          expectedEventData,
        );
      });
    });
  });

  describe('Activity Events', () => {
    describe('emitUserActivity', () => {
      it('should emit user activity event to project', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: createUUID('project-123'),
          userId: createUUID('user-123'),
          activityType: 'viewing_task' as const,
          taskId: createUUID('task-456'),
          metadata: { section: 'details' },
        };

        service.emitUserActivity(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'user.activity',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            activityType: 'viewing_task',
            taskId: createUUID('task-456'),
            metadata: { section: 'details' },
          },
        );
      });

      it('should handle activity without task and metadata', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const params = {
          projectId: createUUID('project-123'),
          userId: createUUID('user-123'),
          activityType: 'idle' as const,
        };

        service.emitUserActivity(params);

        expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
          'project-123',
          'user.activity',
          {
            timestamp: mockISOString,
            userId: 'user-123',
            projectId: 'project-123',
            activityType: 'idle',
            taskId: undefined,
            metadata: undefined,
          },
        );
      });

      it('should handle different activity types', () => {
        const mockISOString = '2023-01-01T12:00:00.000Z';
        jest
          .spyOn(Date.prototype, 'toISOString')
          .mockReturnValue(mockISOString);

        const activityTypes = [
          'viewing_task',
          'editing_task',
          'typing',
          'idle',
        ] as const;

        activityTypes.forEach(activityType => {
          jest.clearAllMocks();

          const params = {
            projectId: 'project-123',
            userId: 'user-123',
            activityType,
          };

          service.emitUserActivity(params);

          expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
            'project-123',
            'user.activity',
            expect.objectContaining({
              activityType,
            }),
          );
        });
      });
    });
  });

  describe('Edge cases and error handling', () => {
    it('should handle Date serialization consistently', () => {
      const realDate = new Date('2023-06-15T10:30:45.123Z');
      const expectedISO = '2023-06-15T10:30:45.123Z';

      // Mock Date constructor to return our test date
      const mockDate = jest.fn(() => realDate);
      mockDate.prototype.toISOString = jest.fn(() => expectedISO);
      global.Date = mockDate as any;

      const params = {
        projectId: 'project-123',
        taskId: createUUID('task-456'),
        deletedBy: mockUser,
      };

      service.emitTaskDeleted(params);

      expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
        'project-123',
        'task.deleted',
        expect.objectContaining({
          timestamp: expectedISO,
        }),
      );

      // Restore Date
      jest.restoreAllMocks();
    });

    it('should handle null date values gracefully', () => {
      const mockISOString = '2023-01-01T12:00:00.000Z';
      jest.spyOn(Date.prototype, 'toISOString').mockReturnValue(mockISOString);

      const params = {
        projectId: 'project-123',
        taskId: createUUID('task-456'),
        taskTitle: 'Test Task',
        oldStatus: TaskStatus.TODO,
        newStatus: TaskStatus.IN_PROGRESS,
        changedBy: mockUser,
        completedAt: null,
      };

      service.emitTaskStatusChanged(params);

      expect(webSocketEventService.emitToProject).toHaveBeenCalledWith(
        'project-123',
        'task.status.changed',
        expect.objectContaining({
          completedAt: undefined,
        }),
      );
    });
  });
});
