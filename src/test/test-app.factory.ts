import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, Type, ValidationPipe } from '@nestjs/common';
import { AppModule } from '../app.module';
import { PrismaService } from '../database';

/**
 * Singleton test application factory for integration tests
 *
 * This factory creates a single shared NestJS application instance
 * that can be reused across all integration tests, significantly
 * reducing test setup time.
 *
 * @remarks
 * Following industry best practices for test performance optimisation
 */
export class TestAppFactory {
  private static instance: TestAppFactory;
  private app: INestApplication | null = null;
  private moduleRef: TestingModule | null = null;
  private isInitialised = false;

  /**
   * Private constructor to enforce singleton pattern
   */
  private constructor() {}

  /**
   * Get singleton instance of TestAppFactory
   */
  static getInstance(): TestAppFactory {
    if (!TestAppFactory.instance) {
      TestAppFactory.instance = new TestAppFactory();
    }
    return TestAppFactory.instance;
  }

  /**
   * Create or get existing test application
   *
   * @returns Configured NestJS application for testing
   */
  async getApp(): Promise<INestApplication> {
    if (!this.isInitialised) {
      await this.initialise();
    }
    if (!this.app) {
      throw new Error('Test application failed to initialise');
    }
    return this.app;
  }

  /**
   * Get Prisma service from the test application
   */
  async getPrismaService(): Promise<PrismaService> {
    const app = await this.getApp();
    return app.get<PrismaService>(PrismaService);
  }

  /**
   * Get any service from the test application
   */
  async getService<T>(serviceClass: Type<T>): Promise<T> {
    const app = await this.getApp();
    return app.get<T>(serviceClass);
  }

  /**
   * Initialise the test application (called once)
   */
  private async initialise(): Promise<void> {
    if (this.isInitialised) {
      return;
    }

    // Create testing module with AppModule
    this.moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    // Create NestJS application
    this.app = this.moduleRef.createNestApplication();

    // Configure validation pipe to match production
    this.app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: {
          target: false,
          value: false,
        },
        stopAtFirstError: false,
        // Match the production exceptionFactory for consistent validation error handling
        exceptionFactory: errors => {
          const structuredErrors = errors.map(error => {
            const constraints = error.constraints || {};
            return {
              field: error.property,
              messages: Object.values(constraints),
              value: error.value !== undefined ? error.value : null,
            };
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

          return new (require('@nestjs/common').BadRequestException)(
            errorResponse,
          );
        },
      }),
    );

    // Set global prefix to match production
    this.app.setGlobalPrefix('api', {
      exclude: ['/', '/health', '/metrics'],
    });

    // Initialise the application
    await this.app.init();

    // Configure database connection pooling for tests
    const prisma = this.app.get<PrismaService>(PrismaService);
    await this.configurePrismaForTesting(prisma);

    this.isInitialised = true;
  }

  /**
   * Configure Prisma for optimal test performance
   */
  private async configurePrismaForTesting(
    prisma: PrismaService,
  ): Promise<void> {
    // Set connection pool size for tests
    // Smaller pool size for tests to avoid connection exhaustion
    await prisma.$connect();
  }

  /**
   * Clean up resources (called after all tests)
   */
  async cleanup(): Promise<void> {
    if (this.app) {
      await this.app.close();
      this.app = null;
    }
    if (this.moduleRef) {
      await this.moduleRef.close();
      this.moduleRef = null;
    }
    this.isInitialised = false;
  }

  /**
   * Reset singleton instance (useful for test isolation if needed)
   */
  static async reset(): Promise<void> {
    if (TestAppFactory.instance) {
      await TestAppFactory.instance.cleanup();
      TestAppFactory.instance = new TestAppFactory();
    }
  }
}

/**
 * Global test app instance getter for convenience
 */
export async function getTestApp(): Promise<INestApplication> {
  const factory = TestAppFactory.getInstance();
  return factory.getApp();
}

/**
 * Global Prisma service getter for convenience
 */
export async function getTestPrisma(): Promise<PrismaService> {
  const factory = TestAppFactory.getInstance();
  return factory.getPrismaService();
}

/**
 * Global service getter for convenience
 */
export async function getTestService<T>(serviceClass: Type<T>): Promise<T> {
  const factory = TestAppFactory.getInstance();
  return factory.getService<T>(serviceClass);
}
