#!/usr/bin/env ts-node
/**
 * Validate Generated Postman Collection
 * 
 * This script validates that the generated Postman collection and environment
 * files contain all expected endpoints, authentication, and configuration.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '@nestjs/common';

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: ValidationSummary;
}

interface ValidationSummary {
  totalEndpoints: number;
  authenticatedEndpoints: number;
  publicEndpoints: number;
  foldersFound: number;
  environmentVariables: number;
  exampleResponses: number;
  testScripts: number;
}

interface PostmanCollection {
  info: {
    name: string;
    description?: string;
    schema: string;
  };
  item?: PostmanItem[];
  event?: PostmanEvent[];
  variable?: PostmanVariable[];
  auth?: any;
}

interface PostmanItem {
  name: string;
  description?: string;
  item?: PostmanItem[];
  request?: PostmanRequest;
  response?: PostmanResponse[];
  event?: PostmanEvent[];
}

interface PostmanRequest {
  method: string;
  url: any;
  auth?: any;
  header?: any[];
  body?: any;
}

interface PostmanResponse {
  name: string;
  code: number;
  status: string;
  body?: string;
}

interface PostmanEvent {
  listen: string;
  script: {
    type: string;
    exec: string[];
  };
}

interface PostmanVariable {
  key: string;
  value: string;
  type?: string;
}

interface PostmanEnvironment {
  name: string;
  values: Array<{
    key: string;
    value: string;
    type: string;
    description?: string;
  }>;
  _postman_variable_scope?: string;
}

class PostmanCollectionValidator {
  private readonly logger = new Logger('PostmanValidator');
  private readonly exportDir = path.join(process.cwd(), 'exports');

  async validateGeneration(): Promise<ValidationResult> {
    this.logger.log('🔍 Starting Postman collection validation...');

    const result: ValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      summary: {
        totalEndpoints: 0,
        authenticatedEndpoints: 0,
        publicEndpoints: 0,
        foldersFound: 0,
        environmentVariables: 0,
        exampleResponses: 0,
        testScripts: 0,
      },
    };

    try {
      // Validate collection file exists
      const collectionPath = path.join(this.exportDir, 'postman-collection.json');
      const environmentPath = path.join(this.exportDir, 'postman-environment.json');

      if (!fs.existsSync(collectionPath)) {
        result.errors.push('Postman collection file not found at: ' + collectionPath);
        result.valid = false;
      }

      if (!fs.existsSync(environmentPath)) {
        result.errors.push('Postman environment file not found at: ' + environmentPath);
        result.valid = false;
      }

      if (!result.valid) {
        return result;
      }

      // Load and validate collection
      const collection = this.loadAndValidateCollection(collectionPath, result);
      if (collection) {
        this.validateCollectionStructure(collection, result);
        this.validateEndpoints(collection, result);
        this.validateAuthentication(collection, result);
        this.validateScripts(collection, result);
      }

      // Load and validate environment
      const environment = this.loadAndValidateEnvironment(environmentPath, result);
      if (environment) {
        this.validateEnvironmentStructure(environment, result);
      }

      // Validate API coverage
      this.validateApiCoverage(collection, result);

      this.logger.log('✅ Validation completed');
      return result;
    } catch (error) {
      this.logger.error('❌ Validation failed:', error);
      result.errors.push(`Unexpected validation error: ${error}`);
      result.valid = false;
      return result;
    }
  }

  private loadAndValidateCollection(
    filePath: string,
    result: ValidationResult,
  ): PostmanCollection | null {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const collection: PostmanCollection = JSON.parse(content);

      // Basic structure validation
      if (!collection.info) {
        result.errors.push('Collection missing required info section');
        result.valid = false;
      }

      if (!collection.info?.name) {
        result.errors.push('Collection missing required name');
        result.valid = false;
      }

      if (!collection.info?.schema) {
        result.errors.push('Collection missing required schema');
        result.valid = false;
      }

      if (!collection.item || !Array.isArray(collection.item)) {
        result.errors.push('Collection missing or invalid items array');
        result.valid = false;
      }

      return collection;
    } catch (error) {
      result.errors.push(`Failed to parse collection JSON: ${error}`);
      result.valid = false;
      return null;
    }
  }

  private loadAndValidateEnvironment(
    filePath: string,
    result: ValidationResult,
  ): PostmanEnvironment | null {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const environment: PostmanEnvironment = JSON.parse(content);

      // Basic structure validation
      if (!environment.name) {
        result.errors.push('Environment missing required name');
        result.valid = false;
      }

      if (!environment.values || !Array.isArray(environment.values)) {
        result.errors.push('Environment missing or invalid values array');
        result.valid = false;
      }

      return environment;
    } catch (error) {
      result.errors.push(`Failed to parse environment JSON: ${error}`);
      result.valid = false;
      return null;
    }
  }

  private validateCollectionStructure(
    collection: PostmanCollection,
    result: ValidationResult,
  ): void {
    // Validate collection name
    if (!collection.info.name.includes('Task Management API')) {
      result.warnings.push('Collection name does not include "Task Management API"');
    }

    // Validate schema version
    if (!collection.info.schema.includes('v2.1.0')) {
      result.warnings.push('Collection not using Postman Collection v2.1.0 schema');
    }

    // Count folders and endpoints
    result.summary.foldersFound = this.countFolders(collection.item || []);
    result.summary.totalEndpoints = this.countEndpoints(collection.item || []);

    // Validate minimum structure
    if (result.summary.foldersFound < 3) {
      result.warnings.push(
        `Expected at least 3 API folders (Auth, Users, Projects, Tasks), found: ${result.summary.foldersFound}`,
      );
    }

    if (result.summary.totalEndpoints < 5) {
      result.warnings.push(
        `Expected at least 5 endpoints, found: ${result.summary.totalEndpoints}`,
      );
    }
  }

  private validateEndpoints(collection: PostmanCollection, result: ValidationResult): void {
    this.traverseItems(collection.item || [], (item: PostmanItem) => {
      if (item.request) {
        // Validate request structure
        if (!item.request.method) {
          result.errors.push(`Endpoint "${item.name}" missing HTTP method`);
          result.valid = false;
        }

        if (!item.request.url) {
          result.errors.push(`Endpoint "${item.name}" missing URL`);
          result.valid = false;
        }

        // Count example responses
        if (item.response && item.response.length > 0) {
          result.summary.exampleResponses += item.response.length;
        }

        // Validate that protected endpoints have auth
        if (this.isProtectedEndpoint(item)) {
          if (!item.request.auth) {
            result.errors.push(
              `Protected endpoint "${item.name}" missing authentication configuration`,
            );
            result.valid = false;
          } else {
            result.summary.authenticatedEndpoints++;
          }
        } else {
          result.summary.publicEndpoints++;
        }
      }
    });
  }

  private validateAuthentication(
    collection: PostmanCollection,
    result: ValidationResult,
  ): void {
    let hasAuthConfig = false;

    this.traverseItems(collection.item || [], (item: PostmanItem) => {
      if (item.request?.auth) {
        hasAuthConfig = true;

        // Validate Bearer token configuration
        if (item.request.auth.type === 'bearer') {
          const bearerConfig = item.request.auth.bearer;
          if (!bearerConfig || !Array.isArray(bearerConfig)) {
            result.errors.push(
              `Endpoint "${item.name}" has invalid bearer auth configuration`,
            );
            result.valid = false;
          } else {
            const tokenConfig = bearerConfig.find((config: any) => config.key === 'token');
            if (!tokenConfig || tokenConfig.value !== '{{access_token}}') {
              result.errors.push(
                `Endpoint "${item.name}" bearer token should use {{access_token}} variable`,
              );
              result.valid = false;
            }
          }
        }
      }
    });

    if (!hasAuthConfig) {
      result.warnings.push('No authentication configuration found in any endpoints');
    }
  }

  private validateScripts(collection: PostmanCollection, result: ValidationResult): void {
    // Validate collection-level scripts
    if (collection.event) {
      const preRequestScript = collection.event.find(e => e.listen === 'prerequest');
      const testScript = collection.event.find(e => e.listen === 'test');

      if (preRequestScript) {
        const scriptContent = preRequestScript.script.exec.join('\n');
        if (!scriptContent.includes('access_token')) {
          result.warnings.push('Pre-request script does not include token management logic');
        }
        if (!scriptContent.includes('refresh_token')) {
          result.warnings.push('Pre-request script does not include refresh token logic');
        }
        result.summary.testScripts++;
      } else {
        result.warnings.push('Collection missing pre-request script for token management');
      }

      if (testScript) {
        const scriptContent = testScript.script.exec.join('\n');
        if (!scriptContent.includes('Response time')) {
          result.warnings.push('Test script does not include response time validation');
        }
        if (!scriptContent.includes('Content-Type')) {
          result.warnings.push('Test script does not include header validation');
        }
        result.summary.testScripts++;
      } else {
        result.warnings.push('Collection missing test script for common validations');
      }
    } else {
      result.warnings.push('Collection missing event scripts');
    }
  }

  private validateEnvironmentStructure(
    environment: PostmanEnvironment,
    result: ValidationResult,
  ): void {
    result.summary.environmentVariables = environment.values.length;

    const requiredVariables = [
      'base_url',
      'api_version',
      'access_token',
      'refresh_token',
      'user_email',
      'project_id',
      'task_id',
      'user_id',
    ];

    const foundVariables = environment.values.map(v => v.key);

    requiredVariables.forEach(required => {
      if (!foundVariables.includes(required)) {
        result.errors.push(`Environment missing required variable: ${required}`);
        result.valid = false;
      }
    });

    // Validate secret variables
    const secretVariables = environment.values
      .filter(v => v.type === 'secret')
      .map(v => v.key);

    const expectedSecrets = ['access_token', 'refresh_token', 'user_password'];
    expectedSecrets.forEach(secret => {
      if (foundVariables.includes(secret) && !secretVariables.includes(secret)) {
        result.warnings.push(`Variable "${secret}" should be marked as secret`);
      }
    });

    // Validate environment scope
    if (environment._postman_variable_scope !== 'environment') {
      result.warnings.push('Environment scope should be set to "environment"');
    }
  }

  private validateApiCoverage(
    collection: PostmanCollection | null,
    result: ValidationResult,
  ): void {
    if (!collection) return;

    const expectedEndpoints = [
      'login',
      'register',
      'refresh',
      'profile',
      'projects',
      'tasks',
      'users',
    ];

    const foundEndpoints: string[] = [];

    this.traverseItems(collection.item || [], (item: PostmanItem) => {
      if (item.request) {
        const itemName = item.name.toLowerCase();
        expectedEndpoints.forEach(endpoint => {
          if (itemName.includes(endpoint)) {
            foundEndpoints.push(endpoint);
          }
        });
      }
    });

    const uniqueEndpoints = [...new Set(foundEndpoints)];
    const missingEndpoints = expectedEndpoints.filter(
      endpoint => !uniqueEndpoints.includes(endpoint),
    );

    if (missingEndpoints.length > 0) {
      result.warnings.push(
        `Missing expected endpoints: ${missingEndpoints.join(', ')}`,
      );
    }
  }

  private countFolders(items: PostmanItem[]): number {
    return items.filter(item => item.item && item.item.length > 0).length;
  }

  private countEndpoints(items: PostmanItem[]): number {
    let count = 0;
    this.traverseItems(items, (item: PostmanItem) => {
      if (item.request) {
        count++;
      }
    });
    return count;
  }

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

  private isProtectedEndpoint(item: PostmanItem): boolean {
    const publicEndpoints = [
      'login',
      'register',
      'refresh',
      'verify',
      'oauth',
      'health',
      'metrics',
    ];

    const itemName = item.name.toLowerCase();
    return !publicEndpoints.some(endpoint => itemName.includes(endpoint));
  }

  printResults(result: ValidationResult): void {
    console.log('\n📋 POSTMAN COLLECTION VALIDATION RESULTS');
    console.log('=' .repeat(50));

    // Print summary
    console.log('\n📊 Summary:');
    console.log(`  • Total Endpoints: ${result.summary.totalEndpoints}`);
    console.log(`  • Authenticated Endpoints: ${result.summary.authenticatedEndpoints}`);
    console.log(`  • Public Endpoints: ${result.summary.publicEndpoints}`);
    console.log(`  • API Folders: ${result.summary.foldersFound}`);
    console.log(`  • Environment Variables: ${result.summary.environmentVariables}`);
    console.log(`  • Example Responses: ${result.summary.exampleResponses}`);
    console.log(`  • Test Scripts: ${result.summary.testScripts}`);

    // Print errors
    if (result.errors.length > 0) {
      console.log('\n❌ Errors:');
      result.errors.forEach(error => {
        console.log(`  • ${error}`);
      });
    }

    // Print warnings
    if (result.warnings.length > 0) {
      console.log('\n⚠️ Warnings:');
      result.warnings.forEach(warning => {
        console.log(`  • ${warning}`);
      });
    }

    // Print final result
    if (result.valid) {
      console.log('\n✅ VALIDATION PASSED');
      if (result.warnings.length > 0) {
        console.log(`   (with ${result.warnings.length} warnings)`);
      }
    } else {
      console.log('\n❌ VALIDATION FAILED');
      console.log(`   ${result.errors.length} error(s) found`);
    }

    console.log('\n📁 Generated files:');
    console.log(`  • Collection: exports/postman-collection.json`);
    console.log(`  • Environment: exports/postman-environment.json`);
    console.log('\n💡 Import these files into Postman to start testing your API!');
  }
}

// Run the validator
if (require.main === module) {
  const validator = new PostmanCollectionValidator();
  validator
    .validateGeneration()
    .then(result => {
      validator.printResults(result);
      process.exit(result.valid ? 0 : 1);
    })
    .catch(error => {
      console.error('Validation failed with error:', error);
      process.exit(1);
    });
}

export { PostmanCollectionValidator };