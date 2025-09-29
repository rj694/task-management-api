import { Module, Global } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import * as redisStore from 'cache-manager-ioredis-yet';
import type { RedisConfiguration, Configuration } from '../../config';

import { CacheService } from '../services/cache.service';
import { ActivityLoggingService } from '../services/activity-logging.service';
import { ActivityDiffService } from '../services/activity-diff.service';
import { ConnectionManagerService } from '../services/connection-manager.service';
import { SecurityLoggingService } from '../services/security-logging.service';
import { ValidationMetricsService } from '../services/validation-metrics.service';
import { ErrorClassificationService } from '../services/error-classification.service';
import { CacheStatisticsService } from '../services/cache-statistics.service';
import { CacheWarmingService } from '../services/cache-warming.service';
import { SentryService } from '../services/sentry.service';
import { ShutdownService } from '../services/shutdown.service';
import { FileValidationService } from '../services/file-validation.service';
import { FileUploadService } from '../services/file-upload.service';
import { InstanceManagerService } from '../services/instance-manager.service';
import { PortManagerService } from '../services/port-manager.service';
import { StartupHealthService } from '../services/startup-health.service';
import { ModuleLoadingService } from '../services/module-loading.service';
import { LoggingModule } from '../logging';
import { ProjectMembershipGuard } from './guards';
import { DataLoaderModule } from '../dataloaders/dataloader.module';

/**
 * Shared module providing core services without circular dependencies
 *
 * This module contains services that are used across the application
 * but don't create circular dependencies. It's marked as @Global to make
 * its exports available throughout the application.
 */
@Global()
@Module({
  imports: [
    LoggingModule,
    DataLoaderModule,
    // Note: CacheModule is conditionally registered via custom provider below
    // to handle Redis connection failures gracefully
  ],
  providers: [
    // Note: CACHE_MANAGER is not provided here to avoid blocking on Redis connection
    // CacheService uses @Optional decorator to handle missing cache manager gracefully

    // Core services
    CacheService,
    ActivityLoggingService,
    ActivityDiffService,
    ConnectionManagerService,
    SecurityLoggingService,
    ValidationMetricsService,
    ErrorClassificationService,
    CacheStatisticsService,
    CacheWarmingService,
    SentryService,
    ShutdownService,
    FileValidationService,
    FileUploadService,
    InstanceManagerService,
    PortManagerService,
    StartupHealthService,
    ModuleLoadingService,

    // Guards
    ProjectMembershipGuard,
  ],
  exports: [
    // Export all services
    CacheService,
    ActivityLoggingService,
    ActivityDiffService,
    ConnectionManagerService,
    SecurityLoggingService,
    ValidationMetricsService,
    ErrorClassificationService,
    CacheStatisticsService,
    CacheWarmingService,
    SentryService,
    ShutdownService,
    FileValidationService,
    FileUploadService,
    InstanceManagerService,
    PortManagerService,
    StartupHealthService,
    ModuleLoadingService,

    // Guards
    ProjectMembershipGuard,

    // Export modules
    LoggingModule,
    DataLoaderModule,
  ],
})
export class SharedModule {}
