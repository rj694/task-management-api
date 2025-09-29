import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import * as handlebars from 'handlebars';
import * as fs from 'fs/promises';
import { NodemailerEmailService } from './nodemailer-email.service';
import type {
  SendEmailOptions,
  TaskReminderEmailOptions,
  OverdueNotificationOptions,
  DailySummaryOptions,
  ProjectInvitationOptions,
} from '../interfaces';

// Mock nodemailer
jest.mock('nodemailer');

// Mock fs/promises
jest.mock('fs/promises');

// Mock handlebars compile function
jest.mock('handlebars', () => ({
  compile: jest.fn(),
  registerHelper: jest.fn(),
}));

describe('NodemailerEmailService', () => {
  let service: NodemailerEmailService;
  let configService: jest.Mocked<ConfigService>;
  let mockTransporter: {
    verify: jest.Mock;
    sendMail: jest.Mock;
  };

  const mockEmailConfig = {
    enabled: true,
    from: 'Test App <test@example.com>',
    service: 'gmail',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
      user: 'test@gmail.com',
      pass: 'password123',
    },
    rejectUnauthorized: true,
  };

  const mockAppConfig = {
    appUrl: 'http://localhost:3000',
  };

  beforeEach(async () => {
    // Reset all mocks
    jest.clearAllMocks();

    // Setup mock transporter
    mockTransporter = {
      verify: jest.fn(),
      sendMail: jest.fn(),
    };

    // Mock nodemailer.createTransport to return our mock transporter
    (nodemailer.createTransport as jest.Mock).mockReturnValue(mockTransporter);

    // Mock handlebars.compile to return a function that returns HTML
    (handlebars.compile as jest.Mock).mockReturnValue(
      jest.fn().mockReturnValue('<html>Mocked template</html>'),
    );

    // Mock fs.readdir and fs.readFile
    (fs.readdir as jest.Mock).mockResolvedValue([
      'task-reminder.hbs',
      'overdue-notification.hbs',
      'daily-summary.hbs',
      'project-invitation.hbs',
    ]);
    (fs.readFile as jest.Mock).mockResolvedValue('Template content');

    // Create mock config service
    const mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'email') return mockEmailConfig;
        if (key === 'app.appUrl') return mockAppConfig.appUrl;
        return null;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NodemailerEmailService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<NodemailerEmailService>(NodemailerEmailService);
    configService = module.get(ConfigService);

    // Suppress logger output during tests
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialisation', () => {
    it('should initialise with email enabled', () => {
      expect(service).toBeDefined();
      expect(nodemailer.createTransport).toHaveBeenCalled();
    });

    it('should handle disabled email service', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email') return { ...mockEmailConfig, enabled: false };
        if (key === 'app.appUrl') return mockAppConfig.appUrl;
        return null;
      });

      const disabledModule: TestingModule = await Test.createTestingModule({
        providers: [
          NodemailerEmailService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const disabledService = disabledModule.get<NodemailerEmailService>(
        NodemailerEmailService,
      );

      expect(disabledService).toBeDefined();
      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        'Email service is disabled. Emails will not be sent.',
      );
    });

    it('should use Gmail configuration when service is gmail', () => {
      expect(nodemailer.createTransport).toHaveBeenCalledWith({
        service: 'gmail',
        auth: {
          user: mockEmailConfig.auth.user,
          pass: mockEmailConfig.auth.pass,
        },
      });
    });

    it('should use SMTP configuration when service is not gmail', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email') return { ...mockEmailConfig, service: undefined };
        if (key === 'app.appUrl') return mockAppConfig.appUrl;
        return null;
      });

      const smtpModule: TestingModule = await Test.createTestingModule({
        providers: [
          NodemailerEmailService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      smtpModule.get<NodemailerEmailService>(NodemailerEmailService);

      expect(nodemailer.createTransport).toHaveBeenCalledWith({
        host: mockEmailConfig.host,
        port: mockEmailConfig.port,
        secure: mockEmailConfig.secure,
        auth: {
          user: mockEmailConfig.auth.user,
          pass: mockEmailConfig.auth.pass,
        },
        tls: {
          rejectUnauthorized: mockEmailConfig.rejectUnauthorized,
        },
      });
    });

    it('should register Handlebars helpers', () => {
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'formatDate',
        expect.any(Function),
      );
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'formatTime',
        expect.any(Function),
      );
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'pluralize',
        expect.any(Function),
      );
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'eq',
        expect.any(Function),
      );
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'gt',
        expect.any(Function),
      );
      expect(handlebars.registerHelper).toHaveBeenCalledWith(
        'lt',
        expect.any(Function),
      );
    });

    it('should load templates from files', async () => {
      // Wait for async template loading
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(fs.readdir).toHaveBeenCalled();
      expect(fs.readFile).toHaveBeenCalled();
      expect(handlebars.compile).toHaveBeenCalled();
    });

    it('should load default templates when files are not available', async () => {
      (fs.readdir as jest.Mock).mockRejectedValue(
        new Error('Directory not found'),
      );

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          NodemailerEmailService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      module.get<NodemailerEmailService>(NodemailerEmailService);

      // Wait for async template loading
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        'Email templates not found. Using default templates.',
        expect.any(Error),
      );
      expect(handlebars.compile).toHaveBeenCalled();
    });
  });

  describe('verifyConnection', () => {
    it('should verify connection successfully', async () => {
      mockTransporter.verify.mockResolvedValue(true);

      const result = await service.verifyConnection();

      expect(result).toBe(true);
      expect(mockTransporter.verify).toHaveBeenCalled();
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Email connection verified successfully',
      );
    });

    it('should handle verification failure', async () => {
      mockTransporter.verify.mockRejectedValue(new Error('Connection failed'));

      const result = await service.verifyConnection();

      expect(result).toBe(false);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Email connection verification failed:',
        expect.any(Error),
      );
    });

    it('should return false when email is disabled', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email') return { ...mockEmailConfig, enabled: false };
        if (key === 'app.appUrl') return mockAppConfig.appUrl;
        return null;
      });

      const disabledModule: TestingModule = await Test.createTestingModule({
        providers: [
          NodemailerEmailService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const disabledService = disabledModule.get<NodemailerEmailService>(
        NodemailerEmailService,
      );

      const result = await disabledService.verifyConnection();

      expect(result).toBe(false);
      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        'Email service is disabled',
      );
    });
  });

  describe('sendEmail', () => {
    const mockEmailOptions: SendEmailOptions = {
      to: 'recipient@example.com',
      subject: 'Test Email',
      html: '<p>Test content</p>',
      text: 'Test content',
    };

    it('should send email successfully', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'message-123',
      });

      const result = await service.sendEmail(mockEmailOptions);

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('message-123');
      expect(mockTransporter.sendMail).toHaveBeenCalledWith({
        from: mockEmailConfig.from,
        to: mockEmailOptions.to,
        subject: mockEmailOptions.subject,
        html: mockEmailOptions.html,
        text: mockEmailOptions.text,
        replyTo: undefined,
        attachments: undefined,
        headers: undefined,
      });
      expect(Logger.prototype.log).toHaveBeenCalledWith(
        `Email sent successfully to ${String(mockEmailOptions.to)}`,
      );
    });

    it('should handle multiple recipients', async () => {
      const multipleRecipients: SendEmailOptions = {
        ...mockEmailOptions,
        to: ['recipient1@example.com', 'recipient2@example.com'],
      };

      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'message-456',
      });

      await service.sendEmail(multipleRecipients);

      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'recipient1@example.com, recipient2@example.com',
        }),
      );
    });

    it('should use custom from address when provided', async () => {
      const customFromOptions: SendEmailOptions = {
        ...mockEmailOptions,
        from: 'Custom Sender <custom@example.com>',
      };

      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'message-789',
      });

      await service.sendEmail(customFromOptions);

      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'Custom Sender <custom@example.com>',
        }),
      );
    });

    it('should handle send failure', async () => {
      mockTransporter.sendMail.mockRejectedValue(
        new Error('SMTP connection failed'),
      );

      const result = await service.sendEmail(mockEmailOptions);

      expect(result.success).toBe(false);
      expect(result.error).toBe('SMTP connection failed');
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to send email'),
      );
    });

    it('should skip sending when email is disabled', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'email') return { ...mockEmailConfig, enabled: false };
        if (key === 'app.appUrl') return mockAppConfig.appUrl;
        return null;
      });

      const disabledModule: TestingModule = await Test.createTestingModule({
        providers: [
          NodemailerEmailService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const disabledService = disabledModule.get<NodemailerEmailService>(
        NodemailerEmailService,
      );

      const result = await disabledService.sendEmail(mockEmailOptions);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email service is disabled');
      expect(mockTransporter.sendMail).not.toHaveBeenCalled();
    });
  });

  describe('sendBulkEmails', () => {
    it('should send multiple emails in batches', async () => {
      const emails: SendEmailOptions[] = Array.from({ length: 25 }, (_, i) => ({
        to: `recipient${i}@example.com`,
        subject: `Test Email ${i}`,
        html: `<p>Test content ${i}</p>`,
      }));

      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'bulk-message',
      });

      const results = await service.sendBulkEmails(emails);

      expect(results).toHaveLength(25);
      expect(mockTransporter.sendMail).toHaveBeenCalledTimes(25);
      expect(results.every(r => r.success)).toBe(true);
    });

    it('should handle mixed success and failure in bulk send', async () => {
      const emails: SendEmailOptions[] = [
        { to: 'success@example.com', subject: 'Success', html: '<p>OK</p>' },
        { to: 'fail@example.com', subject: 'Fail', html: '<p>Fail</p>' },
      ];

      mockTransporter.sendMail
        .mockResolvedValueOnce({ messageId: 'success-123' })
        .mockRejectedValueOnce(new Error('Send failed'));

      const results = await service.sendBulkEmails(emails);

      expect(results).toHaveLength(2);
      expect(results[0]?.success).toBe(true);
      expect(results[1]?.success).toBe(false);
    });
  });

  describe('sendTaskReminder', () => {
    const mockTaskReminder: TaskReminderEmailOptions = {
      to: 'user@example.com',
      userName: 'John Doe',
      taskTitle: 'Complete project documentation',
      taskDescription: 'Write comprehensive API documentation',
      projectName: 'API Project',
      dueDate: new Date('2024-12-31T15:00:00'),
      taskUrl: 'http://localhost:3000/tasks/123',
    };

    it('should send task reminder email', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'reminder-123',
      });

      const result = await service.sendTaskReminder(mockTaskReminder);

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: mockTaskReminder.to,
          subject: `Reminder: ${mockTaskReminder.taskTitle} is due soon`,
          html: expect.any(String),
        }),
      );
    });

    it('should handle missing template', async () => {
      // Clear the templates cache

      (service as any).templatesCache.clear();

      const result = await service.sendTaskReminder(mockTaskReminder);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Template not found');
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Task reminder template not found',
      );
    });
  });

  describe('sendOverdueNotification', () => {
    const mockOverdueNotification: OverdueNotificationOptions = {
      to: 'user@example.com',
      userName: 'John Doe',
      tasks: [
        {
          title: 'Task 1',
          projectName: 'Project A',
          dueDate: new Date('2024-12-01'),
          daysOverdue: 5,
          url: 'http://localhost:3000/tasks/1',
        },
        {
          title: 'Task 2',
          projectName: 'Project B',
          dueDate: new Date('2024-12-03'),
          daysOverdue: 3,
          url: 'http://localhost:3000/tasks/2',
        },
      ],
    };

    it('should send overdue notification with multiple tasks', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'overdue-123',
      });

      const result = await service.sendOverdueNotification(
        mockOverdueNotification,
      );

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: mockOverdueNotification.to,
          subject: 'You have 2 overdue tasks',
          html: expect.any(String),
        }),
      );
    });

    it('should use singular form for one task', async () => {
      const singleTaskNotification: OverdueNotificationOptions = {
        ...mockOverdueNotification,
        tasks: [mockOverdueNotification.tasks[0]!],
      };

      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'overdue-single',
      });

      const result = await service.sendOverdueNotification(
        singleTaskNotification,
      );

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: 'You have 1 overdue task',
        }),
      );
    });
  });

  describe('sendDailySummary', () => {
    const mockDailySummary: DailySummaryOptions = {
      to: 'user@example.com',
      userName: 'John Doe',
      date: new Date('2024-12-15'),
      stats: {
        tasksCompleted: 5,
        tasksCreated: 3,
        tasksOverdue: 2,
        upcomingTasks: 7,
      },
      completedTasks: [
        { title: 'Task 1', projectName: 'Project A' },
        { title: 'Task 2', projectName: 'Project B' },
      ],
      upcomingTasks: [
        {
          title: 'Task 3',
          projectName: 'Project C',
          dueDate: new Date('2024-12-16'),
        },
      ],
      overdueTasks: [
        {
          title: 'Task 4',
          projectName: 'Project D',
          dueDate: new Date('2024-12-13'),
          daysOverdue: 2,
        },
      ],
    };

    it('should send daily summary email', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'summary-123',
      });

      const result = await service.sendDailySummary(mockDailySummary);

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: mockDailySummary.to,
          subject: expect.stringContaining('Daily Task Summary'),
          html: expect.any(String),
        }),
      );
    });

    it('should format date in UK format', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'summary-456',
      });

      await service.sendDailySummary(mockDailySummary);

      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: 'Daily Task Summary - 15/12/2024',
        }),
      );
    });
  });

  describe('sendProjectInvitation', () => {
    const mockInvitation: ProjectInvitationOptions = {
      to: 'invitee@example.com',
      inviteeName: 'Jane Smith',
      inviterName: 'John Doe',
      projectName: 'New Project',
      projectDescription: 'An exciting new project',
      role: 'MEMBER',
      invitationUrl: 'http://localhost:3000/invitations/abc123',
      expiresAt: new Date('2024-12-31'),
    };

    it('should send project invitation email', async () => {
      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'invitation-123',
      });

      const result = await service.sendProjectInvitation(mockInvitation);

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: mockInvitation.to,
          subject: `Invitation to join project: ${mockInvitation.projectName}`,
          html: expect.any(String),
        }),
      );
    });

    it('should handle invitation without description', async () => {
      const invitationNoDesc: ProjectInvitationOptions = {
        ...mockInvitation,
        projectDescription: undefined,
      };

      mockTransporter.sendMail.mockResolvedValue({
        messageId: 'invitation-456',
      });

      const result = await service.sendProjectInvitation(invitationNoDesc);

      expect(result.success).toBe(true);
      expect(mockTransporter.sendMail).toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should handle non-Error exceptions in sendEmail', async () => {
      mockTransporter.sendMail.mockRejectedValue('String error');

      const result = await service.sendEmail({
        to: 'test@example.com',
        subject: 'Test',
        html: '<p>Test</p>',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Unknown error');
    });

    it('should handle missing messageId in response', async () => {
      mockTransporter.sendMail.mockResolvedValue({});

      const result = await service.sendEmail({
        to: 'test@example.com',
        subject: 'Test',
        html: '<p>Test</p>',
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('unknown');
    });
  });
});
