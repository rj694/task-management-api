import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

// Type definitions for the converter
const Converter = require('openapi-to-postmanv2');

export interface PostmanEnvironmentVariable {
  key: string;
  value: string;
  type: 'default' | 'secret';
  description?: string;
}

export interface PostmanEnvironment {
  id?: string;
  name: string;
  values: PostmanEnvironmentVariable[];
  _postman_variable_scope?: string;
  _postman_exported_at?: string;
  _postman_exported_using?: string;
}

export interface PostmanCollection {
  info: {
    name: string;
    description?: string;
    schema: string;
  };
  item: PostmanItem[];
  auth?: PostmanAuth;
  event?: PostmanEvent[];
  variable?: PostmanVariable[];
}

export interface PostmanItem {
  name: string;
  description?: string;
  item?: PostmanItem[];
  request?: PostmanRequest;
  response?: PostmanResponse[];
  event?: PostmanEvent[];
}

export interface PostmanRequest {
  method: string;
  header?: PostmanHeader[];
  body?: PostmanBody;
  url: PostmanUrl | string;
  auth?: PostmanAuth;
  description?: string;
}

export interface PostmanHeader {
  key: string;
  value: string;
  type?: string;
  description?: string;
}

export interface PostmanBody {
  mode: 'raw' | 'formdata' | 'urlencoded' | 'file';
  raw?: string;
  formdata?: Array<{ key: string; value: string; type: string }>;
  urlencoded?: Array<{ key: string; value: string; type: string }>;
}

export interface PostmanUrl {
  raw: string;
  protocol?: string;
  host?: string[];
  path?: string[];
  query?: PostmanQuery[];
  variable?: PostmanVariable[];
}

export interface PostmanQuery {
  key: string;
  value: string;
  description?: string;
  disabled?: boolean;
}

export interface PostmanVariable {
  key: string;
  value: string;
  type?: string;
  description?: string;
}

export interface PostmanAuth {
  type: string;
  bearer?: Array<{ key: string; value: string; type: string }>;
  basic?: Array<{ key: string; value: string; type: string }>;
  apikey?: Array<{ key: string; value: string; type: string }>;
}

export interface PostmanResponse {
  name: string;
  originalRequest?: PostmanRequest;
  status: string;
  code: number;
  _postman_previewlanguage?: string;
  header?: PostmanHeader[];
  cookie?: any[];
  body?: string;
}

export interface PostmanEvent {
  listen: string;
  script: {
    type: string;
    exec: string[];
  };
}

export interface ConversionOptions {
  type: 'json' | 'string' | 'file';
  data: any;
}

export interface ConversionResult {
  result: boolean;
  reason?: string;
  output?: Array<{
    type: string;
    data: PostmanCollection;
  }>;
}

export interface GenerationOptions {
  includeExamples?: boolean;
  includeAuth?: boolean;
  baseUrl?: string;
  apiVersion?: string;
}

@Injectable()
export class PostmanGenerationService {
  private readonly logger = new Logger(PostmanGenerationService.name);

  /**
   * Convert OpenAPI specification to Postman collection
   */
  async convertOpenApiToPostman(
    openApiSpec: any,
    options: GenerationOptions = {},
  ): Promise<PostmanCollection> {
    const {
      includeExamples = true,
      includeAuth = true,
      baseUrl = 'http://localhost:3000',
      apiVersion = 'v1',
    } = options;

    return new Promise((resolve, reject) => {
      const conversionOptions: ConversionOptions = {
        type: 'json',
        data: openApiSpec,
      };

      Converter.convert(
        conversionOptions,
        {
          folderStrategy: 'Tags',
          includeAuthInfoInExample: includeAuth,
          exampleParametersResolution: 'Example',
          requestParametersResolution: 'Example',
          disableBodyPruning: true,
        },
        (error: Error | null, result: ConversionResult) => {
          if (error || !result.result) {
            this.logger.error('Conversion failed:', error || result.reason);
            reject(error || new Error(result.reason || 'Conversion failed'));
            return;
          }

          if (!result.output || result.output.length === 0) {
            reject(new Error('No output from conversion'));
            return;
          }

          if (!result.output[0]?.data) {
            reject(new Error('No data in conversion output'));
            return;
          }

          let collection = result.output[0].data;

          // Enhance the collection
          collection = this.enhanceCollection(collection, {
            includeExamples,
            includeAuth,
            baseUrl,
            apiVersion,
          });

          resolve(collection);
        },
      );
    });
  }

  /**
   * Enhance Postman collection with additional features
   */
  private enhanceCollection(
    collection: PostmanCollection,
    options: GenerationOptions,
  ): PostmanCollection {
    // Update collection description
    if (collection.info) {
      collection.info.description = this.generateEnhancedDescription(
        collection.info.description || '',
      );
    }

    // Add global variables
    collection.variable = this.generateGlobalVariables(options);

    // Add authentication to requests
    if (options.includeAuth) {
      this.addAuthenticationToRequests(collection);
    }

    // Add example responses
    if (options.includeExamples) {
      this.addExampleResponses(collection);
    }

    // Add pre-request scripts
    this.addPreRequestScripts(collection);

    // Add test scripts
    this.addTestScripts(collection);

    return collection;
  }

  /**
   * Generate enhanced description for the collection
   */
  private generateEnhancedDescription(originalDescription: string): string {
    return `${originalDescription}

## 🚀 Getting Started

1. Import this collection into Postman
2. Import the environment file (postman-environment.json)
3. Set your environment variables
4. Use the Login endpoint to obtain tokens
5. Start making API requests!

## 🔐 Authentication

Most endpoints require JWT authentication. The collection automatically handles token management:
- Access tokens expire after 15 minutes
- Refresh tokens expire after 7 days
- Use the refresh endpoint to get new access tokens

## ⚙️ Environment Variables

Key variables to configure:
- \`base_url\`: API base URL
- \`access_token\`: JWT access token (auto-set after login)
- \`refresh_token\`: JWT refresh token (auto-set after login)
- \`api_version\`: API version (default: v1)

## 📊 Rate Limiting

- 100 requests per 15 minutes per IP address
- Rate limit headers included in responses

## 📝 Notes

- All timestamps are in ISO 8601 format
- Pagination uses cursor-based approach
- File uploads use multipart/form-data

Generated: ${new Date().toISOString()}
Version: 1.0.0`;
  }

  /**
   * Generate global variables for the collection
   */
  private generateGlobalVariables(
    options: GenerationOptions,
  ): PostmanVariable[] {
    return [
      {
        key: 'base_url',
        value: options.baseUrl || 'http://localhost:3000',
        type: 'string',
        description: 'Base URL for the API',
      },
      {
        key: 'api_version',
        value: options.apiVersion || 'v1',
        type: 'string',
        description: 'API version',
      },
    ];
  }

  /**
   * Add authentication to all protected requests
   */
  private addAuthenticationToRequests(collection: PostmanCollection): void {
    const publicEndpoints = [
      'Login',
      'Register',
      'Refresh Token',
      'Verify Email',
      'Health Check',
      'OAuth',
    ];

    this.traverseItems(collection.item || [], (item: PostmanItem) => {
      if (!item.request) return;

      // Check if this is a public endpoint
      const isPublic = publicEndpoints.some(endpoint =>
        item.name.toLowerCase().includes(endpoint.toLowerCase()),
      );

      if (!isPublic) {
        // Add bearer token authentication
        item.request.auth = {
          type: 'bearer',
          bearer: [
            {
              key: 'token',
              value: '{{access_token}}',
              type: 'string',
            },
          ],
        };
      }
    });
  }

  /**
   * Add example responses to requests
   */
  private addExampleResponses(collection: PostmanCollection): void {
    this.traverseItems(collection.item || [], (item: PostmanItem) => {
      if (!item.request) return;

      if (!item.response) {
        item.response = [];
      }

      // Add standard response examples
      const standardResponses: PostmanResponse[] = [
        {
          name: '200 OK - Success',
          status: 'OK',
          code: 200,
          _postman_previewlanguage: 'json',
          header: [
            { key: 'Content-Type', value: 'application/json' },
            { key: 'X-Request-ID', value: 'uuid-here' },
          ],
          cookie: [],
          body: JSON.stringify(
            {
              success: true,
              data: {},
              message: 'Request successful',
            },
            null,
            2,
          ),
        },
        {
          name: '400 Bad Request - Validation Error',
          status: 'Bad Request',
          code: 400,
          _postman_previewlanguage: 'json',
          header: [{ key: 'Content-Type', value: 'application/json' }],
          cookie: [],
          body: JSON.stringify(
            {
              statusCode: 400,
              message: ['field must be a string'],
              error: 'Bad Request',
            },
            null,
            2,
          ),
        },
        {
          name: '401 Unauthorized - No Token',
          status: 'Unauthorized',
          code: 401,
          _postman_previewlanguage: 'json',
          header: [{ key: 'Content-Type', value: 'application/json' }],
          cookie: [],
          body: JSON.stringify(
            {
              statusCode: 401,
              message: 'Unauthorized',
              error: 'Unauthorized',
            },
            null,
            2,
          ),
        },
        {
          name: '403 Forbidden - Insufficient Permissions',
          status: 'Forbidden',
          code: 403,
          _postman_previewlanguage: 'json',
          header: [{ key: 'Content-Type', value: 'application/json' }],
          cookie: [],
          body: JSON.stringify(
            {
              statusCode: 403,
              message: 'Insufficient permissions',
              error: 'Forbidden',
            },
            null,
            2,
          ),
        },
        {
          name: '404 Not Found - Resource Not Found',
          status: 'Not Found',
          code: 404,
          _postman_previewlanguage: 'json',
          header: [{ key: 'Content-Type', value: 'application/json' }],
          cookie: [],
          body: JSON.stringify(
            {
              statusCode: 404,
              message: 'Resource not found',
              error: 'Not Found',
            },
            null,
            2,
          ),
        },
        {
          name: '429 Too Many Requests - Rate Limited',
          status: 'Too Many Requests',
          code: 429,
          _postman_previewlanguage: 'json',
          header: [
            { key: 'Content-Type', value: 'application/json' },
            { key: 'X-RateLimit-Limit', value: '100' },
            { key: 'X-RateLimit-Remaining', value: '0' },
            { key: 'X-RateLimit-Reset', value: '1234567890' },
          ],
          cookie: [],
          body: JSON.stringify(
            {
              statusCode: 429,
              message: 'Too many requests',
              error: 'Too Many Requests',
            },
            null,
            2,
          ),
        },
      ];

      // Only add responses that don't already exist
      standardResponses.forEach(response => {
        const exists = item.response?.some(
          r => r.code === response.code && r.name === response.name,
        );
        if (!exists) {
          item.response?.push(response);
        }
      });
    });
  }

  /**
   * Add pre-request scripts to handle token refresh
   */
  private addPreRequestScripts(collection: PostmanCollection): void {
    const tokenRefreshScript = `
// Automatic token refresh logic
const accessToken = pm.environment.get('access_token');
const tokenExpiry = pm.environment.get('token_expiry');

if (!accessToken || (tokenExpiry && new Date(tokenExpiry) < new Date())) {
    console.log('Token expired or missing, attempting refresh...');
    
    const refreshToken = pm.environment.get('refresh_token');
    if (refreshToken) {
        pm.sendRequest({
            url: pm.environment.get('base_url') + '/api/' + pm.environment.get('api_version') + '/auth/refresh',
            method: 'POST',
            header: {
                'Content-Type': 'application/json'
            },
            body: {
                mode: 'raw',
                raw: JSON.stringify({ refreshToken: refreshToken })
            }
        }, (err, res) => {
            if (!err && res.code === 200) {
                const responseData = res.json();
                pm.environment.set('access_token', responseData.accessToken);
                pm.environment.set('refresh_token', responseData.refreshToken);
                
                // Set token expiry (15 minutes from now)
                const expiry = new Date();
                expiry.setMinutes(expiry.getMinutes() + 15);
                pm.environment.set('token_expiry', expiry.toISOString());
                
                console.log('Token refreshed successfully');
            } else {
                console.error('Failed to refresh token:', err || res.json());
            }
        });
    }
}`;

    // Add to collection-level events
    if (!collection.event) {
      collection.event = [];
    }

    collection.event.push({
      listen: 'prerequest',
      script: {
        type: 'text/javascript',
        exec: tokenRefreshScript.split('\n'),
      },
    });
  }

  /**
   * Add test scripts for common validations
   */
  private addTestScripts(collection: PostmanCollection): void {
    const commonTestScript = `
// Common response tests
pm.test("Response time is less than 1000ms", () => {
    pm.expect(pm.response.responseTime).to.be.below(1000);
});

pm.test("Response has required headers", () => {
    pm.response.to.have.header("Content-Type");
    pm.response.to.have.header("X-Request-ID");
});

// Store tokens if this is a login response
if (pm.request.url.path.includes('login') && pm.response.code === 200) {
    const responseData = pm.response.json();
    if (responseData.accessToken) {
        pm.environment.set('access_token', responseData.accessToken);
        pm.environment.set('refresh_token', responseData.refreshToken);
        
        // Set token expiry
        const expiry = new Date();
        expiry.setMinutes(expiry.getMinutes() + 15);
        pm.environment.set('token_expiry', expiry.toISOString());
        
        console.log('Tokens stored successfully');
    }
}

// Store IDs for chaining requests
if (pm.response.code === 201 || pm.response.code === 200) {
    const responseData = pm.response.json();
    
    if (responseData.id) {
        if (pm.request.url.path.includes('projects')) {
            pm.environment.set('project_id', responseData.id);
        } else if (pm.request.url.path.includes('tasks')) {
            pm.environment.set('task_id', responseData.id);
        } else if (pm.request.url.path.includes('users')) {
            pm.environment.set('user_id', responseData.id);
        }
    }
}`;

    // Add to collection-level events
    if (!collection.event) {
      collection.event = [];
    }

    collection.event.push({
      listen: 'test',
      script: {
        type: 'text/javascript',
        exec: commonTestScript.split('\n'),
      },
    });
  }

  /**
   * Traverse all items in the collection recursively
   */
  private traverseItems(
    items: PostmanItem[],
    callback: (item: PostmanItem) => void,
  ): void {
    items.forEach(item => {
      callback(item);
      if (item.item && item.item.length > 0) {
        this.traverseItems(item.item, callback);
      }
    });
  }

  /**
   * Generate Postman environment configuration
   */
  generateEnvironment(environmentName = 'Development'): PostmanEnvironment {
    const environment: PostmanEnvironment = {
      id: this.generateUuid(),
      name: `Task Management API - ${environmentName}`,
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
          description: 'JWT access token (auto-populated after login)',
        },
        {
          key: 'refresh_token',
          value: '',
          type: 'secret',
          description: 'JWT refresh token (auto-populated after login)',
        },
        {
          key: 'token_expiry',
          value: '',
          type: 'default',
          description: 'Token expiry timestamp (auto-managed)',
        },
        {
          key: 'user_email',
          value: 'test@example.com',
          type: 'default',
          description: 'Test user email address',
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
          description: 'Current project ID (auto-populated)',
        },
        {
          key: 'task_id',
          value: '',
          type: 'default',
          description: 'Current task ID (auto-populated)',
        },
        {
          key: 'user_id',
          value: '',
          type: 'default',
          description: 'Current user ID (auto-populated)',
        },
        {
          key: 'member_id',
          value: '',
          type: 'default',
          description: 'Project member ID for testing',
        },
        {
          key: 'attachment_id',
          value: '',
          type: 'default',
          description: 'Task attachment ID for testing',
        },
      ],
      _postman_variable_scope: 'environment',
      _postman_exported_at: new Date().toISOString(),
      _postman_exported_using: 'Task Management API Generator',
    };

    return environment;
  }

  /**
   * Save collection to file
   */
  async saveCollectionToFile(
    collection: PostmanCollection,
    filePath: string,
  ): Promise<void> {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(filePath, JSON.stringify(collection, null, 2), 'utf-8');
      this.logger.log(`Collection saved to: ${filePath}`);
    } catch (error) {
      this.logger.error('Failed to save collection:', error);
      throw error;
    }
  }

  /**
   * Save environment to file
   */
  async saveEnvironmentToFile(
    environment: PostmanEnvironment,
    filePath: string,
  ): Promise<void> {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(filePath, JSON.stringify(environment, null, 2), 'utf-8');
      this.logger.log(`Environment saved to: ${filePath}`);
    } catch (error) {
      this.logger.error('Failed to save environment:', error);
      throw error;
    }
  }

  /**
   * Generate a UUID v4
   */
  private generateUuid(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
