#!/usr/bin/env ts-node
/**
 * Generate Postman Collection from OpenAPI Specification
 *
 * This script starts the NestJS application temporarily to generate the OpenAPI spec,
 * then converts it to a Postman collection with environment configuration.
 */

import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from '../src/app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../src/config';

// Import the converter library
const Converter = require('openapi-to-postmanv2');

interface PostmanEnvironmentVariable {
  key: string;
  value: string;
  type: string;
  description?: string;
}

interface PostmanEnvironment {
  name: string;
  values: PostmanEnvironmentVariable[];
}

interface ConversionOptions {
  type: 'json';
  data: any;
}

interface ConversionResult {
  result: boolean;
  reason?: string;
  output?: Array<{
    type: string;
    data: any;
  }>;
}

class PostmanCollectionGenerator {
  private readonly logger = new Logger('PostmanGenerator');
  private readonly exportDir = path.join(process.cwd(), 'exports');

  async generate(): Promise<void> {
    this.logger.log('🚀 Starting Postman collection generation...');

    try {
      // Ensure export directory exists
      if (!fs.existsSync(this.exportDir)) {
        fs.mkdirSync(this.exportDir, { recursive: true });
      }

      // Generate OpenAPI specification
      const openApiSpec = await this.generateOpenApiSpec();

      // Convert to Postman collection
      const collection = await this.convertToPostman(openApiSpec);

      // Generate environment configuration
      const environment = this.generateEnvironment();

      // Save files
      await this.saveCollection(collection);
      await this.saveEnvironment(environment);

      this.logger.log(
        '✅ Postman collection generation completed successfully!',
      );
      this.logger.log(
        `📁 Collection saved to: ${path.join(this.exportDir, 'postman-collection.json')}`,
      );
      this.logger.log(
        `📁 Environment saved to: ${path.join(this.exportDir, 'postman-environment.json')}`,
      );
    } catch (error) {
      this.logger.error('❌ Failed to generate Postman collection:', error);
      process.exit(1);
    }
  }

  private async generateOpenApiSpec(): Promise<any> {
    this.logger.log('📄 Generating OpenAPI specification...');

    // Create NestJS application instance
    const app = await NestFactory.create(AppModule, {
      logger: false, // Disable logging for cleaner output
    });

    // Get configuration
    const configService = app.get(ConfigService<Configuration>);
    const appConfig = configService.get('app', { infer: true })!;

    // Apply validation pipe
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
      }),
    );

    // Set global prefix (use same pattern as main.ts)
    const apiVersion = 'v1';
    const apiPrefix = `${appConfig.apiPrefix}/${apiVersion}`;
    app.setGlobalPrefix(apiPrefix);

    // Configure Swagger
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Task Management API')
      .setDescription(
        'A production-ready REST API for task management with real-time collaboration features',
      )
      .setVersion('1.0')
      .setBasePath(apiPrefix)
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
      .addServer(`http://localhost:${appConfig.port}`, 'Development')
      .addServer('https://api.taskmanagement.com', 'Production')
      .addServer('https://staging-api.taskmanagement.com', 'Staging')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);

    // Close the application
    await app.close();

    this.logger.log('✅ OpenAPI specification generated');
    return document;
  }

  private async convertToPostman(openApiSpec: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.logger.log('🔄 Converting OpenAPI to Postman collection...');

      const conversionOptions: ConversionOptions = {
        type: 'json',
        data: openApiSpec,
      };

      Converter.convert(
        conversionOptions,
        {},
        (error: Error | null, result: ConversionResult) => {
          if (error || !result.result) {
            reject(error || new Error(result.reason || 'Conversion failed'));
            return;
          }

          if (!result.output || result.output.length === 0) {
            reject(new Error('No output from conversion'));
            return;
          }

          const outputItem = result.output[0];
          if (!outputItem || !outputItem.data) {
            reject(new Error('Invalid conversion output'));
            return;
          }

          const collection = outputItem.data;

          // Enhance collection with additional metadata
          collection.info.description = this.enhanceDescription(
            collection.info.description,
          );

          // Add authentication to all requests
          this.addAuthenticationToRequests(collection);

          // Add example responses
          this.addExampleResponses(collection);

          this.logger.log('✅ Conversion completed successfully');
          resolve(collection);
        },
      );
    });
  }

  private enhanceDescription(originalDescription: string): string {
    return `${originalDescription}

## Authentication
Most endpoints require JWT authentication. Use the login endpoint to obtain an access token, then add it to the Authorization header as "Bearer <token>".

## Environment Variables
Configure the following variables in your Postman environment:
- base_url: The API base URL (e.g., http://localhost:3000)
- access_token: JWT access token (set after login)
- refresh_token: JWT refresh token (set after login)

## Rate Limiting
API endpoints are rate-limited to 100 requests per 15 minutes per IP address.

Generated on: ${new Date().toISOString()}`;
  }

  private addAuthenticationToRequests(collection: any): void {
    if (!collection.item) return;

    collection.item.forEach((folder: any) => {
      if (!folder.item) return;

      folder.item.forEach((request: any) => {
        // Skip auth endpoints
        if (
          request.name &&
          (request.name.includes('Login') ||
            request.name.includes('Register') ||
            request.name.includes('Refresh'))
        ) {
          return;
        }

        // Add bearer token authentication
        if (!request.request) return;

        request.request.auth = {
          type: 'bearer',
          bearer: [
            {
              key: 'token',
              value: '{{access_token}}',
              type: 'string',
            },
          ],
        };
      });
    });
  }

  private addExampleResponses(collection: any): void {
    // Add example responses for common scenarios
    if (!collection.item) return;

    collection.item.forEach((folder: any) => {
      if (!folder.item) return;

      folder.item.forEach((request: any) => {
        if (!request.response) {
          request.response = [];
        }

        // Add common response examples
        request.response.push(
          {
            name: '200 Success',
            originalRequest: request.request,
            status: 'OK',
            code: 200,
            _postman_previewlanguage: 'json',
            header: [
              {
                key: 'Content-Type',
                value: 'application/json',
              },
            ],
            cookie: [],
            body: '{\n  "success": true,\n  "data": {}\n}',
          },
          {
            name: '401 Unauthorised',
            originalRequest: request.request,
            status: 'Unauthorized',
            code: 401,
            _postman_previewlanguage: 'json',
            header: [
              {
                key: 'Content-Type',
                value: 'application/json',
              },
            ],
            cookie: [],
            body: '{\n  "statusCode": 401,\n  "message": "Unauthorized",\n  "error": "Unauthorized"\n}',
          },
        );
      });
    });
  }

  private generateEnvironment(): PostmanEnvironment {
    this.logger.log('🌍 Generating environment configuration...');

    const environment: PostmanEnvironment = {
      name: 'Task Management API - Development',
      values: [
        {
          key: 'base_url',
          value: 'http://localhost:3000',
          type: 'default',
          description: 'Base URL for the API',
        },
        {
          key: 'api_version',
          value: 'v1',
          type: 'default',
          description: 'API version',
        },
        {
          key: 'access_token',
          value: '',
          type: 'secret',
          description: 'JWT access token (obtained from login)',
        },
        {
          key: 'refresh_token',
          value: '',
          type: 'secret',
          description: 'JWT refresh token (obtained from login)',
        },
        {
          key: 'user_email',
          value: 'test@example.com',
          type: 'default',
          description: 'Test user email',
        },
        {
          key: 'user_password',
          value: '',
          type: 'secret',
          description: 'Test user password',
        },
        {
          key: 'project_id',
          value: '',
          type: 'default',
          description: 'Current project ID for testing',
        },
        {
          key: 'task_id',
          value: '',
          type: 'default',
          description: 'Current task ID for testing',
        },
        {
          key: 'user_id',
          value: '',
          type: 'default',
          description: 'Current user ID for testing',
        },
      ],
    };

    return environment;
  }

  private async saveCollection(collection: any): Promise<void> {
    const filePath = path.join(this.exportDir, 'postman-collection.json');
    fs.writeFileSync(filePath, JSON.stringify(collection, null, 2), 'utf-8');
  }

  private async saveEnvironment(
    environment: PostmanEnvironment,
  ): Promise<void> {
    const filePath = path.join(this.exportDir, 'postman-environment.json');
    fs.writeFileSync(filePath, JSON.stringify(environment, null, 2), 'utf-8');
  }
}

// Run the generator
if (require.main === module) {
  const generator = new PostmanCollectionGenerator();
  generator
    .generate()
    .then(() => {
      process.exit(0);
    })
    .catch(error => {
      console.error('Generation failed:', error);
      process.exit(1);
    });
}

export { PostmanCollectionGenerator };
