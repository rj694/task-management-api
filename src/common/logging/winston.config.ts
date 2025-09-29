import { ConfigService } from '@nestjs/config';
import * as winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import type { Configuration, AppConfig } from '@config';

/**
 * Winston configuration factory
 *
 * Creates environment-specific Winston configuration with appropriate
 * transports, formatters, and log rotation settings.
 */
export function createWinstonConfig(
  configService: ConfigService<Configuration>,
): winston.LoggerOptions {
  const appConfig = configService.get<AppConfig>('app');
  if (!appConfig) {
    throw new Error('App configuration not found');
  }

  const isDevelopment = appConfig.environment === 'development';
  const isTest = appConfig.environment === 'test';
  const isProduction = appConfig.environment === 'production';

  // Base log format with timestamp and correlation ID
  const baseFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    winston.format.errors({ stack: true }),
    winston.format.metadata({
      fillExcept: ['message', 'level', 'timestamp', 'label'],
    }),
  );

  // Console format for development
  const consoleFormat = winston.format.combine(
    baseFormat,
    winston.format.colorize(),
    winston.format.printf(({ timestamp, level, message, metadata }) => {
      const meta = (metadata as Record<string, unknown>) || {};
      const correlationValue = meta.correlationId ?? meta.requestId ?? '';
      const correlationId =
        typeof correlationValue === 'string'
          ? correlationValue
          : correlationValue
            ? JSON.stringify(correlationValue)
            : '';
      const correlationInfo = correlationId ? ` [${correlationId}]` : '';
      const metadataStr =
        Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
      return `${String(timestamp)} [${String(level)}]${correlationInfo} ${String(message)}${metadataStr}`;
    }),
  );

  // JSON format for production and file logs
  const jsonFormat = winston.format.combine(baseFormat, winston.format.json());

  // Create transports array
  const transports: winston.transport[] = [];

  // Console transport (always enabled except in test)
  if (!isTest) {
    transports.push(
      new winston.transports.Console({
        level: isDevelopment ? 'debug' : 'info',
        format: isDevelopment ? consoleFormat : jsonFormat,
      }),
    );
  }

  // File transports (production and development)
  if (!isTest) {
    // Combined log file with daily rotation
    transports.push(
      new DailyRotateFile({
        filename: 'logs/application-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '20m',
        maxFiles: '30d',
        level: isDevelopment ? 'debug' : 'info',
        format: jsonFormat,
        createSymlink: true,
        symlinkName: 'application-current.log',
      }),
    );

    // Error-specific log file
    transports.push(
      new DailyRotateFile({
        filename: 'logs/error-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '10m',
        maxFiles: '30d',
        level: 'error',
        format: jsonFormat,
        createSymlink: true,
        symlinkName: 'error-current.log',
      }),
    );

    // Audit log file for security and activity events
    transports.push(
      new DailyRotateFile({
        filename: 'logs/audit-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '20m',
        maxFiles: '90d', // Keep audit logs longer
        level: 'info',
        format: winston.format.combine(
          baseFormat,
          winston.format.json(),
          // Add audit flag to metadata
          winston.format.metadata({ key: 'audit' }),
        ),
        createSymlink: true,
        symlinkName: 'audit-current.log',
      }),
    );
  }

  return {
    level: isProduction ? 'info' : 'debug',
    transports,
    // Handle uncaught exceptions and unhandled rejections
    exceptionHandlers: isTest
      ? []
      : [
          new DailyRotateFile({
            filename: 'logs/exceptions-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            maxFiles: '30d',
            format: jsonFormat,
          }),
        ],
    rejectionHandlers: isTest
      ? []
      : [
          new DailyRotateFile({
            filename: 'logs/rejections-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            maxFiles: '30d',
            format: jsonFormat,
          }),
        ],
    exitOnError: false,
    // Add default metadata
    defaultMeta: {
      service: 'task-management-api',
      environment: appConfig.environment,
    },
  };
}
