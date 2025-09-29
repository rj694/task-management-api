import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';

/**
 * Email configuration for sending notifications
 * Supports SMTP and popular email services
 */
export const emailConfig = registerAs('email', () => ({
  enabled: process.env.EMAIL_ENABLED === 'true',
  autoVerifyWhenDisabled:
    process.env.AUTO_VERIFY_WHEN_EMAIL_DISABLED !== 'false', // Default true for backward compatibility
  service: process.env.EMAIL_SERVICE, // 'gmail', 'sendgrid', etc.
  host: process.env.EMAIL_HOST || 'localhost',
  port: parseInt(process.env.EMAIL_PORT || '587', 10),
  secure: process.env.EMAIL_SECURE === 'true', // true for 465, false for other ports
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  from:
    process.env.EMAIL_FROM || 'Task Management <noreply@taskmanagement.com>',
  rejectUnauthorized: process.env.EMAIL_REJECT_UNAUTHORIZED !== 'false',

  // Rate limiting for email sending
  rateLimit: {
    maxEmails: parseInt(process.env.EMAIL_RATE_LIMIT_MAX || '100', 10),
    windowMs: parseInt(process.env.EMAIL_RATE_LIMIT_WINDOW || '3600000', 10), // 1 hour
  },

  // Retry configuration
  retry: {
    attempts: parseInt(process.env.EMAIL_RETRY_ATTEMPTS || '3', 10),
    delay: parseInt(process.env.EMAIL_RETRY_DELAY || '5000', 10), // 5 seconds
  },

  // Template configuration
  templates: {
    path: process.env.EMAIL_TEMPLATES_PATH || 'src/modules/email/templates',
    cache: process.env.EMAIL_TEMPLATES_CACHE === 'true',
  },

  // Default notification settings
  notifications: {
    taskReminderHours: parseInt(process.env.TASK_REMINDER_HOURS || '24', 10),
    dailySummaryTime: process.env.DAILY_SUMMARY_TIME || '09:00',
    overdueCheckInterval: parseInt(
      process.env.OVERDUE_CHECK_INTERVAL || '86400000',
      10,
    ), // 24 hours
  },
}));

/**
 * Joi validation schema for email configuration with enhanced validation
 */
export const emailValidationSchema = Joi.object({
  EMAIL_ENABLED: Joi.boolean()
    .default(false)
    .description(
      'Enable email functionality. When false, auto-verification behaviour depends on AUTO_VERIFY_WHEN_EMAIL_DISABLED.',
    ),
  AUTO_VERIFY_WHEN_EMAIL_DISABLED: Joi.boolean()
    .default(true)
    .description(
      'Automatically verify users when email is disabled. Set to false for testing unverified user scenarios. WARNING: Never disable this in production when EMAIL_ENABLED=false.',
    ),
  EMAIL_SERVICE: Joi.string()
    .valid('gmail', 'sendgrid', 'ses', 'smtp')
    .optional()
    .description('Email service provider'),
  EMAIL_HOST: Joi.string()
    .when('EMAIL_ENABLED', {
      is: true,
      then: Joi.required().messages({
        'any.required': 'EMAIL_HOST is required when EMAIL_ENABLED=true',
      }),
      otherwise: Joi.optional(),
    })
    .description('SMTP server hostname'),
  EMAIL_PORT: Joi.number().port().default(587).description('SMTP server port'),
  EMAIL_SECURE: Joi.boolean()
    .default(false)
    .description('Use secure connection (true for port 465)'),
  EMAIL_USER: Joi.string()
    .when('EMAIL_ENABLED', {
      is: true,
      then: Joi.required().messages({
        'any.required': 'EMAIL_USER is required when EMAIL_ENABLED=true',
      }),
      otherwise: Joi.optional(),
    })
    .description('SMTP authentication username'),
  EMAIL_PASS: Joi.string()
    .when('EMAIL_ENABLED', {
      is: true,
      then: Joi.required().messages({
        'any.required': 'EMAIL_PASS is required when EMAIL_ENABLED=true',
      }),
      otherwise: Joi.optional(),
    })
    .description('SMTP authentication password'),
  EMAIL_FROM: Joi.string()
    .email()
    .optional()
    .description('Default sender email address'),
  EMAIL_REJECT_UNAUTHORIZED: Joi.boolean()
    .default(true)
    .description('Reject unauthorised certificates'),
  EMAIL_RATE_LIMIT_MAX: Joi.number()
    .min(1)
    .default(100)
    .description('Maximum emails per window'),
  EMAIL_RATE_LIMIT_WINDOW: Joi.number()
    .min(60000)
    .default(3600000)
    .description('Rate limit window in milliseconds'),
  EMAIL_RETRY_ATTEMPTS: Joi.number()
    .min(0)
    .max(10)
    .default(3)
    .description('Number of retry attempts for failed emails'),
  EMAIL_RETRY_DELAY: Joi.number()
    .min(1000)
    .default(5000)
    .description('Delay between retry attempts in milliseconds'),
  EMAIL_TEMPLATES_PATH: Joi.string()
    .optional()
    .description('Path to email templates directory'),
  EMAIL_TEMPLATES_CACHE: Joi.boolean()
    .default(true)
    .description('Cache compiled email templates'),
  TASK_REMINDER_HOURS: Joi.number()
    .min(1)
    .max(168)
    .default(24)
    .description('Hours before due date to send reminder'),
  DAILY_SUMMARY_TIME: Joi.string()
    .pattern(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .default('09:00')
    .description('Time to send daily summary (HH:mm format)'),
  OVERDUE_CHECK_INTERVAL: Joi.number()
    .min(3600000)
    .default(86400000)
    .description('Interval to check for overdue tasks in milliseconds'),
});

/**
 * Email configuration interface for type safety
 */
export interface EmailConfiguration {
  enabled: boolean;
  autoVerifyWhenDisabled: boolean;
  service?: string;
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user?: string;
    pass?: string;
  };
  from: string;
  rejectUnauthorized: boolean;
  rateLimit: {
    maxEmails: number;
    windowMs: number;
  };
  retry: {
    attempts: number;
    delay: number;
  };
  templates: {
    path: string;
    cache: boolean;
  };
  notifications: {
    taskReminderHours: number;
    dailySummaryTime: string;
    overdueCheckInterval: number;
  };
}
