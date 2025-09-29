import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import * as handlebars from 'handlebars';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { Configuration } from '@config';
import type {
  EmailService,
  SendEmailOptions,
  EmailResult,
  TaskReminderEmailOptions,
  OverdueNotificationOptions,
  DailySummaryOptions,
  ProjectInvitationOptions,
} from '../interfaces';

/**
 * Email service implementation using Nodemailer
 * Supports SMTP and various email providers
 */
@Injectable()
export class NodemailerEmailService implements EmailService {
  private readonly logger = new Logger(NodemailerEmailService.name);
  private transporter!: Transporter;
  private readonly templatesCache = new Map<
    string,
    handlebars.TemplateDelegate
  >();
  private readonly defaultFrom: string;
  private readonly appUrl: string;
  private readonly isEnabled: boolean;

  constructor(private readonly configService: ConfigService<Configuration>) {
    const emailConfig = this.configService.get('email', { infer: true });
    this.isEnabled = emailConfig?.enabled ?? false;
    this.defaultFrom =
      emailConfig?.from ?? 'Task Management <noreply@taskmanagement.com>';
    this.appUrl =
      this.configService.get('app.appUrl', { infer: true }) ??
      'http://localhost:3000';

    if (this.isEnabled) {
      this.initializeTransporter();
      void this.loadTemplates();
    } else {
      this.logger.warn('Email service is disabled. Emails will not be sent.');
    }
  }

  /**
   * Initialise the Nodemailer transporter
   */
  private initializeTransporter(): void {
    const emailConfig = this.configService.get('email', { infer: true });

    if (!emailConfig) {
      this.logger.error('Email configuration not found');
      return;
    }

    // Configure transporter based on environment
    if (emailConfig.service === 'gmail') {
      this.transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: emailConfig.auth.user,
          pass: emailConfig.auth.pass,
        },
      });
    } else {
      // Generic SMTP configuration
      this.transporter = nodemailer.createTransport({
        host: emailConfig.host,
        port: emailConfig.port,
        secure: emailConfig.secure, // true for 465, false for other ports
        auth: emailConfig.auth.user
          ? {
              user: emailConfig.auth.user,
              pass: emailConfig.auth.pass,
            }
          : undefined,
        tls: {
          rejectUnauthorized: emailConfig.rejectUnauthorized ?? true,
        },
      });
    }

    // Register Handlebars helpers
    this.registerHandlebarsHelpers();
  }

  /**
   * Register custom Handlebars helpers
   */
  private registerHandlebarsHelpers(): void {
    handlebars.registerHelper('formatDate', (date: Date) => {
      return new Date(date).toLocaleDateString('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    });

    handlebars.registerHelper('formatTime', (date: Date) => {
      return new Date(date).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
    });

    handlebars.registerHelper(
      'pluralize',
      (count: number, singular: string, plural: string) => {
        return count === 1 ? singular : plural;
      },
    );

    handlebars.registerHelper('eq', (a: unknown, b: unknown) => a === b);
    handlebars.registerHelper('gt', (a: number, b: number) => a > b);
    handlebars.registerHelper('lt', (a: number, b: number) => a < b);
  }

  /**
   * Load and compile email templates
   */
  private async loadTemplates(): Promise<void> {
    try {
      const templatesDir = path.join(__dirname, '..', 'templates');
      const templateFiles = await fs.readdir(templatesDir);

      for (const file of templateFiles) {
        if (file.endsWith('.hbs')) {
          const templateName = file.replace('.hbs', '');
          const templatePath = path.join(templatesDir, file);
          const templateContent = await fs.readFile(templatePath, 'utf-8');
          const compiled = handlebars.compile(templateContent);
          this.templatesCache.set(templateName, compiled);
          this.logger.debug(`Loaded email template: ${templateName}`);
        }
      }
    } catch (error: unknown) {
      this.logger.warn(
        'Email templates not found. Using default templates.',
        error,
      );
      this.loadDefaultTemplates();
    }
  }

  /**
   * Load default templates if files are not available
   */
  private loadDefaultTemplates(): void {
    // Default email verification template
    const emailVerificationTemplate = `
      <h2>Verify Your Email</h2>
      <p>Hi {{firstName}},</p>
      <p>Welcome to Task Management! Please verify your email address to complete your registration.</p>
      <p><a href="{{verificationUrl}}" style="display: inline-block; padding: 12px 24px; background-color: #3b82f6; color: white; text-decoration: none; border-radius: 4px;">Verify Email</a></p>
      <p>Or copy and paste this link into your browser:</p>
      <p>{{verificationUrl}}</p>
      <p><strong>This link will expire in {{expiresIn}}.</strong></p>
      <p>If you didn't create an account, please ignore this email.</p>
    `;
    this.templatesCache.set(
      'email-verification',
      handlebars.compile(emailVerificationTemplate),
    );

    // Default task reminder template
    const taskReminderTemplate = `
      <h2>Task Reminder</h2>
      <p>Hi {{userName}},</p>
      <p>This is a reminder that you have a task due soon:</p>
      <h3>{{taskTitle}}</h3>
      <p>Project: {{projectName}}</p>
      <p>Due: {{formatDate dueDate}} at {{formatTime dueDate}}</p>
      {{#if taskDescription}}
        <p>Description: {{taskDescription}}</p>
      {{/if}}
      <p><a href="{{taskUrl}}">View Task</a></p>
    `;
    this.templatesCache.set(
      'task-reminder',
      handlebars.compile(taskReminderTemplate),
    );

    // Default overdue notification template
    const overdueTemplate = `
      <h2>Overdue Tasks</h2>
      <p>Hi {{userName}},</p>
      <p>You have {{tasks.length}} overdue {{pluralize tasks.length "task" "tasks"}}:</p>
      <ul>
        {{#each tasks}}
          <li>
            <strong>{{title}}</strong> ({{projectName}})
            <br>Due: {{formatDate dueDate}} ({{daysOverdue}} {{pluralize daysOverdue "day" "days"}} overdue)
            <br><a href="{{url}}">View Task</a>
          </li>
        {{/each}}
      </ul>
    `;
    this.templatesCache.set(
      'overdue-notification',
      handlebars.compile(overdueTemplate),
    );

    // Default daily summary template
    const dailySummaryTemplate = `
      <h2>Daily Task Summary</h2>
      <p>Hi {{userName}},</p>
      <p>Here's your task summary for {{formatDate date}}:</p>
      
      <h3>Statistics</h3>
      <ul>
        <li>Tasks Completed: {{stats.tasksCompleted}}</li>
        <li>Tasks Created: {{stats.tasksCreated}}</li>
        <li>Tasks Overdue: {{stats.tasksOverdue}}</li>
        <li>Upcoming Tasks: {{stats.upcomingTasks}}</li>
      </ul>

      {{#if completedTasks.length}}
        <h3>Completed Tasks</h3>
        <ul>
          {{#each completedTasks}}
            <li>{{title}} ({{projectName}})</li>
          {{/each}}
        </ul>
      {{/if}}

      {{#if upcomingTasks.length}}
        <h3>Upcoming Tasks</h3>
        <ul>
          {{#each upcomingTasks}}
            <li>{{title}} ({{projectName}}) - Due: {{formatDate dueDate}}</li>
          {{/each}}
        </ul>
      {{/if}}

      {{#if overdueTasks.length}}
        <h3>Overdue Tasks</h3>
        <ul>
          {{#each overdueTasks}}
            <li>{{title}} ({{projectName}}) - {{daysOverdue}} {{pluralize daysOverdue "day" "days"}} overdue</li>
          {{/each}}
        </ul>
      {{/if}}
    `;
    this.templatesCache.set(
      'daily-summary',
      handlebars.compile(dailySummaryTemplate),
    );

    // Default project invitation template
    const invitationTemplate = `
      <h2>Project Invitation</h2>
      <p>Hi {{inviteeName}},</p>
      <p>{{inviterName}} has invited you to join the project <strong>{{projectName}}</strong> as a {{role}}.</p>
      {{#if projectDescription}}
        <p>Project Description: {{projectDescription}}</p>
      {{/if}}
      <p>This invitation expires on {{formatDate expiresAt}}.</p>
      <p><a href="{{invitationUrl}}">Accept Invitation</a></p>
    `;
    this.templatesCache.set(
      'project-invitation',
      handlebars.compile(invitationTemplate),
    );
  }

  /**
   * Verify email connection
   */
  async verifyConnection(): Promise<boolean> {
    if (!this.isEnabled) {
      this.logger.warn('Email service is disabled');
      return false;
    }

    try {
      await this.transporter.verify();
      this.logger.log('Email connection verified successfully');
      return true;
    } catch (error) {
      this.logger.error('Email connection verification failed:', error);
      return false;
    }
  }

  /**
   * Send a single email
   */
  async sendEmail(options: SendEmailOptions): Promise<EmailResult> {
    if (!this.isEnabled) {
      this.logger.debug('Email service disabled. Skipping email send.');
      return {
        success: false,
        error: 'Email service is disabled',
        timestamp: new Date(),
      };
    }

    try {
      const mailOptions = {
        from: options.from || this.defaultFrom,
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        replyTo: options.replyTo,
        attachments: options.attachments,
        headers: options.headers,
      };

      const info = (await this.transporter.sendMail(mailOptions)) as {
        messageId?: string;
      };

      this.logger.log(`Email sent successfully to ${mailOptions.to}`);
      return {
        success: true,
        messageId: info.messageId ?? 'unknown',
        timestamp: new Date(),
      };
    } catch (err: unknown) {
      this.logger.error(`Failed to send email: ${String(err)}`);
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown error',
        timestamp: new Date(),
      };
    }
  }

  /**
   * Send multiple emails in batch
   */
  async sendBulkEmails(emails: SendEmailOptions[]): Promise<EmailResult[]> {
    const results: EmailResult[] = [];

    // Process emails in batches to avoid overwhelming the server
    const batchSize = 10;
    for (let i = 0; i < emails.length; i += batchSize) {
      const batch = emails.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(email => this.sendEmail(email)),
      );
      results.push(...batchResults);

      // Add a small delay between batches
      if (i + batchSize < emails.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return results;
  }

  /**
   * Send task reminder email
   */
  async sendTaskReminder(
    options: TaskReminderEmailOptions,
  ): Promise<EmailResult> {
    const template = this.templatesCache.get('task-reminder');
    if (!template) {
      this.logger.error('Task reminder template not found');
      return {
        success: false,
        error: 'Template not found',
        timestamp: new Date(),
      };
    }

    const html = template({
      ...options,
      appUrl: this.appUrl,
    });

    return this.sendEmail({
      to: options.to,
      subject: `Reminder: ${options.taskTitle} is due soon`,
      html,
    });
  }

  /**
   * Send overdue tasks notification
   */
  async sendOverdueNotification(
    options: OverdueNotificationOptions,
  ): Promise<EmailResult> {
    const template = this.templatesCache.get('overdue-notification');
    if (!template) {
      this.logger.error('Overdue notification template not found');
      return {
        success: false,
        error: 'Template not found',
        timestamp: new Date(),
      };
    }

    const html = template({
      ...options,
      appUrl: this.appUrl,
    });

    const taskCount = options.tasks.length;
    const subject = `You have ${taskCount} overdue ${taskCount === 1 ? 'task' : 'tasks'}`;

    return this.sendEmail({
      to: options.to,
      subject,
      html,
    });
  }

  /**
   * Send daily summary email
   */
  async sendDailySummary(options: DailySummaryOptions): Promise<EmailResult> {
    const template = this.templatesCache.get('daily-summary');
    if (!template) {
      this.logger.error('Daily summary template not found');
      return {
        success: false,
        error: 'Template not found',
        timestamp: new Date(),
      };
    }

    const html = template({
      ...options,
      appUrl: this.appUrl,
    });

    return this.sendEmail({
      to: options.to,
      subject: `Daily Task Summary - ${new Date(options.date).toLocaleDateString('en-GB')}`,
      html,
    });
  }

  /**
   * Send templated email with custom template and context
   */
  async sendTemplatedEmail(options: {
    to: string;
    subject: string;
    template: string;
    context: Record<string, unknown>;
  }): Promise<EmailResult> {
    if (!this.isEnabled) {
      this.logger.debug(
        `Email service disabled - would send ${options.template} email to ${options.to}`,
      );
      return {
        success: true,
        messageId: `mock-${Date.now()}`,
        timestamp: new Date(),
      };
    }

    const template = this.templatesCache.get(options.template);
    if (!template) {
      this.logger.error(`Template '${options.template}' not found`);
      return {
        success: false,
        error: 'Template not found',
        timestamp: new Date(),
      };
    }

    const html = template({
      ...options.context,
      appUrl: this.appUrl,
    });

    return this.sendEmail({
      to: options.to,
      subject: options.subject,
      html,
    });
  }

  /**
   * Send project invitation email
   */
  async sendProjectInvitation(
    options: ProjectInvitationOptions,
  ): Promise<EmailResult> {
    const template = this.templatesCache.get('project-invitation');
    if (!template) {
      this.logger.error('Project invitation template not found');
      return {
        success: false,
        error: 'Template not found',
        timestamp: new Date(),
      };
    }

    const html = template({
      ...options,
      appUrl: this.appUrl,
    });

    return this.sendEmail({
      to: options.to,
      subject: `Invitation to join project: ${options.projectName}`,
      html,
    });
  }
}
