import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import type { Type, Provider } from '@nestjs/common';
import {
  createMockActivityLoggingService,
  createMockFileValidationService,
  createMockFileUploadService,
  createMockWebSocketEmitterService,
  createMockWebSocketEventService,
} from './mock-factories';

import { PrismaService } from '../database';
import { ActivityLoggingService } from '../common/services/activity-logging.service';
import { FileValidationService, FileUploadService } from '../common/services';
import {
  WebSocketEventService,
  TypedWebSocketEmitterService,
} from '@modules/notifications';

/**
 * Service Testing Helper
 *
 * Provides standardised mocking and setup for service unit tests.
 * Addresses common dependency injection issues in NestJS testing.
 */
export class ServiceTestingHelper {
  /**
   * Creates a standardised mock for PrismaService
   */
  static createPrismaMock(): jest.Mocked<PrismaService> {
    return {
      // User operations
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      // Project operations
      project: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      projectMember: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      // Task operations
      task: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      taskAttachment: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      taskComment: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      taskDependency: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      // Recurring task operations
      recurringTaskPattern: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      // Activity operations
      activity: {
        findMany: jest.fn(),
        create: jest.fn(),
        count: jest.fn(),
      },
      // Tag operations
      tag: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      taskTag: {
        findMany: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      // Template operations
      taskTemplate: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      // Auth operations
      refreshToken: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
      },
      emailVerificationToken: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      oAuthAccount: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      // Utility methods
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback(this),
      ),
      $connect: jest.fn(),
      $disconnect: jest.fn(),
    } as unknown as jest.Mocked<PrismaService>;
  }

  /**
   * Creates a standardised mock for ActivityLoggingService
   */
  static createActivityLoggingMock(): jest.Mocked<ActivityLoggingService> {
    return createMockActivityLoggingService();
  }

  /**
   * Creates a standardised mock for FileValidationService
   */
  static createFileValidationMock(): jest.Mocked<FileValidationService> {
    return createMockFileValidationService();
  }

  /**
   * Creates a standardised mock for FileUploadService
   */
  static createFileUploadMock(): jest.Mocked<FileUploadService> {
    return createMockFileUploadService();
  }

  /**
   * Creates a standardised mock for WebSocketEventService
   */
  static createWebSocketEventMock(): jest.Mocked<WebSocketEventService> {
    return createMockWebSocketEventService();
  }

  /**
   * Creates a standardised mock for TypedWebSocketEmitterService
   */
  static createTypedWebSocketEmitterMock(): jest.Mocked<TypedWebSocketEmitterService> {
    return createMockWebSocketEmitterService();
  }

  /**
   * Sets up standard logger mocks to suppress console output during tests
   */
  static setupLoggerMocks(): void {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'verbose').mockImplementation(() => {});
  }

  /**
   * Creates a testing module with standardised mocks for common services
   */
  static async createTestingModule<T>(
    serviceClass: Type<T>,
    additionalProviders: Provider[] = [],
    additionalMocks: Record<string, unknown> = {},
  ): Promise<{
    module: TestingModule;
    service: T;
    mocks: {
      prisma: jest.Mocked<PrismaService>;
      activityLogging: jest.Mocked<ActivityLoggingService>;
      fileValidation: jest.Mocked<FileValidationService>;
      fileUpload: jest.Mocked<FileUploadService>;
      webSocketEvent: jest.Mocked<WebSocketEventService>;
      typedWebSocketEmitter: jest.Mocked<TypedWebSocketEmitterService>;
    };
  }> {
    // Set up logger mocks
    this.setupLoggerMocks();

    // Create standard mocks
    const mocks = {
      prisma: this.createPrismaMock(),
      activityLogging: this.createActivityLoggingMock(),
      fileValidation: this.createFileValidationMock(),
      fileUpload: this.createFileUploadMock(),
      webSocketEvent: this.createWebSocketEventMock(),
      typedWebSocketEmitter: this.createTypedWebSocketEmitterMock(),
    };

    // Override with additional mocks if provided
    Object.assign(mocks, additionalMocks);

    // Create testing module
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        serviceClass,
        {
          provide: PrismaService,
          useValue: mocks.prisma,
        },
        {
          provide: ActivityLoggingService,
          useValue: mocks.activityLogging,
        },
        {
          provide: FileValidationService,
          useValue: mocks.fileValidation,
        },
        {
          provide: FileUploadService,
          useValue: mocks.fileUpload,
        },
        {
          provide: WebSocketEventService,
          useValue: mocks.webSocketEvent,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mocks.typedWebSocketEmitter,
        },
        ...additionalProviders,
      ],
    }).compile();

    const service = module.get<T>(serviceClass);

    return {
      module,
      service,
      mocks,
    };
  }

  /**
   * Cleans up after tests by restoring all mocks
   */
  static cleanup(): void {
    jest.restoreAllMocks();
  }
}
