import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AppConfigModule, type Configuration } from './config';
import { SharedModule } from './common/shared'; // Import SharedModule for ConnectionManagerService
import { DatabaseModule } from './database';
import { AuthModule } from './modules/auth';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { UsersModule } from './modules/users';
import { ProjectsModule } from './modules/projects';
import { TasksModule } from './modules/tasks';
import { NotificationsModule } from './modules/notifications';
import { QueuesModule } from './modules/queues';
import { HealthModule } from './modules/health';
import { ThrottlerModuleEnhanced } from './modules/throttler';
import {
  HttpExceptionFilter,
  AllExceptionsFilter,
  JsonParsingExceptionFilter,
} from './common/filters';
import {
  RequestIdInterceptor,
  LoggingInterceptor,
  MetricsInterceptor,
  CacheInterceptor,
  CacheHeadersInterceptor,
  FieldSelectionInterceptor,
  DebounceInterceptor,
  ContentTypeValidationInterceptor,
} from './common/interceptors';
import { EnhancedThrottlerGuard } from './common/guards/enhanced-throttler.guard';
import { RateLimitHeadersInterceptor } from './common/interceptors/rate-limit-headers.interceptor';

@Module({
  imports: [
    AppConfigModule, // Global configuration with Joi validation
    SharedModule, // Shared services including ConnectionManagerService (MUST come before DatabaseModule - PrismaService depends on ConnectionManagerService)
    DatabaseModule, // Database module with Prisma (depends on SharedModule for ConnectionManagerService)
    AuthModule, // Authentication module with JWT and Passport
    UsersModule, // User profile management and account operations
    ProjectsModule, // Projects module with CRUD and authorisation
    NotificationsModule, // Real-time WebSocket notifications
    TasksModule, // Tasks module with full task management (imports NotificationsModule for IWebSocketTaskEmitter)
    QueuesModule, // Background job processing with Bull queues
    HealthModule, // Health checks and monitoring endpoints
    ThrottlerModuleEnhanced, // Enhanced rate limiting with Redis storage and comprehensive headers
  ],
  controllers: [AppController],
  providers: [
    AppService,

    // Global interceptors (order matters - request ID first for correlation)
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestIdInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ContentTypeValidationInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: CacheInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: CacheHeadersInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: FieldSelectionInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: DebounceInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RateLimitHeadersInterceptor,
    },

    // Global exception filters (order matters - most specific first)
    {
      provide: APP_FILTER,
      useFactory: (configService: ConfigService<Configuration>) => {
        return new JsonParsingExceptionFilter(configService);
      },
      inject: [ConfigService],
    },
    {
      provide: APP_FILTER,
      useFactory: (configService: ConfigService<Configuration>) => {
        return new HttpExceptionFilter(configService);
      },
      inject: [ConfigService],
    },
    {
      provide: APP_FILTER,
      useFactory: (configService: ConfigService<Configuration>) => {
        return new AllExceptionsFilter(configService);
      },
      inject: [ConfigService],
    },

    // Enhanced global rate limiting guard with Redis storage
    {
      provide: APP_GUARD,
      useClass: EnhancedThrottlerGuard,
    },

    // Global JWT authentication guard - properly configured with direct import
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
