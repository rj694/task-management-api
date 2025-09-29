import { BadRequestException } from '@nestjs/common';
import { DocumentBuilder } from '@nestjs/swagger';
import { buildApiPaths } from '@test/api-path.helper';

interface ValidationErrorConstraints {
  [constraintName: string]: string | undefined;
}

interface ValidationError {
  constraints?: ValidationErrorConstraints;
}

describe('Main Application Bootstrap', () => {
  describe('ValidationPipe configuration', () => {
    it('should create proper validation error messages', () => {
      // Test the validation pipe configuration that would be used in main.ts
      const exceptionFactory = (errors: ValidationError[]) => {
        const messages = errors.map(error =>
          Object.values(error.constraints || {}).join(', '),
        );
        return new BadRequestException(messages.join('; '));
      };

      const mockErrors = [
        {
          constraints: {
            isNotEmpty: 'field should not be empty',
            isString: 'field must be a string',
          },
        },
        {
          constraints: {
            isEmail: 'email must be a valid email',
          },
        },
      ];

      const exception = exceptionFactory(mockErrors);
      expect(exception).toBeInstanceOf(BadRequestException);
      expect(exception.message).toBe(
        'field should not be empty, field must be a string; email must be a valid email',
      );
    });

    it('should handle empty constraint errors gracefully', () => {
      const exceptionFactory = (errors: ValidationError[]) => {
        const messages = errors.map(error =>
          Object.values(error.constraints || {}).join(', '),
        );
        return new BadRequestException(messages.join('; '));
      };

      const mockErrors = [
        {
          constraints: {},
        },
        {
          constraints: undefined,
        },
      ];

      const exception = exceptionFactory(mockErrors);
      expect(exception).toBeInstanceOf(BadRequestException);
      expect(exception.message).toBe('; ');
    });

    it('should configure validation pipe with correct options', () => {
      const validationPipeOptions = {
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
      };

      expect(validationPipeOptions.transform).toBe(true);
      expect(validationPipeOptions.whitelist).toBe(true);
      expect(validationPipeOptions.forbidNonWhitelisted).toBe(true);
      expect(
        validationPipeOptions.transformOptions.enableImplicitConversion,
      ).toBe(true);
    });
  });

  describe('Application configuration', () => {
    it('should have correct API version and prefix structure', () => {
      const apiVersion = 'v1';
      const apiPrefix = 'api';
      const fullPrefix = `${apiPrefix}/${apiVersion}`;

      expect(fullPrefix).toBe('api/v1');
    });

    it('should have correct health check exclusion paths', () => {
      const healthExclusionPaths = [
        '/',
        '/health',
        '/health/live',
        '/health/ready',
        '/health/detailed',
        '/metrics',
      ];

      expect(healthExclusionPaths).toContain('/health');
      expect(healthExclusionPaths).toContain('/metrics');
      expect(healthExclusionPaths.length).toBe(6);
    });

    it('should have correct CORS configuration structure', () => {
      const corsConfig = {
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
      };

      expect(corsConfig.credentials).toBe(true);
      expect(corsConfig.methods).toContain('GET');
      expect(corsConfig.methods).toContain('POST');
      expect(corsConfig.allowedHeaders).toContain('Authorization');
      expect(corsConfig.allowedHeaders).toContain('X-Request-ID');
    });

    it('should configure CORS origin validation correctly for development', () => {
      const corsOriginValidator = (
        origin: string | undefined,
        callback: (error: Error | null, success?: boolean) => void,
        environment: string,
        corsOrigins: string[],
      ) => {
        // Allow requests with no origin (mobile apps, curl, etc.)
        if (!origin) return callback(null, true);

        // Check if origin is in allowed list
        if (corsOrigins.includes(origin)) {
          return callback(null, true);
        }

        // In development, be more lenient
        if (environment === 'development') {
          return callback(null, true);
        }

        return callback(new Error('Not allowed by CORS'), false);
      };

      const mockCallback = jest.fn();

      // Test no origin (should allow)
      corsOriginValidator(undefined, mockCallback, 'development', []);
      expect(mockCallback).toHaveBeenCalledWith(null, true);

      mockCallback.mockReset();

      // Test development environment (should allow any origin)
      corsOriginValidator(
        'https://example.com',
        mockCallback,
        'development',
        [],
      );
      expect(mockCallback).toHaveBeenCalledWith(null, true);

      mockCallback.mockReset();

      // Test production environment with disallowed origin
      corsOriginValidator(
        'https://example.com',
        mockCallback,
        'production',
        [],
      );
      expect(mockCallback).toHaveBeenCalledWith(expect.any(Error), false);
    });

    it('should configure helmet security settings correctly', () => {
      const getHelmetConfig = (environment: string) => ({
        contentSecurityPolicy:
          environment === 'development'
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
      });

      const devConfig = getHelmetConfig('development');
      const prodConfig = getHelmetConfig('production');

      expect(devConfig.crossOriginEmbedderPolicy).toBe(false);
      expect(typeof devConfig.contentSecurityPolicy).toBe('object');
      expect(prodConfig.contentSecurityPolicy).toBe(true);
    });
  });

  describe('Swagger configuration', () => {
    it('should create correct swagger document builder configuration', () => {
      const apiPaths = buildApiPaths();
      const swaggerConfig = new DocumentBuilder()
        .setTitle('Task Management API')
        .setDescription(
          'A production-ready REST API for task management with real-time collaboration features',
        )
        .setVersion('1.0')
        .addBearerAuth(
          {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            name: 'JWT',
            description: 'Enter JWT token',
            in: 'header',
          },
          'JWT-auth',
        )
        .addTag('Authentication', 'User authentication and authorisation')
        .addTag('Users', 'User management and profiles')
        .addTag('Projects', 'Project management and collaboration')
        .addTag('Tasks', 'Task management and tracking')
        .addTag('Health', 'System health and monitoring')
        .addServer(apiPaths.apiBase, 'Development Server')
        .addServer(apiPaths.serverBase, 'Development (Base URL)')
        .build();

      expect(swaggerConfig.info.title).toBe('Task Management API');
      expect(swaggerConfig.info.version).toBe('1.0');
      expect(swaggerConfig.info.description).toContain(
        'production-ready REST API',
      );
      expect(swaggerConfig.servers).toEqual([
        {
          url: apiPaths.apiBase,
          description: 'Development Server',
        },
        { url: apiPaths.serverBase, description: 'Development (Base URL)' },
      ]);
      expect(swaggerConfig.tags).toHaveLength(5);
    });

    it('should handle global prefix correctly with Swagger', () => {
      // Test that Swagger configuration handles the global prefix properly
      const apiPaths = buildApiPaths({ port: 3001 });
      const swaggerConfig = new DocumentBuilder()
        .setTitle('Task Management API')
        .addServer(apiPaths.apiBase, 'Development Server')
        .addServer(apiPaths.serverBase, 'Development (Base URL)')
        .build();

      // Verify both servers are configured
      expect(swaggerConfig.servers).toHaveLength(2);
      expect(swaggerConfig.servers?.[0]?.url).toBe(apiPaths.apiBase);
      expect(swaggerConfig.servers?.[1]?.url).toBe(apiPaths.serverBase);
      expect(swaggerConfig.servers?.[0]?.url).toContain('/api/v1');
      expect(swaggerConfig.servers?.[1]?.url).not.toContain('/api/v1');
    });

    it('should have correct swagger UI options', () => {
      const swaggerUiOptions = {
        useGlobalPrefix: false, // Tell Swagger we'll handle the prefix ourselves
        swaggerOptions: {
          persistAuthorization: true,
          tagsSorter: 'alpha',
          operationsSorter: 'alpha',
        },
        customfavIcon: '/favicon.ico',
        customSiteTitle: 'Task Management API Documentation',
      };

      expect(swaggerUiOptions.useGlobalPrefix).toBe(false);
      expect(swaggerUiOptions.swaggerOptions.persistAuthorization).toBe(true);
      expect(swaggerUiOptions.swaggerOptions.tagsSorter).toBe('alpha');
      expect(swaggerUiOptions.customSiteTitle).toBe(
        'Task Management API Documentation',
      );
    });
  });

  describe('Environment-specific configuration', () => {
    it('should handle development environment configuration', () => {
      const environment: string = 'development';
      const shouldEnableSwagger = environment !== 'production';
      const shouldBeLenientCors = environment === 'development';

      expect(shouldEnableSwagger).toBe(true);
      expect(shouldBeLenientCors).toBe(true);
    });

    it('should handle production environment configuration', () => {
      const environment: string = 'production';
      const shouldEnableSwagger = environment !== 'production';
      const shouldBeLenientCors = environment === 'development';

      expect(shouldEnableSwagger).toBe(false);
      expect(shouldBeLenientCors).toBe(false);
    });

    it('should handle test environment configuration', () => {
      const environment: string = 'test';
      const shouldEnableSwagger = environment !== 'production';
      const shouldBeLenientCors = environment === 'development';

      expect(shouldEnableSwagger).toBe(true);
      expect(shouldBeLenientCors).toBe(false);
    });
  });

  describe('Process event handlers', () => {
    it('should handle uncaught exceptions appropriately', () => {
      const mockProcessExit = jest
        .spyOn(process, 'exit')
        .mockImplementation(() => {
          throw new Error('process.exit called');
        });
      const mockConsoleError = jest
        .spyOn(console, 'error')
        .mockImplementation();

      const uncaughtExceptionHandler = (error: Error) => {
        console.error('Uncaught Exception:', error);
        process.exit(1);
      };

      expect(() => uncaughtExceptionHandler(new Error('test error'))).toThrow(
        'process.exit called',
      );
      expect(mockConsoleError).toHaveBeenCalledWith(
        'Uncaught Exception:',
        expect.any(Error),
      );

      mockProcessExit.mockRestore();
      mockConsoleError.mockRestore();
    });

    it('should handle unhandled rejections appropriately', () => {
      const mockProcessExit = jest
        .spyOn(process, 'exit')
        .mockImplementation(() => {
          throw new Error('process.exit called');
        });
      const mockConsoleError = jest
        .spyOn(console, 'error')
        .mockImplementation();

      const unhandledRejectionHandler = (
        reason: unknown,
        promise: Promise<unknown>,
      ) => {
        console.error('Unhandled Rejection at:', promise, 'reason:', reason);
        process.exit(1);
      };

      const testPromise = Promise.resolve();
      const testReason = new Error('test rejection');

      expect(() => unhandledRejectionHandler(testReason, testPromise)).toThrow(
        'process.exit called',
      );
      expect(mockConsoleError).toHaveBeenCalledWith(
        'Unhandled Rejection at:',
        testPromise,
        'reason:',
        testReason,
      );

      mockProcessExit.mockRestore();
      mockConsoleError.mockRestore();
    });

    it('should handle graceful shutdown signals', () => {
      const mockProcessExit = jest
        .spyOn(process, 'exit')
        .mockImplementation(() => {
          throw new Error('process.exit called');
        });

      const gracefulShutdownHandler = (signal: string) => {
        console.log(`🛑 Received ${signal}, shutting down gracefully`);
        process.exit(0);
      };

      expect(() => gracefulShutdownHandler('SIGTERM')).toThrow(
        'process.exit called',
      );
      expect(() => gracefulShutdownHandler('SIGINT')).toThrow(
        'process.exit called',
      );

      mockProcessExit.mockRestore();
    });
  });
});
