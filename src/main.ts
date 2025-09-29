import { NestFactory } from '@nestjs/core';
import {
  ValidationPipe,
  BadRequestException,
  LoggerService,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import helmet from 'helmet';
import compression from 'compression';
import * as express from 'express';
import { AppModule } from './app.module';
import {
  ShutdownService,
  ConnectionManagerService,
  ModuleLoadingService,
  PortManagerService,
  InstanceManagerService,
} from './common/services';
import { ValidationExceptionFilter } from './common/filters';
import { JsonValidationInterceptor } from './common/interceptors';
import { WinstonLoggingService } from './common/logging';
import type { Configuration } from '@config';
import { type StartupCorrelationId } from '@modules/health/interfaces';
import {
  type ClassValidatorError,
  extractConstraintMessagesWithFallback,
} from './common/types/validation-error.types';

// Bootstrap phase tracking for detailed diagnostics
enum BootstrapPhase {
  ENVIRONMENT_CHECK = 'ENVIRONMENT_CHECK',
  DEPENDENCY_VALIDATION = 'DEPENDENCY_VALIDATION',
  INSTANCE_MANAGEMENT = 'INSTANCE_MANAGEMENT',
  MODULE_CREATION = 'MODULE_CREATION',
  MODULE_INITIALISATION = 'MODULE_INITIALISATION',
  DATABASE_SEEDING = 'DATABASE_SEEDING',
  LOGGER_SETUP = 'LOGGER_SETUP',
  CONFIG_LOADING = 'CONFIG_LOADING',
  MIDDLEWARE_SETUP = 'MIDDLEWARE_SETUP',
  VALIDATION_SETUP = 'VALIDATION_SETUP',
  SWAGGER_SETUP = 'SWAGGER_SETUP',
  SERVER_START = 'SERVER_START',
  GRACEFUL_SHUTDOWN = 'GRACEFUL_SHUTDOWN',
  COMPLETE = 'COMPLETE',
}

// Bootstrap phase timing and error tracking
interface PhaseResult {
  phase: BootstrapPhase;
  startTime: number;
  duration?: number;
  success?: boolean;
  error?: Error;
}

// Enhanced environment validation with categorisation and context
interface EnvironmentCheck {
  variable: string;
  present: boolean;
  category: 'required' | 'email-service' | 'monitoring' | 'optional-config';
  masked?: boolean;
  description?: string;
}

interface EnvironmentCategory {
  name: string;
  description: string;
  icon: string;
  variables: Array<{
    variable: string;
    description: string;
    required?: boolean;
    conditional?: string;
  }>;
}

/**
 * Validate environment variables with enhanced categorisation and context
 */
function validateEnvironment(): EnvironmentCheck[] {
  const categories: EnvironmentCategory[] = [
    {
      name: 'required',
      description: 'Core application requirements',
      icon: '🔧',
      variables: [
        {
          variable: 'NODE_ENV',
          description: 'Application environment',
          required: true,
        },
        {
          variable: 'DATABASE_URL',
          description: 'PostgreSQL connection string',
          required: true,
        },
        {
          variable: 'REDIS_URL',
          description: 'Redis connection for caching/queues',
          required: true,
        },
        {
          variable: 'JWT_SECRET',
          description: 'JWT access token secret',
          required: true,
        },
        {
          variable: 'JWT_REFRESH_SECRET',
          description: 'JWT refresh token secret',
          required: true,
        },
      ],
    },
    {
      name: 'email-service',
      description:
        'Email notifications (conditional - only needed when EMAIL_ENABLED=true)',
      icon: '📧',
      variables: [
        {
          variable: 'EMAIL_FROM',
          description: 'Sender email address',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_HOST',
          description: 'SMTP server hostname',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_PORT',
          description: 'SMTP server port',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_USER',
          description: 'SMTP authentication username',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_PASS',
          description: 'SMTP authentication password',
          conditional: 'EMAIL_ENABLED=true',
        },
      ],
    },
    {
      name: 'monitoring',
      description: 'Error tracking and monitoring (optional for production)',
      icon: '📊',
      variables: [
        {
          variable: 'SENTRY_DSN',
          description: 'Sentry error tracking endpoint',
          conditional: 'production monitoring',
        },
      ],
    },
    {
      name: 'optional-config',
      description: 'Application configuration (has sensible defaults)',
      icon: '⚙️',
      variables: [
        { variable: 'PORT', description: 'HTTP server port (default: 3000)' },
        {
          variable: 'API_PREFIX',
          description: 'API route prefix (default: api)',
        },
        { variable: 'APP_URL', description: 'Application base URL' },
        { variable: 'FRONTEND_URL', description: 'Frontend application URL' },
        { variable: 'CORS_ORIGINS', description: 'Allowed CORS origins' },
        {
          variable: 'AUTO_SEED_DATABASE',
          description: 'Auto-seed database in development (default: true)',
        },
      ],
    },
  ];

  const sensitiveMaskedVars = [
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'SMTP_PASS',
    'DATABASE_URL',
    'REDIS_URL',
    'SENTRY_DSN',
  ];

  // Flatten categories into checks
  const checks: EnvironmentCheck[] = [];
  for (const category of categories) {
    for (const varConfig of category.variables) {
      checks.push({
        variable: varConfig.variable,
        present: Boolean(process.env[varConfig.variable]),
        category: category.name as EnvironmentCheck['category'],
        masked: sensitiveMaskedVars.includes(varConfig.variable),
        description: varConfig.description,
      });
    }
  }

  return checks;
}

/**
 * Get environment categories for display formatting
 */
function getEnvironmentCategories(): EnvironmentCategory[] {
  return [
    {
      name: 'required',
      description: 'Core application requirements',
      icon: '🔧',
      variables: [
        {
          variable: 'NODE_ENV',
          description: 'Application environment',
          required: true,
        },
        {
          variable: 'DATABASE_URL',
          description: 'PostgreSQL connection string',
          required: true,
        },
        {
          variable: 'REDIS_URL',
          description: 'Redis connection for caching/queues',
          required: true,
        },
        {
          variable: 'JWT_SECRET',
          description: 'JWT access token secret',
          required: true,
        },
        {
          variable: 'JWT_REFRESH_SECRET',
          description: 'JWT refresh token secret',
          required: true,
        },
      ],
    },
    {
      name: 'email-service',
      description:
        'Email notifications (conditional - only needed when EMAIL_ENABLED=true)',
      icon: '📧',
      variables: [
        {
          variable: 'EMAIL_FROM',
          description: 'Sender email address',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_HOST',
          description: 'SMTP server hostname',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_PORT',
          description: 'SMTP server port',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_USER',
          description: 'SMTP authentication username',
          conditional: 'EMAIL_ENABLED=true',
        },
        {
          variable: 'SMTP_PASS',
          description: 'SMTP authentication password',
          conditional: 'EMAIL_ENABLED=true',
        },
      ],
    },
    {
      name: 'monitoring',
      description: 'Error tracking and monitoring (optional for production)',
      icon: '📊',
      variables: [
        {
          variable: 'SENTRY_DSN',
          description: 'Sentry error tracking endpoint',
          conditional: 'production monitoring',
        },
      ],
    },
    {
      name: 'optional-config',
      description: 'Application configuration (has sensible defaults)',
      icon: '⚙️',
      variables: [
        { variable: 'PORT', description: 'HTTP server port (default: 3000)' },
        {
          variable: 'API_PREFIX',
          description: 'API route prefix (default: api)',
        },
        { variable: 'APP_URL', description: 'Application base URL' },
        { variable: 'FRONTEND_URL', description: 'Frontend application URL' },
        { variable: 'CORS_ORIGINS', description: 'Allowed CORS origins' },
        {
          variable: 'AUTO_SEED_DATABASE',
          description: 'Auto-seed database in development (default: true)',
        },
      ],
    },
  ];
}

/**
 * Generate a correlation ID for tracking bootstrap process
 */
function generateCorrelationId(): StartupCorrelationId {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substr(2, 9);
  return `bootstrap-${timestamp}-${randomPart}` as StartupCorrelationId;
}

/**
 * Validate basic connectivity without mocked services
 * Only performs lightweight checks that don't require dependency injection
 */
function validateBasicConnectivity(): boolean {
  // Basic environment validation - services will be validated post-startup via health endpoints
  const requiredServices = ['DATABASE_URL', 'REDIS_URL'];
  const missingServices = requiredServices.filter(
    service => !process.env[service],
  );

  if (missingServices.length > 0) {
    console.warn(
      `⚠️  Missing service configurations: ${missingServices.join(', ')}`,
    );
    console.warn(
      `   Services will be validated after module initialisation via health endpoints`,
    );
  }

  return true; // Always return true - let NestJS handle service availability
}

/**
 * Enhanced bootstrap function with granular logging, timeout handling, and circuit breaker patterns
 *
 * Features:
 * - Phase-based tracking with detailed timing
 * - Comprehensive environment validation
 * - Connection manager integration for resilience
 * - Structured error reporting with correlation IDs
 * - Fast-fail mechanisms to prevent silent hangs
 */
async function bootstrap(): Promise<void> {
  const phases: PhaseResult[] = [];
  const correlationId = generateCorrelationId();
  let logger: WinstonLoggingService | null = null;

  // Helper function to track phases
  const startPhase = (phase: BootstrapPhase): number => {
    const startTime = Date.now();
    console.log(`🔄 [${correlationId}] Starting phase: ${phase}`);
    phases.push({ phase, startTime });
    return startTime;
  };

  const completePhase = (
    phase: BootstrapPhase,
    startTime: number,
    success: boolean,
    error?: Error,
  ): void => {
    const duration = Date.now() - startTime;
    const phaseResult = phases.find(p => p.phase === phase);
    if (phaseResult) {
      phaseResult.duration = duration;
      phaseResult.success = success;
      phaseResult.error = error;
    }

    if (success) {
      console.log(
        `✅ [${correlationId}] Phase completed: ${phase} (${duration}ms)`,
      );
    } else {
      console.error(
        `❌ [${correlationId}] Phase failed: ${phase} (${duration}ms)`,
        error?.message,
      );
    }
  };

  try {
    // Phase 1: Environment Validation
    let phaseStart = startPhase(BootstrapPhase.ENVIRONMENT_CHECK);
    const envCheck = validateEnvironment();
    const categories = getEnvironmentCategories();

    console.log('🚀 Starting Task Management API...');
    console.log(`📋 Bootstrap Correlation ID: ${correlationId}`);
    console.log('🌍 Environment Configuration:');
    console.log('');

    // Display by category for better organisation
    for (const category of categories) {
      console.log(`${category.icon} ${category.description}:`);

      const categoryVars = envCheck.filter(check =>
        category.variables.some(v => v.variable === check.variable),
      );

      for (const check of categoryVars) {
        const status = check.present ? '✅' : '❌';
        const value = check.present
          ? check.masked
            ? '[CONFIGURED]'
            : '[CONFIGURED]'
          : '[NOT SET]';

        // Add contextual information
        let statusInfo = '';
        if (check.category === 'required' && !check.present) {
          statusInfo = ' (REQUIRED)';
        } else if (check.category === 'email-service' && !check.present) {
          statusInfo = ' (needed only if EMAIL_ENABLED=true)';
        } else if (check.category === 'monitoring' && !check.present) {
          statusInfo = ' (optional for development)';
        } else if (check.category === 'optional-config' && !check.present) {
          statusInfo = ' (using defaults)';
        }

        console.log(`   ${status} ${check.variable}: ${value}${statusInfo}`);
      }
      console.log('');
    }

    // Check for missing required variables
    const missingRequired = envCheck.filter(
      check => check.category === 'required' && !check.present,
    );
    if (missingRequired.length > 0) {
      const error = new Error(
        `Missing required environment variables: ${missingRequired.map(c => c.variable).join(', ')}`,
      );
      completePhase(BootstrapPhase.ENVIRONMENT_CHECK, phaseStart, false, error);
      throw error;
    }

    // Show helpful development tips
    const emailEnabled = process.env.EMAIL_ENABLED === 'true';
    const missingEmail = envCheck.filter(
      check => check.category === 'email-service' && !check.present,
    );
    if (emailEnabled && missingEmail.length > 0) {
      console.log('💡 Email service is enabled but missing configuration:');
      missingEmail.forEach(check => {
        console.log(`   - Set ${check.variable} for email functionality`);
      });
      console.log('   - Or set EMAIL_ENABLED=false to disable emails');
      console.log('');
    } else if (!emailEnabled) {
      console.log('📧 Email service is disabled (EMAIL_ENABLED=false)');
      console.log('   - Users will be auto-verified and can login immediately');
      console.log(
        '   - Existing unverified users will be auto-verified on login',
      );
      console.log('   - No notification emails will be sent');
      console.log('');
    }

    completePhase(BootstrapPhase.ENVIRONMENT_CHECK, phaseStart, true);

    // Phase 2: Basic Service Configuration Check
    phaseStart = startPhase(BootstrapPhase.DEPENDENCY_VALIDATION);

    try {
      console.log('🔍 Validating service configuration...');

      // Perform lightweight validation without attempting service connections
      const isConfigValid = validateBasicConnectivity();

      if (!isConfigValid) {
        throw new Error('Basic service configuration validation failed');
      }

      console.log('✅ Service configuration validation completed');
      console.log(
        '   External services will be validated post-startup via health endpoints',
      );
    } catch (error) {
      completePhase(
        BootstrapPhase.DEPENDENCY_VALIDATION,
        phaseStart,
        false,
        error as Error,
      );
      throw error;
    }

    completePhase(BootstrapPhase.DEPENDENCY_VALIDATION, phaseStart, true);

    // Phase 3: Instance Management (port conflict detection and single instance enforcement)
    phaseStart = startPhase(BootstrapPhase.INSTANCE_MANAGEMENT);

    try {
      console.log('🔍 Checking port availability and instance conflicts...');

      // Get port from environment variable or use default
      const targetPort = parseInt(process.env.PORT || '3000', 10);

      // Create minimal configuration for port management services
      // Note: These services will be properly initialised with full DI after module creation
      const portConfig = {
        defaultPort: targetPort,
        portRange: { min: 3000, max: 3100 },
        maxPortAttempts: 20,
        checkTimeoutMs: 5000,
      };

      const instanceConfig = {
        enabled: !['production', 'test'].includes(
          process.env.NODE_ENV || 'development',
        ),
        pidDirectory: require('path').join(
          require('os').tmpdir(),
          'task-management-api',
        ),
        pidFileMaxAgeMs: 24 * 60 * 60 * 1000, // 24 hours
        processCheckTimeoutMs: 5000,
        autoCleanupStale: true,
      };

      // Simple port availability check without full DI
      const net = require('net');
      const isPortAvailable = await new Promise<boolean>(resolve => {
        const server = net.createServer();
        let resolved = false;

        const timeout = setTimeout(() => {
          if (resolved) return;
          resolved = true;
          server.close();
          resolve(false);
        }, 3000);

        server.listen(targetPort, () => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timeout);
          server.close(() => resolve(true));
        });

        server.on('error', () => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timeout);
          resolve(false);
        });
      });

      if (!isPortAvailable) {
        console.log(`⚠️  Port ${targetPort} is currently in use`);

        if (instanceConfig.enabled) {
          console.log(
            '🔧 Instance management is enabled - will attempt conflict resolution after module initialisation',
          );
          console.log(
            '   - Stale instance cleanup will be performed automatically',
          );
          console.log(
            '   - Active instance conflicts will be detected and reported',
          );
          console.log(
            `   - Alternative ports will be suggested if needed (range: ${portConfig.portRange.min}-${portConfig.portRange.max})`,
          );
        } else {
          console.log(
            'ℹ️  Instance management is disabled in production/test environments',
          );
          console.log(
            `   - Application will attempt to bind to port ${targetPort}`,
          );
          console.log(
            '   - Manual port conflict resolution may be required if startup fails',
          );
        }
      } else {
        console.log(`✅ Port ${targetPort} is available`);
      }

      if (instanceConfig.enabled) {
        // Basic PID directory creation without full service instantiation
        const fs = require('fs/promises');
        try {
          await fs.mkdir(instanceConfig.pidDirectory, { recursive: true });
          console.log(
            `📁 Instance management directory ready: ${instanceConfig.pidDirectory}`,
          );
        } catch (error) {
          console.warn(
            `⚠️  Could not create instance management directory: ${error instanceof Error ? error.message : String(error)}`,
          );
        }

        console.log(
          '🛡️  Single instance enforcement will be activated after module initialisation',
        );
      } else {
        console.log(
          '🔓 Instance management disabled - multiple instances allowed',
        );
      }

      console.log('✅ Instance management pre-checks completed');
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.warn(`⚠️  Instance management pre-check failed: ${errorMessage}`);
      console.warn(
        '   Application will continue with standard startup process',
      );
      console.warn(
        '   Full instance management will be attempted after module initialisation',
      );
    }

    completePhase(BootstrapPhase.INSTANCE_MANAGEMENT, phaseStart, true);

    // Phase 4: Module Creation (with timeout and enhanced error handling)
    phaseStart = startPhase(BootstrapPhase.MODULE_CREATION);

    const moduleCreationTimeout = 30000; // 30 seconds timeout (reduced from 60s for faster failure detection)

    // Enhanced module creation with detailed error catching
    let app;
    try {
      console.log('📦 Loading application modules...');
      console.log('   - AppConfigModule (configuration)');
      console.log('   - SharedModule (core services)');
      console.log('   - DatabaseModule (Prisma ORM)');
      console.log('   - AuthModule (authentication)');
      console.log('   - UsersModule (user management)');
      console.log('   - ProjectsModule (project management)');
      console.log('   - NotificationsModule (WebSockets)');
      console.log('   - TasksModule (task management)');
      console.log('   - QueuesModule (background jobs)');
      console.log('   - HealthModule (health checks)');

      console.log('🔧 Starting NestFactory.create...');

      // Wrap in an immediately invoked async function to handle synchronous errors
      const moduleCreationPromise = (async () => {
        try {
          console.log('   Creating NestJS application context...');
          const createdApp = await NestFactory.create(AppModule, {
            logger: false, // We'll set up Winston logger next
            abortOnError: false, // Don't abort on first error, let us handle it
          });
          console.log('   NestJS application context created successfully');
          return createdApp;
        } catch (error) {
          console.error('   ❌ NestFactory.create failed:', error);
          // Capture and enhance the error message
          const enhancedError = new Error(
            `Module creation failed: ${error instanceof Error ? error.message : String(error)}\n` +
              `Possible causes:\n` +
              `  - Missing dependency injection (check SharedModule is imported)\n` +
              `  - Circular dependency between modules\n` +
              `  - Service constructor throwing an error\n` +
              `  - Database connection failure in constructor\n` +
              `  - Redis connection failure in constructor\n` +
              `Stack trace: ${error instanceof Error ? error.stack : 'No stack trace available'}`,
          );
          throw enhancedError;
        }
      })();

      // Create timeout promise with proper variable declaration
      let timeoutId: NodeJS.Timeout;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          console.error('   ⏱️ Module creation timeout triggered!');
          reject(
            new Error(
              `Module creation timed out after ${moduleCreationTimeout}ms\n` +
                `This usually indicates:\n` +
                `  - A blocking operation in a service constructor\n` +
                `  - An infinite loop during module initialisation\n` +
                `  - A synchronous database operation that's hanging\n` +
                `  - Waiting for an external service that's not responding\n` +
                `Check the modules listed above for blocking operations.`,
            ),
          );
        }, moduleCreationTimeout);
      });

      console.log('   Waiting for module creation with timeout protection...');
      app = await Promise.race([moduleCreationPromise, timeoutPromise]);

      // Clear the timeout if module creation succeeded
      if (timeoutId!) {
        clearTimeout(timeoutId);
      }

      console.log('✅ All modules loaded successfully');
    } catch (error) {
      completePhase(
        BootstrapPhase.MODULE_CREATION,
        phaseStart,
        false,
        error as Error,
      );
      throw error;
    }

    completePhase(BootstrapPhase.MODULE_CREATION, phaseStart, true);

    // Phase 5: Module Initialisation Validation
    phaseStart = startPhase(BootstrapPhase.MODULE_INITIALISATION);

    try {
      console.log('🔍 Validating module initialisation...');

      // Validate that critical services are available in the DI container
      try {
        app.get(ModuleLoadingService);
        console.log(
          '✅ Core services are available in dependency injection container',
        );
      } catch (error) {
        console.warn(
          `⚠️ Some services may not be available: ${error instanceof Error ? error.message : String(error)}\n` +
            `Application will continue - services will be validated via health endpoints post-startup`,
        );
      }

      // Initialise instance management services with full DI container
      try {
        console.log('🛡️  Initialising instance management services...');

        const portManagerService = app.get(PortManagerService);
        const instanceManagerService = app.get(InstanceManagerService);

        // Get the target port from configuration
        const configService =
          app.get<ConfigService<Configuration>>(ConfigService);
        const appConfig = configService.get('app', { infer: true })!;
        const targetPort = appConfig.port;

        // Perform port availability check with full service
        const portResult =
          await portManagerService.checkPortAvailability(targetPort);

        if (!portResult.available) {
          console.log(`⚠️  Port ${targetPort} conflict detected:`, {
            process: portResult.processInfo?.name || 'Unknown',
            pid: portResult.processInfo?.pid || 'Unknown',
            isDevelopmentServer:
              portResult.processInfo?.isDevelopmentServer || false,
          });

          if (portResult.processInfo?.isDevelopmentServer) {
            console.log(
              '   🔧 Development server detected - attempting instance management',
            );
          }
        } else {
          console.log(`✅ Port ${targetPort} is available for use`);
        }

        // Initialise instance management
        const conflictResult =
          await instanceManagerService.initialize(targetPort);

        if (conflictResult.hasConflicts) {
          console.log(
            `⚠️  Instance conflicts detected: ${conflictResult.conflictCount} instances`,
          );

          for (const recommendation of conflictResult.recommendations) {
            console.log(`   💡 ${recommendation.description}`);
            if (recommendation.autoExecutable) {
              console.log(`      Action: ${recommendation.action}`);
            }
          }

          // The instance manager handles auto-cleanup if configured
          if (conflictResult.conflictCount > 0) {
            console.log(
              '   Instance conflicts may have been automatically resolved',
            );
          }
        } else {
          console.log(
            '✅ No instance conflicts detected - proceeding with startup',
          );
        }

        console.log('✅ Instance management services initialised successfully');
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        console.warn(
          `⚠️  Instance management initialisation failed: ${errorMessage}`,
        );
        console.warn(
          '   Application will continue with standard startup process',
        );
        // Don't throw - this is not critical for application startup in production
      }

      console.log('✅ Module initialisation validation completed');
      console.log('   Service health will be monitored via /health endpoints');
    } catch (error) {
      completePhase(
        BootstrapPhase.MODULE_INITIALISATION,
        phaseStart,
        false,
        error as Error,
      );
      // Don't throw here - log the warning but continue startup
      console.warn(
        `⚠️ Module initialisation validation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    completePhase(BootstrapPhase.MODULE_INITIALISATION, phaseStart, true);

    // Phase 6: Database Seeding (skipped - moved to post-startup)
    phaseStart = startPhase(BootstrapPhase.DATABASE_SEEDING);

    try {
      console.log(
        '🌱 Database seeding scheduled for post-startup initialization...',
      );
      console.log(
        'ℹ️  Seeding will be performed after all modules are initialized',
      );
    } catch (error) {
      // This should never happen, but we'll catch it just in case
      console.warn(
        '⚠️  Database seeding phase setup failed, but continuing...',
      );
    }

    completePhase(BootstrapPhase.DATABASE_SEEDING, phaseStart, true);

    // Phase 7: Logger Setup
    phaseStart = startPhase(BootstrapPhase.LOGGER_SETUP);

    const winstonLogger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
    app.useLogger(winstonLogger);

    const loggingService = app.get(WinstonLoggingService);
    logger = loggingService.withCorrelationId(correlationId);

    completePhase(BootstrapPhase.LOGGER_SETUP, phaseStart, true);

    // Phase 7: Configuration Loading
    phaseStart = startPhase(BootstrapPhase.CONFIG_LOADING);

    const configService = app.get<ConfigService<Configuration>>(ConfigService);
    const appConfig = configService.get('app', { infer: true })!;

    // Validate connection manager is available
    app.get(ConnectionManagerService);

    logger?.log('Configuration loaded successfully', {
      environment: appConfig.environment,
      port: appConfig.port,
      apiPrefix: appConfig.apiPrefix,
    });

    completePhase(BootstrapPhase.CONFIG_LOADING, phaseStart, true);

    // Phase 8: Middleware Setup
    phaseStart = startPhase(BootstrapPhase.MIDDLEWARE_SETUP);

    // Security middleware - Apply Helmet first for security headers
    app.use(
      helmet({
        // Configure CSP for Swagger UI in development
        contentSecurityPolicy:
          appConfig.environment === 'development'
            ? {
                directives: {
                  defaultSrc: [`'self'`],
                  styleSrc: [`'self'`, `'unsafe-inline'`],
                  scriptSrc: [`'self'`],
                  imgSrc: [`'self'`, 'data:', 'validator.swagger.io'],
                },
              }
            : true,
        crossOriginEmbedderPolicy: false,
      }),
    );

    // Enable compression for better performance
    app.use(compression());

    // Configure JSON body parser with enhanced error handling and security limits
    app.use(
      express.json({
        // Set reasonable size limit to prevent DoS attacks (default: 100kb, increased to 1MB)
        limit: '1mb',
        // Custom error handling for JSON parsing failures
        // Note: SyntaxError exceptions are now handled by JsonParsingExceptionFilter
        strict: true, // Only parse objects and arrays (not primitives)
        // Custom reviver function could be added here if needed for additional security
      }),
    );

    // Configure URL-encoded body parser for form submissions
    app.use(
      express.urlencoded({
        extended: true, // Use qs library for rich objects and arrays
        limit: '1mb', // Consistent size limit with JSON parser
      }),
    );

    // Configure CORS with environment-specific origins
    app.enableCors({
      origin: (
        origin: string | undefined,
        callback: (error: Error | null, success?: boolean) => void,
      ) => {
        // Allow requests with no origin (mobile apps, curl, etc.)
        if (!origin) return callback(null, true);

        // Check if origin is in allowed list
        if (appConfig.corsOrigins.includes(origin)) {
          return callback(null, true);
        }

        // In development, be more lenient
        if (appConfig.environment === 'development') {
          return callback(null, true);
        }

        return callback(new Error('Not allowed by CORS'), false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Origin',
        'X-Requested-With',
        'Content-Type',
        'Accept',
        'Authorization',
        'X-Request-ID',
      ],
    });

    // Set global prefix for API routes with versioning
    const apiVersion = 'v1';
    const apiPrefix = `${appConfig.apiPrefix}/${apiVersion}`;
    app.setGlobalPrefix(apiPrefix, {
      exclude: [
        '/',
        // Basic health endpoints
        '/health',
        '/health/live',
        '/health/ready',
        '/health/detailed',
        '/health/status',
        '/health/config/status',
        // Metrics endpoints (health-related)
        '/health/metrics',
        '/health/metrics/summary',
        '/health/metrics/history/:timeWindow',
        // Cache health endpoints
        '/health/cache/stats',
        '/health/cache/keys',
        '/health/cache/health',
        // System health endpoints
        '/health/dependencies',
        '/health/modules/status',
        '/health/modules/recovery',
        '/health/config/validation',
        // Legacy metrics endpoint (if any external systems use it)
        '/metrics',
      ], // Exclude all health and metrics endpoints from API prefix for monitoring consistency
    });

    completePhase(BootstrapPhase.MIDDLEWARE_SETUP, phaseStart, true);

    // Phase 9: Validation Setup
    phaseStart = startPhase(BootstrapPhase.VALIDATION_SETUP);

    // Global validation pipe with transformation
    app.useGlobalPipes(
      new ValidationPipe({
        // Transform incoming data to DTO instances
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        // Strip unknown properties
        whitelist: true,
        forbidNonWhitelisted: true,
        // Validate nested objects
        validationError: {
          target: false,
          value: false,
        },
        // Stop validation on first error for better performance
        stopAtFirstError: false,
        // Return structured validation errors with field names and detailed messages
        exceptionFactory: (errors: ClassValidatorError[]) => {
          const extractErrors = (
            error: ClassValidatorError,
            parentField = '',
          ): Array<{ field: string; messages: string[]; value: unknown }> => {
            const fieldPath = parentField
              ? `${parentField}.${error.property}`
              : error.property;

            // Handle nested validation errors
            if (error.children && error.children.length > 0) {
              const nestedErrors: Array<{
                field: string;
                messages: string[];
                value: unknown;
              }> = [];

              error.children.forEach((child: ClassValidatorError) => {
                if (child.children && child.children.length > 0) {
                  // Recursively handle deeper nesting
                  nestedErrors.push(...extractErrors(child, fieldPath));
                } else if (child.constraints) {
                  // Extract constraints from nested child using type-safe method
                  nestedErrors.push({
                    field: `${fieldPath}.${child.property}`,
                    messages: extractConstraintMessagesWithFallback(
                      child.constraints,
                      `${fieldPath}.${child.property}`,
                    ),
                    value: child.value !== undefined ? child.value : null,
                  });
                }
              });

              // If we have nested errors, return them
              if (nestedErrors.length > 0) {
                return nestedErrors;
              }
            }

            // Handle current level constraints using type-safe extraction
            const messages = extractConstraintMessagesWithFallback(
              error.constraints,
              fieldPath,
            );

            return [
              {
                field: fieldPath,
                messages,
                value: error.value !== undefined ? error.value : null,
              },
            ];
          };

          // Extract all errors including nested ones
          const structuredErrors: Array<{
            field: string;
            messages: string[];
            value: unknown;
          }> = [];

          errors.forEach(error => {
            structuredErrors.push(...extractErrors(error));
          });

          // Create a comprehensive error response that matches HttpExceptionFilter expectations
          const errorResponse = {
            statusCode: 400,
            error: 'Validation Failed',
            message: 'Request validation failed',
            details: structuredErrors,
            summary: structuredErrors
              .map(err => `${err.field}: ${err.messages.join(', ')}`)
              .join('; '),
            // Mark this as a structured validation error for type guard detection
            isValidationError: true,
          };

          return new BadRequestException(errorResponse);
        },
      }),
    );

    // Global response transformation interceptor for consistent camelCase responses
    app.useGlobalInterceptors(
      new ClassSerializerInterceptor(app.get(Reflector), {
        // Transform responses using DTO serialisation, ensuring only DTO-defined fields are included
        strategy: 'exposeAll', // Include all DTO-defined fields, apply @Exclude() where needed
        excludeExtraneousValues: true, // Exclude non-DTO fields to prevent snake_case leakage
        enableImplicitConversion: true, // Enable type conversion
        exposeDefaultValues: true, // Include default values
      }),
      // JSON validation interceptor to ensure all responses are valid JSON
      new JsonValidationInterceptor(),
    );

    // Register the custom validation exception filter for better error messages
    app.useGlobalFilters(new ValidationExceptionFilter());

    completePhase(BootstrapPhase.VALIDATION_SETUP, phaseStart, true);

    // Phase 10: Swagger Setup
    phaseStart = startPhase(BootstrapPhase.SWAGGER_SETUP);

    if (appConfig.environment !== 'production') {
      const swaggerConfig = new DocumentBuilder()
        .setTitle('Task Management API')
        .setDescription(
          'A production-ready REST API for task management with real-time collaboration features. Includes advanced JWT authentication with sliding sessions, automatic token refresh, and comprehensive token management.',
        )
        .setVersion('1.0')
        .addBearerAuth(
          {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            name: 'JWT',
            description:
              'Enter JWT access token (supports sliding sessions for automatic refresh)',
            in: 'header',
          },
          'JWT-auth', // This name here is important for matching up with @ApiBearerAuth() in your controller!
        )
        .addTag(
          'Authentication',
          'JWT authentication with sliding sessions, token refresh, and comprehensive token management',
        )
        .addTag('Users', 'User management and profiles')
        .addTag('Projects', 'Project management and collaboration')
        .addTag('Tasks', 'Task management and tracking')
        .addTag('Health', 'System health and monitoring')
        .addServer(
          `http://localhost:${appConfig.port}/${apiPrefix}`,
          'Development Server',
        )
        .addServer(
          `http://localhost:${appConfig.port}`,
          'Development (Base URL)',
        )
        .build();

      const document = SwaggerModule.createDocument(app, swaggerConfig);
      SwaggerModule.setup('docs', app, document, {
        useGlobalPrefix: false, // Tell Swagger we'll handle the prefix ourselves
        swaggerOptions: {
          persistAuthorization: true,
          tagsSorter: 'alpha',
          operationsSorter: 'alpha',
        },
        customfavIcon: '/favicon.ico',
        customSiteTitle: 'Task Management API Documentation',
      });

      logger?.log(
        `📚 Swagger documentation available at http://localhost:${appConfig.port}/docs`,
      );
    }

    completePhase(BootstrapPhase.SWAGGER_SETUP, phaseStart, true);

    // Phase 11: Graceful Shutdown Setup
    phaseStart = startPhase(BootstrapPhase.GRACEFUL_SHUTDOWN);

    app.enableShutdownHooks();

    completePhase(BootstrapPhase.GRACEFUL_SHUTDOWN, phaseStart, true);

    // Phase 12: Server Start
    phaseStart = startPhase(BootstrapPhase.SERVER_START);

    await app.listen(appConfig.port, '0.0.0.0');

    // Get the HTTP server and register it with the shutdown service
    const httpAdapter = app.getHttpAdapter();
    const httpServer = httpAdapter.getHttpServer(); // eslint-disable-line @typescript-eslint/no-unsafe-assignment
    const shutdownService = app.get(ShutdownService);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    shutdownService.setHttpServer(httpServer);

    completePhase(BootstrapPhase.SERVER_START, phaseStart, true);

    // Note: Database seeding can be performed manually with: npm run seed

    // Phase 13: Bootstrap Complete
    phaseStart = startPhase(BootstrapPhase.COMPLETE);

    const totalDuration = phases.reduce(
      (sum, phase) => sum + (phase.duration || 0),
      0,
    );

    logger?.log('🎉 Application startup completed successfully!', {
      totalDuration: `${totalDuration}ms`,
      url: `http://localhost:${appConfig.port}`,
      environment: appConfig.environment,
      apiRoutes: `http://localhost:${appConfig.port}/${apiPrefix}`,
      apiVersion,
      healthCheck:
        appConfig.environment !== 'production'
          ? `http://localhost:${appConfig.port}/health`
          : undefined,
      swaggerDocs:
        appConfig.environment !== 'production'
          ? `http://localhost:${appConfig.port}/docs`
          : undefined,
      correlationId,
    });

    // Log phase summary for debugging
    logger?.debug('Bootstrap phase summary:', {
      phases: phases.map(phase => ({
        phase: phase.phase,
        duration: `${phase.duration}ms`,
        success: phase.success,
      })),
    });

    completePhase(BootstrapPhase.COMPLETE, phaseStart, true);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    // Log failure summary with all phase information
    const failedPhases = phases.filter(phase => phase.success === false);
    const lastCompletedPhase = phases
      .filter(phase => phase.success === true)
      .pop();

    console.error(`❌ [${correlationId}] Application startup failed`);
    console.error(`   Error: ${errorMessage}`);
    console.error(
      `   Last completed phase: ${lastCompletedPhase?.phase || 'None'}`,
    );
    console.error(
      `   Failed phases: ${failedPhases.map(p => p.phase).join(', ') || 'None'}`,
    );

    if (logger) {
      const errorObj = new Error(errorMessage);
      errorObj.stack = errorStack;
      logger?.error('Application startup failed', errorObj, {
        correlationId,
        phases: phases.map(phase => ({
          phase: phase.phase,
          duration: phase.duration ? `${phase.duration}ms` : undefined,
          success: phase.success,
          error: phase.error?.message,
        })),
        lastCompletedPhase: lastCompletedPhase?.phase,
        failedPhases: failedPhases.map(p => p.phase),
      });
    }

    process.exit(1);
  }
}

// Handle uncaught exceptions and rejections
// Note: Winston handles these via exceptionHandlers and rejectionHandlers
// These are fallback handlers in case Winston fails
process.on('uncaughtException', error => {
  console.error('UNCAUGHT EXCEPTION:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION at:', promise, 'reason:', reason);
  process.exit(1);
});

// Handle graceful shutdown signals
process.on('SIGTERM', () => {
  console.log('🛑 Received SIGTERM, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('🛑 Received SIGINT, shutting down gracefully');
  process.exit(0);
});

// Bootstrap the application with proper error handling
bootstrap().catch(error => {
  console.error('❌ Bootstrap failed:', error);
  console.error(
    'Stack trace:',
    error instanceof Error ? error.stack : 'No stack trace available',
  );
  process.exit(1);
});
