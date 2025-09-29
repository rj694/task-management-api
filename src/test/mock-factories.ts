/**
 * Shared mock factories for testing
 *
 * This file provides typed mock factories to ensure consistent and type-safe test setup
 * across all test files. It helps eliminate ESLint errors related to unsafe `any` types
 * and unbound methods.
 */
import type { PrismaService } from '../database/prisma.service';
import type {
  ActivityLoggingService,
  CacheService,
  CacheWarmingService,
  SecurityLoggingService,
} from '../common/services';
import type {
  WarmingSummary,
  CacheWarmingStrategy,
} from '../common/services/cache-warming.service';
import type { WinstonLoggingService } from '../common/logging';
import type { ValidationMetricsService } from '../common/services/validation-metrics.service';
import type {
  FileValidationService,
  FileUploadService,
} from '../common/services';
import type {
  TypedWebSocketEmitterService,
  WebSocketEventService,
} from '@modules/notifications';
import type { QueueService } from '@modules/queues';
import type {
  LoginAttemptsService,
  IdentifierType,
  LoginAttemptStatus,
} from '@modules/auth/services/login-attempts.service';
import type {
  User,
  Project,
  Task,
  TaskAttachment,
  ActivityType,
} from '@prisma/client';

/**
 * Helper to create properly typed Jest mock function with all Jest methods
 * This ensures methods like mockResolvedValueOnce, mockRejectedValue are available
 */
const createMockFn = <T = any>(): jest.MockedFunction<
  (...args: any[]) => Promise<T>
> => {
  return jest.fn() as jest.MockedFunction<(...args: any[]) => Promise<T>>;
};

/**
 * Helper to create synchronous Jest mock function
 */
const createSyncMockFn = <T = any>(): jest.MockedFunction<
  (...args: any[]) => T
> => {
  return jest.fn() as jest.MockedFunction<(...args: any[]) => T>;
};

/**
 * Helper to create properly typed Prisma model mock
 */
const createPrismaModelMock = () => ({
  findUnique: jest.fn() as jest.MockedFunction<any>,
  findMany: jest.fn() as jest.MockedFunction<any>,
  findFirst: jest.fn() as jest.MockedFunction<any>,
  create: jest.fn() as jest.MockedFunction<any>,
  update: jest.fn() as jest.MockedFunction<any>,
  delete: jest.fn() as jest.MockedFunction<any>,
  deleteMany: jest.fn() as jest.MockedFunction<any>,
  count: jest.fn() as jest.MockedFunction<any>,
  upsert: jest.fn() as jest.MockedFunction<any>,
});

/**
 * Creates a properly typed mock for PrismaService with all common methods
 * Using direct Jest mocks to ensure proper TypeScript inference
 */
export const createMockPrismaService = (): jest.Mocked<PrismaService> => {
  const mockPrisma = {
    user: createPrismaModelMock(),
    project: createPrismaModelMock(),
    task: createPrismaModelMock(),
    taskAttachment: createPrismaModelMock(),
    taskComment: createPrismaModelMock(),
    taskTag: createPrismaModelMock(),
    tag: createPrismaModelMock(),
    projectMember: createPrismaModelMock(),
    refreshToken: createPrismaModelMock(),
    emailVerificationToken: createPrismaModelMock(),
    loginAttempt: createPrismaModelMock(),
    activity: createPrismaModelMock(),
    recurringTaskPattern: createPrismaModelMock(),
    $transaction: jest.fn() as jest.MockedFunction<any>,
    $connect: jest.fn() as jest.MockedFunction<any>,
    $disconnect: jest.fn() as jest.MockedFunction<any>,
    $executeRaw: jest.fn() as jest.MockedFunction<any>,
    $queryRaw: jest.fn() as jest.MockedFunction<any>,
    $runCommandRaw: jest.fn() as jest.MockedFunction<any>,
    $on: jest.fn() as jest.MockedFunction<any>,
    $extends: jest.fn() as jest.MockedFunction<any>,
  };

  return mockPrisma as unknown as jest.Mocked<PrismaService>;
};

/**
 * Creates a properly typed mock for ActivityLoggingService
 */
export const createMockActivityLoggingService =
  (): jest.Mocked<ActivityLoggingService> => {
    return {
      // Public methods
      logActivity: jest.fn().mockResolvedValue(undefined),
      logEntityChange: jest.fn().mockResolvedValue(undefined),
      createEntitySnapshot: jest.fn().mockReturnValue({}),
      getActivityFeed: jest.fn().mockResolvedValue([]),
      logActivitiesBatch: jest.fn().mockResolvedValue([]),
      getActivities: jest.fn().mockResolvedValue([]),
      getActivityStats: jest.fn().mockResolvedValue({}),
      cleanupOldActivities: jest.fn().mockResolvedValue(0),
      logActivityLegacy: jest.fn().mockResolvedValue(undefined),
      // Required properties for TypeScript compliance
      logger: {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
        verbose: jest.fn(),
      },
      DEFAULT_PAGE_SIZE: 50,
      MAX_BATCH_SIZE: 100,
      prisma: {} as any, // Avoid circular dependency
      diffService: {
        generateDiff: jest.fn().mockReturnValue({}),
      },
    } as unknown as jest.Mocked<ActivityLoggingService>;
  };

/**
 * Creates a properly typed mock for FileValidationService
 */
export const createMockFileValidationService =
  (): jest.Mocked<FileValidationService> => {
    return {
      // Public methods
      validateFile: jest.fn().mockResolvedValue({
        isValid: true,
        errors: [],
        mimeType: 'image/jpeg',
        fileSize: 1024,
        originalName: 'test.jpg',
        sanitizedName: 'test.jpg',
        fileExtension: '.jpg',
        checksum: 'mock-checksum',
      }),
      getValidationRules: jest.fn().mockReturnValue({
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg', 'image/png'],
        maxFilenameLength: 255,
      }),
      isImageFile: jest.fn().mockReturnValue(true),
      isDocumentFile: jest.fn().mockReturnValue(false),
      getAllowedExtensions: jest.fn().mockReturnValue(['.jpg', '.png', '.gif']),
      // Required private properties for TypeScript compliance
      logger: {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
        verbose: jest.fn(),
      },
      config: {
        maxFileSize: 5 * 1024 * 1024,
        allowedMimeTypes: ['image/jpeg', 'image/png'],
      },
      dangerousExtensions: new Set(['.exe', '.bat', '.cmd']),
      magicBytes: new Map(),
      configService: {} as any,
    } as unknown as jest.Mocked<FileValidationService>;
  };

/**
 * Creates a properly typed mock for FileUploadService
 */
export const createMockFileUploadService =
  (): jest.Mocked<FileUploadService> => {
    return {
      // Public methods
      storeFile: jest.fn().mockResolvedValue({
        success: true,
        storedFilename: 'uuid-123_test.jpg',
        uploadPath: '2023/01/15/uuid-123_test.jpg',
        fullPath: '/uploads/2023/01/15/uuid-123_test.jpg',
        fileSize: 1024,
        checksum: 'mock-checksum',
      }),
      retrieveFile: jest.fn().mockResolvedValue({
        success: true,
        buffer: Buffer.from('test content'),
        mimeType: 'image/jpeg',
        originalName: 'test.jpg',
        fileSize: 1024,
      }),
      deleteFile: jest.fn().mockResolvedValue(true),
      getUploadInfo: jest.fn().mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg', 'image/png'],
        maxFilesPerTask: 10,
      }),
      fileExists: jest.fn().mockResolvedValue(true),
      getFileSize: jest.fn().mockResolvedValue(1024),
      getFileModificationTime: jest.fn().mockResolvedValue(new Date()),
      cleanupOrphanedFiles: jest.fn().mockResolvedValue(0),
      getDirectorySize: jest.fn().mockResolvedValue(2048),
      // Required private properties for TypeScript compliance
      logger: {
        log: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
        verbose: jest.fn(),
      },
      config: {
        uploadPath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        maxFilesPerTask: 10,
      },
      baseUploadPath: '/uploads',
      configService: {} as any,
    } as unknown as jest.Mocked<FileUploadService>;
  };

/**
 * Creates a properly typed mock for TypedWebSocketEmitterService
 */
export const createMockWebSocketEmitterService =
  (): jest.Mocked<TypedWebSocketEmitterService> => {
    return {
      emitTaskAttachmentAdded: jest.fn(),
      emitTaskAttachmentDeleted: jest.fn(),
      emitTaskCreated: jest.fn(),
      emitTaskUpdated: jest.fn(),
      emitTaskDeleted: jest.fn(),
      emitTaskAssigned: jest.fn(),
      emitTaskStatusChanged: jest.fn(),
      emitRecurringPatternCreated: jest.fn(),
      emitRecurringPatternUpdated: jest.fn(),
      emitRecurringPatternDeleted: jest.fn(),
      emitRecurringPatternStateChanged: jest.fn(),
      emitTasksGeneratedFromPattern: jest.fn(),
      emitProjectCreated: jest.fn(),
      emitProjectUpdated: jest.fn(),
      emitProjectDeleted: jest.fn(),
      emitProjectMemberAdded: jest.fn(),
      emitProjectMemberRemoved: jest.fn(),
      emitProjectMemberRoleUpdated: jest.fn(),
      emitUserActivity: jest.fn(),
    } as unknown as jest.Mocked<TypedWebSocketEmitterService>;
  };

/**
 * Creates a properly typed mock for WebSocketEventService
 */
export const createMockWebSocketEventService =
  (): jest.Mocked<WebSocketEventService> =>
    ({
      setServer: jest.fn(),
      getRoomSize: jest.fn().mockReturnValue(0),
      getSocketRooms: jest.fn().mockReturnValue([]),
      getConnectionStats: jest.fn().mockReturnValue({
        totalConnections: 0,
        totalRooms: 0,
        connectionsByRoom: {},
      }),
      getProjectRoomName: jest
        .fn()
        .mockImplementation((projectId: string) => `project:${projectId}`),
      getUserRoomName: jest
        .fn()
        .mockImplementation((userId: string) => `user:${userId}`),
      isServerReady: jest.fn().mockReturnValue(true),
      broadcastPresenceStatusChange: jest.fn(),
      broadcastTypingStart: jest.fn(),
      broadcastTypingStop: jest.fn(),
      broadcastTaskViewingStart: jest.fn(),
      broadcastTaskViewingStop: jest.fn(),
      emitToRoom: jest.fn(),
      emitToProject: jest.fn(),
      emitToUser: jest.fn(),
      emitToAll: jest.fn(),
      getEventStats: jest.fn().mockReturnValue({}),
      getValidationErrorStats: jest.fn().mockReturnValue({}),
      resetStats: jest.fn(),
      getMonitoringData: jest.fn().mockReturnValue({}),
    }) as unknown as jest.Mocked<WebSocketEventService>;

/**
 * Creates a properly typed mock for CacheService
 */
export const createMockCacheService = (): jest.Mocked<CacheService> => {
  return {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    delByPattern: jest.fn(),
    reset: jest.fn(),
    getOrSet: jest
      .fn()
      .mockImplementation(
        async (key: string, factory: () => Promise<unknown>) => {
          // Simple mock implementation that just calls the factory
          return factory();
        },
      ),
    wrap: jest.fn(),
    keys: jest.fn(),
    ttl: jest.fn(),
  } as unknown as jest.Mocked<CacheService>;
};

/**
 * Creates a properly typed mock for CacheWarmingService
 */
export const createMockCacheWarmingService =
  (): jest.Mocked<CacheWarmingService> => {
    return {
      onApplicationBootstrap: jest.fn().mockResolvedValue(undefined),
      registerStrategy: jest.fn(),
      registerStrategies: jest.fn(),
      unregisterStrategy: jest.fn(),
      warmKeys: jest.fn().mockResolvedValue({
        totalStrategies: 0,
        successful: 0,
        failed: 0,
        totalExecutionTime: 0,
        results: [],
      } as WarmingSummary),
      isCurrentlyWarming: jest.fn().mockReturnValue(false),
      getRegisteredStrategies: jest.fn().mockReturnValue([]),
      warmCache: jest.fn().mockResolvedValue({
        totalStrategies: 0,
        successful: 0,
        failed: 0,
        totalExecutionTime: 0,
        results: [],
      } as WarmingSummary),
      warmAfterInvalidation: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<CacheWarmingService>;
  };

/**
 * Creates a properly typed mock for LoginAttemptsService
 */
export const createMockLoginAttemptsService =
  (): jest.Mocked<LoginAttemptsService> => {
    const mockStatus: LoginAttemptStatus = {
      isLocked: false,
      remainingAttempts: 5,
    };

    return {
      checkLockoutStatus: jest.fn().mockResolvedValue(mockStatus),
      recordFailedAttempt: jest.fn().mockResolvedValue(mockStatus),
      resetAttempts: jest.fn().mockResolvedValue(undefined),
      clearAttemptsOnSuccess: jest.fn().mockResolvedValue(undefined),
      cleanupExpiredLockouts: jest.fn().mockResolvedValue(0),
      getAttemptStatistics: jest.fn().mockResolvedValue({
        totalActiveIpBlocks: 0,
        totalActiveEmailBlocks: 0,
        recentFailedAttempts: 0,
        topBlockedIps: [],
        topBlockedEmails: [],
      }),
    } as unknown as jest.Mocked<LoginAttemptsService>;
  };

/**
 * Creates a properly typed mock for SecurityLoggingService
 */
export const createMockSecurityLoggingService =
  (): jest.Mocked<SecurityLoggingService> => {
    return {
      getSecurityMetrics: jest.fn().mockReturnValue({
        totalEvents: 0,
        eventsBySeverity: {},
        eventsByCategory: {},
        eventsByType: {},
        detectedPatterns: 0,
        criticalEvents: 0,
        highRiskEvents: 0,
        recentEvents: [],
      }),
      getSecurityEvents: jest.fn().mockReturnValue([]),
      getDetectedPatterns: jest.fn().mockReturnValue([]),
      updateAlertConfig: jest.fn(),
      clearSecurityEvents: jest.fn(),
      recordSecurityEvent: jest.fn().mockReturnValue({}),
      recordAuthenticationFailure: jest.fn().mockReturnValue({}),
      recordRateLimitViolation: jest.fn().mockReturnValue({}),
      recordSuspiciousPattern: jest.fn().mockReturnValue({}),
      recordInputValidationEvent: jest.fn().mockReturnValue({}),
    } as unknown as jest.Mocked<SecurityLoggingService>;
  };

/**
 * Creates a properly typed mock for QueueService
 */
export const createMockQueueService = (): jest.Mocked<QueueService> => {
  return {
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    addEmailJob: jest.fn().mockResolvedValue(undefined),
    scheduleTaskReminder: jest.fn().mockResolvedValue(undefined),
    scheduleOverdueNotification: jest.fn().mockResolvedValue(undefined),
    scheduleActivityCleanup: jest.fn().mockResolvedValue(undefined),
    scheduleRecurringTaskGeneration: jest.fn().mockResolvedValue(undefined),
    addExportJob: jest.fn().mockResolvedValue(undefined),
    getQueueStats: jest.fn().mockResolvedValue({
      notifications: { active: 0, waiting: 0, completed: 0, failed: 0 },
      taskReminders: { active: 0, waiting: 0, completed: 0, failed: 0 },
      activityCleanup: { active: 0, waiting: 0, completed: 0, failed: 0 },
      projectStatistics: { active: 0, waiting: 0, completed: 0, failed: 0 },
      recurringTasks: { active: 0, waiting: 0, completed: 0, failed: 0 },
      email: { active: 0, waiting: 0, completed: 0, failed: 0 },
      export: { active: 0, waiting: 0, completed: 0, failed: 0 },
    }),
    setupRecurringJobs: jest.fn().mockResolvedValue(undefined),
    checkTasksDueTodayForUser: jest.fn().mockResolvedValue(undefined),
    checkOverdueTasksForAllUsers: jest.fn().mockResolvedValue(undefined),
    cleanupOldActivities: jest.fn().mockResolvedValue(undefined),
    generateProjectStatistics: jest.fn().mockResolvedValue(undefined),
    processRecurringTasks: jest.fn().mockResolvedValue(undefined),
    cancelTaskReminder: jest.fn().mockResolvedValue(undefined),
    addTaskDueTodayNotification: jest.fn().mockResolvedValue(undefined),
    addOverdueTasksNotification: jest.fn().mockResolvedValue(undefined),
    scheduleSessionCleanup: jest.fn().mockResolvedValue(undefined),
    scheduleDailySummary: jest.fn().mockResolvedValue(undefined),
    scheduleWeeklySummary: jest.fn().mockResolvedValue(undefined),
    sendTaskReminder: jest.fn().mockResolvedValue(undefined),
    sendOverdueNotifications: jest.fn().mockResolvedValue(undefined),
    sendDailySummary: jest.fn().mockResolvedValue(undefined),
    sendWeeklySummary: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<QueueService>;
};

/**
 * Mock data factories for common entities
 */
export const mockDataFactories = {
  user: (overrides: Partial<User> = {}): User => ({
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
    ...overrides,
  }),

  project: (overrides: Partial<Project> = {}): Project => ({
    id: 'project-id-123',
    name: 'Test Project',
    description: 'Test project description',
    owner_id: 'user-id-123',
    color: '#3b82f6',
    start_date: null,
    end_date: null,
    priority: 'MEDIUM' as const,
    status: 'PLANNING' as const,
    is_archived: false,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    ...overrides,
  }),

  task: (overrides: Partial<Task> = {}): Task => ({
    id: 'task-id-123',
    title: 'Test Task',
    description: 'Test task description',
    status: 'TODO' as const,
    priority: 'MEDIUM' as const,
    position: 1,
    due_date: null,
    completed_at: null,
    is_archived: false,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    project_id: 'project-id-123',
    assignee_id: 'user-id-123',
    creator_id: 'user-id-123',
    parent_id: null,
    recurring_pattern_id: null,
    ...overrides,
  }),

  taskAttachment: (
    overrides: Partial<TaskAttachment> = {},
  ): TaskAttachment => ({
    id: 'attachment-id-123',
    original_filename: 'photo.jpg',
    stored_filename: 'uuid-123_photo.jpg',
    mime_type: 'image/jpeg',
    file_size: 1024,
    upload_path: '2023/01/15/uuid-123_photo.jpg',
    task_id: 'task-id-123',
    user_id: 'user-id-123',
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    ...overrides,
  }),
};

/**
 * Helper to create typed mock functions that avoid unbound method errors
 * Uses proper type casting for better TypeScript inference
 */
export const createTypedMockFn = <
  T extends (...args: any[]) => any,
>(): jest.MockedFunction<T> => {
  return jest.fn() as unknown as jest.MockedFunction<T>;
};

/**
 * Helper to create an activity log mock with proper typing
 */
export const createMockActivity = (
  type: ActivityType,
  overrides: Record<string, unknown> = {},
) => ({
  id: 'activity-id-123',
  type,
  description: `Mock activity: ${type}`,
  metadata: {},
  created_at: new Date(),
  user_id: 'user-id-123',
  project_id: 'project-id-123',
  task_id: 'task-id-123',
  ...overrides,
});

/**
 * Mock Winston Logging Service
 * Provides all logging methods with jest mocks
 */
export const createMockWinstonLoggingService =
  (): jest.Mocked<WinstonLoggingService> =>
    ({
      logger: {
        error: jest.fn(),
        warn: jest.fn(),
        info: jest.fn(),
        debug: jest.fn(),
        http: jest.fn(),
        log: jest.fn(),
        child: jest.fn(),
        on: jest.fn(),
        end: jest.fn(),
      } as any,
      error: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      verbose: jest.fn(),
      http: jest.fn(),
      logWithLevel: jest.fn(),
      audit: jest.fn(),
      performance: jest.fn(),
      security: jest.fn(),
      child: jest.fn().mockReturnValue({
        error: jest.fn(),
        warn: jest.fn(),
        log: jest.fn(),
        info: jest.fn(),
        debug: jest.fn(),
        verbose: jest.fn(),
        http: jest.fn(),
        logWithLevel: jest.fn(),
        audit: jest.fn(),
        performance: jest.fn(),
        security: jest.fn(),
        flush: jest.fn(),
        child: jest.fn(),
        withCorrelationId: jest.fn(),
        withRequestId: jest.fn(),
        withUser: jest.fn(),
        getWinstonLogger: jest.fn(),
        fatal: jest.fn(),
        setContext: jest.fn(),
      } as unknown as jest.Mocked<WinstonLoggingService>),
      withCorrelationId: jest.fn().mockReturnThis(),
      withRequestId: jest.fn().mockReturnThis(),
      withUser: jest.fn().mockReturnThis(),
      getWinstonLogger: jest.fn(),
      fatal: jest.fn(),
      flush: jest.fn().mockResolvedValue(undefined),
      setContext: jest.fn(),
    }) as unknown as jest.Mocked<WinstonLoggingService>;

/**
 * Mock Validation Metrics Service
 * Provides all metrics tracking methods with jest mocks
 */
export const createMockValidationMetricsService =
  (): jest.Mocked<ValidationMetricsService> =>
    ({
      recordSanitisation: jest.fn(),
      recordValidationErrors: jest.fn(),
      getCurrentErrorRate: jest.fn().mockReturnValue(0),
      getValidationErrorStats: jest.fn().mockReturnValue({
        totalErrors: 0,
        errorRate: 0,
        averageValidationTime: 0,
        validationTimeouts: 0,
        validationFailuresByType: {},
        validationFailuresByEndpoint: {},
      }),
      getValidationPerformanceMetrics: jest.fn().mockReturnValue({
        averageValidationTime: 0,
        p99ValidationTime: 0,
        p95ValidationTime: 0,
        validationTimeouts: 0,
        totalValidations: 0,
      }),
      getFieldValidationMetrics: jest.fn().mockReturnValue([]),
      getTopErrorEndpoints: jest.fn().mockReturnValue([]),
      getSanitisationStats: jest.fn().mockReturnValue({
        totalSanitisations: 0,
        sanitisationsByType: {},
        sanitisationsByField: {},
        averageSanitisationTime: 0,
        securityEventsDetected: 0,
      }),
      getSanitisationPerformanceMetrics: jest.fn().mockReturnValue({
        averageSanitisationTime: 0,
        p99SanitisationTime: 0,
        p95SanitisationTime: 0,
        totalSanitisations: 0,
      }),
      getRecentSecurityEvents: jest.fn().mockReturnValue([]),
      getTopSanitisationTypes: jest.fn().mockReturnValue([]),
      getTopSanitisationFields: jest.fn().mockReturnValue([]),
      resetMetrics: jest.fn(),
      getValidationReport: jest.fn().mockReturnValue({
        totalRequests: 0,
        validationErrors: 0,
        sanitisationEvents: 0,
        securityEvents: 0,
        errorRate: 0,
        averageValidationTime: 0,
      }),
      recordError: jest.fn(),
      getErrorRateStats: jest.fn().mockReturnValue({
        currentErrorRate: 0,
        totalErrors: 0,
        errorsByType: {},
        errorsByEndpoint: {},
        averageErrorRate: 0,
      }),
      getErrorTrends: jest.fn().mockReturnValue([]),
      getErrorCorrelations: jest.fn().mockReturnValue([]),
      resetAlerts: jest.fn(),
      updateAlertConfig: jest.fn(),
      recordSecurityAlert: jest.fn(),
    }) as unknown as jest.Mocked<ValidationMetricsService>;

/**
 * Authentication Mock Factories
 *
 * Enhanced factories for authentication testing with the new API client utilities.
 * These factories provide type-safe mocks for auth responses, JWT payloads, and tokens.
 */

/**
 * Creates a valid JWT payload for testing
 */
export const createMockJwtPayload = (
  overrides: Partial<{
    sub: string;
    email: string;
    username: string;
    iat: number;
    exp: number;
    jti: string;
  }> = {},
) => ({
  sub: 'user-id-123',
  email: 'test@example.com',
  username: 'testuser',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 900, // 15 minutes from now
  jti: 'token-id-123',
  ...overrides,
});

/**
 * Creates an expired JWT payload for testing token expiry scenarios
 */
export const createExpiredJwtPayload = (
  overrides: Partial<{
    sub: string;
    email: string;
    username: string;
    iat: number;
    exp: number;
  }> = {},
) => ({
  sub: 'user-id-123',
  email: 'test@example.com',
  username: 'testuser',
  iat: Math.floor(Date.now() / 1000) - 3600, // 1 hour ago
  exp: Math.floor(Date.now() / 1000) - 900, // 15 minutes ago (expired)
  ...overrides,
});

/**
 * Creates a mock authentication response matching the API client expectations
 */
export const createMockAuthResponse = (
  overrides: Partial<{
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    tokenType: string;
    user: {
      id: string;
      email: string;
      username?: string;
      firstName?: string;
      lastName?: string;
      isVerified: boolean;
      isActive: boolean;
      createdAt: Date;
      updatedAt: Date;
    };
  }> = {},
) => ({
  accessToken: 'mock-access-token-123',
  refreshToken: 'mock-refresh-token-456',
  expiresAt: Math.floor(Date.now() / 1000) + 900, // 15 minutes from now
  tokenType: 'Bearer',
  user: {
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
    isVerified: true,
    isActive: true,
    createdAt: new Date('2023-01-01'),
    updatedAt: new Date('2023-01-02'),
  },
  ...overrides,
});

/**
 * Creates mock refresh token data for database operations
 */
export const createMockRefreshToken = (
  overrides: Partial<{
    id: string;
    token: string;
    user_id: string;
    expires_at: Date;
    created_at: Date;
  }> = {},
) => ({
  id: 'refresh-token-id-123',
  token: 'mock-refresh-token-456',
  user_id: 'user-id-123',
  expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
  created_at: new Date(),
  ...overrides,
});

/**
 * Creates mock login credentials for testing
 */
export const createMockLoginCredentials = (
  overrides: Partial<{
    email: string;
    password: string;
  }> = {},
) => ({
  email: 'test@example.com',
  password: 'SecureTestPassword123!',
  ...overrides,
});

/**
 * Creates mock registration data for testing
 */
export const createMockRegistrationData = (
  overrides: Partial<{
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    username: string;
  }> = {},
) => ({
  email: `test-${Date.now()}@example.com`,
  password: 'SecureTestPassword123!',
  firstName: 'Test',
  lastName: 'User',
  username: `testuser${Date.now()}`,
  ...overrides,
});

/**
 * Creates mock authentication state for API client testing
 */
export const createMockAuthState = (
  overrides: Partial<{
    isAuthenticated: boolean;
    currentUser: {
      id: string;
      email: string;
      username?: string;
      firstName?: string;
      lastName?: string;
      isVerified: boolean;
      isActive: boolean;
    };
    tokens: {
      accessToken: string;
      refreshToken: string;
      expiresAt: number;
      tokenType: string;
    };
  }> = {},
) => ({
  isAuthenticated: true,
  currentUser: {
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
    isVerified: true,
    isActive: true,
  },
  tokens: {
    accessToken: 'mock-access-token-123',
    refreshToken: 'mock-refresh-token-456',
    expiresAt: Math.floor(Date.now() / 1000) + 900,
    tokenType: 'Bearer',
  },
  ...overrides,
});

/**
 * API Client Test Helpers
 *
 * Utilities for mocking API client responses and states in tests.
 */

/**
 * Creates a mock API client with pre-configured authentication state
 */
export const createMockApiClientState = (authenticated = true) => {
  const authState = createMockAuthState({ isAuthenticated: authenticated });

  return {
    isAuthenticated: () => authState.isAuthenticated,
    getCurrentUser: () => authState.currentUser,
    getValidToken: async () => authState.tokens.accessToken,
    getAuthorizationHeader: () =>
      `${authState.tokens.tokenType} ${authState.tokens.accessToken}`,
    clearAuth: jest.fn(),
    login: jest.fn().mockResolvedValue(createMockAuthResponse()),
    register: jest.fn().mockResolvedValue(createMockAuthResponse()),
    logout: jest.fn().mockResolvedValue(undefined),
    refreshToken: jest.fn().mockResolvedValue(authState.tokens.accessToken),
  };
};

/**
 * Authentication Test Scenarios
 *
 * Pre-built test scenarios for common authentication flows.
 */
export const authTestScenarios = {
  /**
   * Successful login scenario
   */
  successfulLogin: {
    credentials: createMockLoginCredentials(),
    response: createMockAuthResponse(),
    user: mockDataFactories.user(),
    refreshToken: createMockRefreshToken(),
  },

  /**
   * Successful registration scenario
   */
  successfulRegistration: {
    userData: createMockRegistrationData(),
    response: createMockAuthResponse(),
    user: mockDataFactories.user({ is_verified: false }), // New users are unverified
    refreshToken: createMockRefreshToken(),
  },

  /**
   * Failed login scenario (invalid credentials)
   */
  failedLogin: {
    credentials: createMockLoginCredentials({ password: 'wrong-password' }),
    error: {
      statusCode: 401,
      message: 'Invalid credentials',
    },
  },

  /**
   * Failed registration scenario (email already exists)
   */
  failedRegistration: {
    userData: createMockRegistrationData(),
    error: {
      statusCode: 409,
      message: 'Email already exists',
    },
  },

  /**
   * Token refresh scenario
   */
  tokenRefresh: {
    oldToken: 'old-access-token',
    refreshToken: 'valid-refresh-token',
    newTokens: {
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      expiresAt: Math.floor(Date.now() / 1000) + 900,
    },
  },

  /**
   * Expired token scenario
   */
  expiredToken: {
    token: 'expired-access-token',
    payload: createExpiredJwtPayload(),
    error: {
      statusCode: 401,
      message: 'Token has expired',
    },
  },

  /**
   * Invalid token scenario
   */
  invalidToken: {
    token: 'invalid-token',
    error: {
      statusCode: 401,
      message: 'Invalid token',
    },
  },
};

/**
 * Enhanced Mock Factories with Auth Integration
 *
 * Enhanced versions of existing factories that include authentication context.
 */
export const authIntegratedFactories = {
  /**
   * Creates a user with authentication context for testing
   */
  authenticatedUser: (overrides: Partial<User> = {}) => {
    const user = mockDataFactories.user(overrides);
    const authResponse = createMockAuthResponse({
      user: {
        id: user.id,
        email: user.email,
        username: user.username || undefined,
        firstName: user.first_name || undefined,
        lastName: user.last_name || undefined,
        isVerified: user.is_verified,
        isActive: user.is_active,
        createdAt: user.created_at,
        updatedAt: user.updated_at,
      },
    });

    return {
      user,
      authResponse,
      credentials: createMockLoginCredentials({ email: user.email }),
      refreshToken: createMockRefreshToken({ user_id: user.id }),
    };
  },

  /**
   * Creates a project with authenticated owner context
   */
  projectWithOwner: (
    userOverrides: Partial<User> = {},
    projectOverrides: Partial<Project> = {},
  ) => {
    const owner = authIntegratedFactories.authenticatedUser(userOverrides);
    const project = mockDataFactories.project({
      owner_id: owner.user.id,
      ...projectOverrides,
    });

    return {
      project,
      owner,
    };
  },

  /**
   * Creates a task with authenticated creator and assignee context
   */
  taskWithAuthContext: (
    creatorOverrides: Partial<User> = {},
    assigneeOverrides: Partial<User> = {},
    taskOverrides: Partial<Task> = {},
  ) => {
    const creator = authIntegratedFactories.authenticatedUser(creatorOverrides);
    const assignee =
      authIntegratedFactories.authenticatedUser(assigneeOverrides);
    const project = mockDataFactories.project({ owner_id: creator.user.id });
    const task = mockDataFactories.task({
      project_id: project.id,
      creator_id: creator.user.id,
      assignee_id: assignee.user.id,
      ...taskOverrides,
    });

    return {
      task,
      project,
      creator,
      assignee,
    };
  },
};
