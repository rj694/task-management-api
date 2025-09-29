import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';

import { EmailProcessor } from './email.processor';
import { PrismaService } from '@database';
import type { EmailService } from '../../email/interfaces';
import type {
  TaskReminderEmailJobData,
  DailySummaryEmailJobData,
  WeeklySummaryEmailJobData,
  ProjectInvitationEmailJobData,
} from '../interfaces';

describe('EmailProcessor', () => {
  let processor: EmailProcessor;
  let prismaService: jest.Mocked<PrismaService>;
  let emailService: jest.Mocked<EmailService>;
  let mockFindUnique: jest.Mock;

  const mockUser = {
    id: 'user-1',
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    instant_task_assigned: true,
    instant_task_completed: true,
  };

  const mockEmailResult = {
    success: true,
    messageId: 'email-123',
    timestamp: new Date(),
  };

  beforeEach(async () => {
    mockFindUnique = jest.fn();
    const mockPrismaService = {
      user: {
        findUnique: mockFindUnique,
      },
    };

    const mockEmailService = {
      sendTaskReminder: jest.fn(),
      sendDailySummary: jest.fn(),
      sendProjectInvitation: jest.fn(),
      sendOverdueNotification: jest.fn(),
      sendEmail: jest.fn(),
      sendBulkEmails: jest.fn(),
      verifyConnection: jest.fn(),
    } as jest.Mocked<EmailService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailProcessor,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: 'EmailService',
          useValue: mockEmailService,
        },
      ],
    }).compile();

    processor = module.get<EmailProcessor>(EmailProcessor);
    prismaService = module.get(PrismaService);
    emailService = module.get('EmailService');

    // Mock logger to avoid console output during tests
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('sendTaskReminderEmail', () => {
    const jobData: TaskReminderEmailJobData = {
      taskId: 'task-1',
      taskTitle: 'Complete project',
      projectName: 'Test Project',
      dueDate: new Date(),
      recipientEmail: 'user@example.com',
      recipientName: 'John Doe',
      userId: 'user-1',
      reminderType: 'due-today' as const,
      timestamp: new Date(),
    };

    const mockJob = {
      data: jobData,
    } as Job<TaskReminderEmailJobData>;

    it('should send task reminder email successfully', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue(mockUser);
      emailService.sendTaskReminder.mockResolvedValue(mockEmailResult);

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: {
          email_notifications_enabled: true,
          instant_task_assigned: true,
          instant_task_completed: true,
        },
      });

      expect(emailService.sendTaskReminder).toHaveBeenCalledWith({
        to: 'user@example.com',
        userName: 'John Doe',
        taskTitle: 'Complete project',
        taskDescription: undefined,
        projectName: 'Test Project',
        dueDate: jobData.dueDate,
        taskUrl: 'http://localhost:3000/tasks/task-1',
      });

      expect(result).toEqual({
        success: true,
        message: 'Email sent to user@example.com',
        data: { messageId: 'email-123' },
      });
    });

    it('should skip email when user has notifications disabled', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue({
        ...mockUser,
        email_notifications_enabled: false,
      });

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(emailService.sendTaskReminder).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'Email notifications disabled for user',
      });
    });

    it('should skip email when user not found', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue(null);

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(emailService.sendTaskReminder).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'Email notifications disabled for user',
      });
    });

    it('should handle email service failure', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue(mockUser);
      emailService.sendTaskReminder.mockResolvedValue({
        success: false,
        error: 'SMTP connection failed',
        timestamp: new Date(),
      });

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'SMTP connection failed',
      });
    });

    it('should handle database errors gracefully', async () => {
      // Arrange
      mockFindUnique.mockRejectedValue(new Error('Database connection failed'));

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'Database connection failed',
      });
    });

    it('should use recipient email as name when name is not provided', async () => {
      // Arrange
      const jobWithoutName = {
        data: { ...jobData, recipientName: undefined },
      } as Job<TaskReminderEmailJobData>;

      mockFindUnique.mockResolvedValue(mockUser);
      emailService.sendTaskReminder.mockResolvedValue(mockEmailResult);

      // Act
      await processor.sendTaskReminderEmail(jobWithoutName);

      // Assert
      expect(emailService.sendTaskReminder).toHaveBeenCalledWith(
        expect.objectContaining({
          userName: 'user@example.com',
        }),
      );
    });
  });

  describe('sendDailySummaryEmail', () => {
    const summaryData = {
      tasksCompleted: 5,
      newTasksAssigned: 3,
      tasksOverdue: 2,
      tasksDueToday: 1,
      tasks: [
        {
          id: 'task-1',
          title: 'Completed task',
          status: 'COMPLETED' as const,
          projectName: 'Project A',
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Tomorrow (completed task with future due date)
        },
        {
          id: 'task-2',
          title: 'Overdue task',
          status: 'TODO' as const,
          projectName: 'Project B',
          dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // Yesterday
        },
        {
          id: 'task-3',
          title: 'Future task',
          status: 'TODO' as const,
          projectName: 'Project C',
          dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // Day after tomorrow
        },
      ],
    };

    const jobData: DailySummaryEmailJobData = {
      userId: 'user-1',
      recipientEmail: 'user@example.com',
      recipientName: 'John Doe',
      summary: summaryData,
      timestamp: new Date(),
    };

    const mockJob = {
      data: jobData,
    } as Job<DailySummaryEmailJobData>;

    it('should send daily summary email successfully', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue(mockUser);
      emailService.sendDailySummary.mockResolvedValue(mockEmailResult);

      // Act
      const result = await processor.sendDailySummaryEmail(mockJob);

      // Assert
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: {
          email_notifications_enabled: true,
          notification_frequency: true,
        },
      });

      expect(emailService.sendDailySummary).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userName: 'John Doe',
          date: expect.any(Date),
          stats: {
            tasksCompleted: 5,
            tasksCreated: 3,
            tasksOverdue: 2,
            upcomingTasks: 1,
          },
          completedTasks: [
            { title: 'Completed task', projectName: 'Project A' },
          ],
          upcomingTasks: [
            {
              title: 'Completed task',
              projectName: 'Project A',
              dueDate: expect.any(Date),
            },
            {
              title: 'Future task',
              projectName: 'Project C',
              dueDate: expect.any(Date),
            },
          ],
          overdueTasks: [
            {
              title: 'Overdue task',
              projectName: 'Project B',
              dueDate: expect.any(Date),
              daysOverdue: expect.any(Number),
            },
          ],
        }),
      );

      expect(result).toEqual({
        success: true,
        message: 'Daily summary sent to user@example.com',
        data: { messageId: 'email-123' },
      });
    });

    it('should skip email when user has notifications set to NEVER', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue({
        ...mockUser,
        notification_frequency: 'NEVER',
      });

      // Act
      const result = await processor.sendDailySummaryEmail(mockJob);

      // Assert
      expect(emailService.sendDailySummary).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'Daily summaries disabled for user',
      });
    });
  });

  describe('sendWeeklySummaryEmail', () => {
    const summaryData = {
      hasActivity: true,
      tasksCompleted: 15,
      tasksCreated: 8,
      projectsActive: 2,
      completionRate: 75,
      topProjects: [
        {
          name: 'Critical Project',
          tasksCompleted: 10,
          tasksRemaining: 5,
        },
      ],
      upcomingDeadlines: [
        {
          taskTitle: 'Important deadline',
          projectName: 'Critical Project',
          dueDate: new Date(),
        },
      ],
    };

    const jobData: WeeklySummaryEmailJobData = {
      userId: 'user-1',
      recipientEmail: 'user@example.com',
      recipientName: 'John Doe',
      weekStart: new Date(),
      weekEnd: new Date(),
      summary: summaryData,
      timestamp: new Date(),
    };

    const mockJob = {
      data: jobData,
    } as Job<WeeklySummaryEmailJobData>;

    it('should send weekly summary email successfully', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue({
        ...mockUser,
        notification_frequency: 'WEEKLY',
      });
      emailService.sendDailySummary.mockResolvedValue(mockEmailResult);

      // Act
      const result = await processor.sendWeeklySummaryEmail(mockJob);

      // Assert
      expect(emailService.sendDailySummary).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userName: 'John Doe',
          date: jobData.weekEnd,
          stats: {
            tasksCompleted: 15,
            tasksCreated: 8,
            tasksOverdue: 0,
            upcomingTasks: 1,
          },
          completedTasks: [],
          upcomingTasks: [
            {
              title: 'Important deadline',
              projectName: 'Critical Project',
              dueDate: expect.any(Date),
            },
          ],
          overdueTasks: [],
        }),
      );

      expect(result).toEqual({
        success: true,
        message: 'Weekly summary sent to user@example.com',
        data: { messageId: 'email-123' },
      });
    });

    it('should skip email when user prefers daily notifications only', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue({
        ...mockUser,
        notification_frequency: 'DAILY',
      });

      // Act
      const result = await processor.sendWeeklySummaryEmail(mockJob);

      // Assert
      expect(emailService.sendDailySummary).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'Weekly summaries disabled for user',
      });
    });
  });

  describe('sendProjectInvitationEmail', () => {
    const jobData: ProjectInvitationEmailJobData = {
      projectId: 'project-1',
      projectName: 'Awesome Project',
      inviterId: 'inviter-1',
      inviterName: 'Jane Smith',
      recipientEmail: 'newuser@example.com',
      recipientName: 'New User',
      role: 'MEMBER',
      timestamp: new Date(),
    };

    const mockJob = {
      data: jobData,
    } as Job<ProjectInvitationEmailJobData>;

    it('should send project invitation email successfully', async () => {
      // Arrange
      emailService.sendProjectInvitation.mockResolvedValue(mockEmailResult);

      // Act
      const result = await processor.sendProjectInvitationEmail(mockJob);

      // Assert
      expect(emailService.sendProjectInvitation).toHaveBeenCalledWith({
        to: 'newuser@example.com',
        inviteeName: 'New User',
        inviterName: 'Jane Smith',
        projectName: 'Awesome Project',
        projectDescription: undefined,
        role: 'MEMBER',
        invitationUrl: 'http://localhost:3000/projects/project-1/join',
        expiresAt: expect.any(Date),
      });

      expect(result).toEqual({
        success: true,
        message: 'Invitation sent to newuser@example.com',
        data: { messageId: 'email-123' },
      });
    });

    it('should use recipient email as name when name is not provided', async () => {
      // Arrange
      const jobWithoutName = {
        data: { ...jobData, recipientName: undefined },
      } as Job<ProjectInvitationEmailJobData>;

      emailService.sendProjectInvitation.mockResolvedValue(mockEmailResult);

      // Act
      await processor.sendProjectInvitationEmail(jobWithoutName);

      // Assert
      expect(emailService.sendProjectInvitation).toHaveBeenCalledWith(
        expect.objectContaining({
          inviteeName: 'newuser@example.com',
        }),
      );
    });

    it('should handle email service failure', async () => {
      // Arrange
      emailService.sendProjectInvitation.mockResolvedValue({
        success: false,
        error: 'Invalid email address',
        timestamp: new Date(),
      });

      // Act
      const result = await processor.sendProjectInvitationEmail(mockJob);

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'Invalid email address',
      });
    });
  });

  describe('sendOverdueEmail', () => {
    const summaryData = {
      tasksCompleted: 0,
      newTasksAssigned: 0,
      tasksOverdue: 2,
      tasksDueToday: 0,
      tasks: [
        {
          id: 'task-1',
          title: 'Overdue task 1',
          status: 'TODO' as const,
          projectName: 'Project A',
          dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2 days ago
        },
        {
          id: 'task-2',
          title: 'Overdue task 2',
          status: 'TODO' as const,
          projectName: 'Project B',
          dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1 day ago
        },
        {
          id: 'task-3',
          title: 'Future task',
          status: 'TODO' as const,
          projectName: 'Project C',
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Tomorrow
        },
      ],
    };

    const jobData: DailySummaryEmailJobData = {
      userId: 'user-1',
      recipientEmail: 'user@example.com',
      recipientName: 'John Doe',
      summary: summaryData,
      timestamp: new Date(),
    };

    const mockJob = {
      data: jobData,
    } as Job<DailySummaryEmailJobData>;

    it('should send overdue notification email successfully', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue(mockUser);
      emailService.sendOverdueNotification.mockResolvedValue(mockEmailResult);

      // Act
      const result = await processor.sendOverdueEmail(mockJob);

      // Assert
      expect(emailService.sendOverdueNotification).toHaveBeenCalledWith({
        to: 'user@example.com',
        userName: 'John Doe',
        tasks: [
          {
            title: 'Overdue task 1',
            projectName: 'Project A',
            dueDate: expect.any(Date),
            daysOverdue: expect.any(Number),
            url: 'http://localhost:3000/tasks/task-1',
          },
          {
            title: 'Overdue task 2',
            projectName: 'Project B',
            dueDate: expect.any(Date),
            daysOverdue: expect.any(Number),
            url: 'http://localhost:3000/tasks/task-2',
          },
        ],
      });

      expect(result).toEqual({
        success: true,
        message: 'Overdue notification sent to user@example.com',
        data: { messageId: 'email-123' },
      });
    });

    it('should skip email when no overdue tasks exist', async () => {
      // Arrange
      const jobWithNoOverdue = {
        data: {
          ...jobData,
          summary: {
            ...summaryData,
            tasks: summaryData.tasks.filter(
              task => new Date(task.dueDate) > new Date(),
            ),
          },
        },
      } as Job<DailySummaryEmailJobData>;

      mockFindUnique.mockResolvedValue(mockUser);

      // Act
      const result = await processor.sendOverdueEmail(jobWithNoOverdue);

      // Assert
      expect(emailService.sendOverdueNotification).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'No overdue tasks to notify',
      });
    });

    it('should skip email when user has notifications disabled', async () => {
      // Arrange
      mockFindUnique.mockResolvedValue({
        ...mockUser,
        email_notifications_enabled: false,
      });

      // Act
      const result = await processor.sendOverdueEmail(mockJob);

      // Assert
      expect(emailService.sendOverdueNotification).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        message: 'Email notifications disabled for user',
      });
    });
  });

  describe('error handling', () => {
    it('should handle unknown errors gracefully in sendTaskReminderEmail', async () => {
      // Arrange
      const jobData: TaskReminderEmailJobData = {
        taskId: 'task-1',
        taskTitle: 'Test task',
        projectName: 'Test Project',
        dueDate: new Date(),
        recipientEmail: 'user@example.com',
        recipientName: 'John Doe',
        userId: 'user-1',
        reminderType: 'due-today' as const,
        timestamp: new Date(),
      };

      const mockJob = {
        data: jobData,
      } as Job<TaskReminderEmailJobData>;

      mockFindUnique.mockRejectedValue('Unknown error');

      // Act
      const result = await processor.sendTaskReminderEmail(mockJob);

      // Assert
      expect(result).toEqual({
        success: false,
        error: 'Unknown error',
      });
    });
  });

  describe('retry logic and advanced error scenarios', () => {
    describe('email service retry behaviour', () => {
      it('should handle temporary email service failures with retry', async () => {
        // Arrange
        const jobData: TaskReminderEmailJobData = {
          taskId: 'task-1',
          taskTitle: 'Retry Test Task',
          projectName: 'Test Project',
          dueDate: new Date(),
          recipientEmail: 'retry@example.com',
          recipientName: 'Retry User',
          userId: 'user-1',
          reminderType: 'due-today' as const,
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobData,
        } as Job<TaskReminderEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);

        // Mock temporary failure followed by success
        emailService.sendTaskReminder
          .mockRejectedValueOnce(new Error('Temporary service unavailable'))
          .mockResolvedValueOnce(mockEmailResult);

        // Act
        const result = await processor.sendTaskReminderEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendTaskReminder).toHaveBeenCalledTimes(2);
      });

      it('should handle maximum retry attempts exceeded', async () => {
        // Arrange
        const jobData: TaskReminderEmailJobData = {
          taskId: 'task-1',
          taskTitle: 'Max Retry Task',
          projectName: 'Test Project',
          dueDate: new Date(),
          recipientEmail: 'maxretry@example.com',
          recipientName: 'Max Retry User',
          userId: 'user-1',
          reminderType: 'overdue' as const,
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobData,
        } as Job<TaskReminderEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);
        emailService.sendTaskReminder.mockRejectedValue(
          new Error('Service permanently unavailable'),
        );

        // Act
        const result = await processor.sendTaskReminderEmail(mockJob);

        // Assert
        expect(result.success).toBe(false);
        expect(result.error).toBe('Service permanently unavailable');
      });

      it('should handle rate limiting errors with exponential backoff', async () => {
        // Arrange
        const jobData: DailySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'ratelimited@example.com',
          recipientName: 'Rate Limited User',
          summary: {
            tasksCompleted: 3,
            tasksDueToday: 5,
            tasksOverdue: 1,
            newTasksAssigned: 2,
            tasks: [
              {
                id: 'task-1',
                title: 'Sample Task',
                status: 'TODO',
                projectName: 'Test Project',
                dueDate: new Date(),
              },
            ],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobData,
        } as Job<DailySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);

        const rateLimitError = new Error('Rate limit exceeded') as Error & {
          statusCode: number;
        };
        rateLimitError.statusCode = 429;

        emailService.sendDailySummary
          .mockRejectedValueOnce(rateLimitError)
          .mockResolvedValueOnce(mockEmailResult);

        // Act
        const result = await processor.sendDailySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendDailySummary).toHaveBeenCalledTimes(2);
      });
    });

    describe('bulk email operations', () => {
      it('should handle partial failures in bulk email operations', async () => {
        // Arrange
        const jobData: WeeklySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'bulk@example.com',
          recipientName: 'Bulk User',
          weekStart: new Date(),
          weekEnd: new Date(),
          summary: {
            hasActivity: true,
            tasksCompleted: 15,
            tasksCreated: 20,
            projectsActive: 2,
            completionRate: 85,
            topProjects: [
              {
                name: 'Project 1',
                tasksCompleted: 8,
                tasksRemaining: 2,
              },
              {
                name: 'Project 2',
                tasksCompleted: 7,
                tasksRemaining: 3,
              },
            ],
            upcomingDeadlines: [],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobData,
        } as Job<WeeklySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue({
          ...mockUser,
          notification_frequency: 'WEEKLY' as const,
        });

        // Mock bulk email service with partial success
        const bulkResult = {
          success: true,
          messageId: 'bulk-123',
          timestamp: new Date(),
          failedRecipients: ['failed@example.com'],
          successCount: 1,
          failureCount: 0,
        };

        emailService.sendBulkEmails.mockResolvedValue([bulkResult]);

        // Act
        const result = await processor.sendWeeklySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendBulkEmails).toHaveBeenCalled();
      });

      it('should handle complete bulk email failure', async () => {
        // Arrange
        const jobData: DailySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'bulkfail@example.com',
          recipientName: 'Bulk Fail User',
          summary: {
            tasksCompleted: 0,
            tasksDueToday: 0,
            tasksOverdue: 0,
            newTasksAssigned: 0,
            tasks: [],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobData,
        } as Job<DailySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);
        emailService.sendDailySummary.mockRejectedValue(
          new Error('Bulk email service down'),
        );

        // Act
        const result = await processor.sendDailySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(false);
        expect(result.error).toBe('Bulk email service down');
      });
    });

    describe('notification preference edge cases', () => {
      it('should respect INSTANT notification preferences for urgent emails', async () => {
        // Arrange
        const overdueJobData: TaskReminderEmailJobData = {
          taskId: 'overdue-task',
          taskTitle: 'Overdue Critical Task',
          projectName: 'Critical Project',
          dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // Yesterday
          recipientEmail: 'urgent@example.com',
          recipientName: 'Urgent User',
          userId: 'user-1',
          reminderType: 'overdue' as const,
          timestamp: new Date(),
        };

        const mockJob = {
          data: overdueJobData,
        } as Job<TaskReminderEmailJobData>;

        const userWithInstantPrefs = {
          ...mockUser,
          notification_frequency: 'NEVER' as const, // User disabled regular emails
          instant_task_assigned: false,
          instant_task_completed: false,
          instant_project_invitation: false,
          // But overdue emails should still be sent for critical tasks
        };

        mockFindUnique.mockResolvedValue(userWithInstantPrefs);
        emailService.sendTaskReminder.mockResolvedValue(mockEmailResult);

        // Act
        const result = await processor.sendTaskReminderEmail(mockJob);

        // Assert - Should still send overdue notifications even if user disabled other emails
        expect(result.success).toBe(true);
        expect(emailService.sendTaskReminder).toHaveBeenCalled();
      });

      it('should handle users with mixed notification preferences', async () => {
        // Arrange
        const inviteJobData: ProjectInvitationEmailJobData = {
          projectId: 'project-1',
          projectName: 'Mixed Prefs Project',
          inviterId: 'inviter-user-id',
          inviterName: 'Inviter User',
          recipientEmail: 'mixed@example.com',
          recipientName: 'Mixed User',
          role: 'MEMBER' as const,
          timestamp: new Date(),
        };

        const mockJob = {
          data: inviteJobData,
        } as Job<ProjectInvitationEmailJobData>;

        const userWithMixedPrefs = {
          ...mockUser,
          email_notifications_enabled: true,
          notification_frequency: 'DAILY' as const,
          instant_task_assigned: false,
          instant_task_completed: true,
          instant_project_invitation: true, // Should allow project invitations
        };

        mockFindUnique.mockResolvedValue(userWithMixedPrefs);
        emailService.sendProjectInvitation.mockResolvedValue(mockEmailResult);

        // Act
        const result = await processor.sendProjectInvitationEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendProjectInvitation).toHaveBeenCalledWith({
          recipientEmail: inviteJobData.recipientEmail,
          recipientName: inviteJobData.recipientName,
          projectName: inviteJobData.projectName,
          inviterName: inviteJobData.inviterName,
          role: inviteJobData.role,
        });
      });
    });

    describe('email content validation and sanitisation', () => {
      it('should handle special characters in task titles and descriptions', async () => {
        // Arrange
        const specialCharsJobData: TaskReminderEmailJobData = {
          taskId: 'special-task',
          taskTitle: 'Task with <script>alert("xss")</script> & special chars',
          projectName: 'Project with "quotes" & symbols',
          dueDate: new Date(),
          recipientEmail: 'special@example.com',
          recipientName: 'Special <User>',
          userId: 'user-1',
          reminderType: 'due-today' as const,
          timestamp: new Date(),
        };

        const mockJob = {
          data: specialCharsJobData,
        } as Job<TaskReminderEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);
        emailService.sendTaskReminder.mockResolvedValue(mockEmailResult);

        // Act
        const result = await processor.sendTaskReminderEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendTaskReminder).toHaveBeenCalledWith(
          expect.objectContaining({
            taskTitle: specialCharsJobData.taskTitle,
            projectName: specialCharsJobData.projectName,
            recipientName: specialCharsJobData.recipientName,
          }),
        );
      });

      it('should handle empty or null recipient names gracefully', async () => {
        // Arrange
        const jobDataWithNullName: DailySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'nullname@example.com',
          recipientName: null as unknown as string, // Null name
          summary: {
            tasksCompleted: 1,
            tasksDueToday: 3,
            tasksOverdue: 0,
            newTasksAssigned: 2,
            tasks: [],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: jobDataWithNullName,
        } as Job<DailySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);
        emailService.sendDailySummary.mockResolvedValue(mockEmailResult);

        // Act
        const result = await processor.sendDailySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendDailySummary).toHaveBeenCalledWith(
          expect.objectContaining({
            recipientName: 'nullname@example.com', // Should fallback to email
          }),
        );
      });
    });

    describe('email template and formatting edge cases', () => {
      it('should handle projects with zero tasks correctly in summaries', async () => {
        // Arrange
        const emptyProjectJobData: DailySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'empty@example.com',
          recipientName: 'Empty Project User',
          summary: {
            tasksCompleted: 0,
            tasksDueToday: 0,
            tasksOverdue: 0,
            newTasksAssigned: 0,
            tasks: [],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: emptyProjectJobData,
        } as Job<DailySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue(mockUser);
        emailService.sendDailySummary.mockResolvedValue(mockEmailResult);

        // Act
        const result = await processor.sendDailySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendDailySummary).toHaveBeenCalledWith(
          expect.objectContaining({
            projects: [
              expect.objectContaining({
                name: 'Empty Project',
                totalTasks: 0,
                completedTasks: 0,
              }),
            ],
          }),
        );
      });

      it('should handle extremely long project names in email content', async () => {
        // Arrange
        const longProjectName = 'A'.repeat(500); // Very long project name
        const longNameJobData: WeeklySummaryEmailJobData = {
          userId: 'user-1',
          recipientEmail: 'longname@example.com',
          recipientName: 'Long Name User',
          weekStart: new Date(),
          weekEnd: new Date(),
          summary: {
            hasActivity: true,
            tasksCompleted: 1,
            tasksCreated: 2,
            projectsActive: 1,
            completionRate: 50,
            topProjects: [
              {
                name: longProjectName,
                tasksCompleted: 1,
                tasksRemaining: 1,
              },
            ],
            upcomingDeadlines: [],
          },
          timestamp: new Date(),
        };

        const mockJob = {
          data: longNameJobData,
        } as Job<WeeklySummaryEmailJobData>;

        mockFindUnique.mockResolvedValue({
          ...mockUser,
          notification_frequency: 'WEEKLY' as const,
        });
        emailService.sendBulkEmails.mockResolvedValue([mockEmailResult]);

        // Act
        const result = await processor.sendWeeklySummaryEmail(mockJob);

        // Assert
        expect(result.success).toBe(true);
        expect(emailService.sendBulkEmails).toHaveBeenCalledWith(
          expect.arrayContaining([
            expect.objectContaining({
              projects: expect.arrayContaining([
                expect.objectContaining({
                  name: longProjectName,
                }),
              ]),
            }),
          ]),
        );
      });
    });
  });
});
