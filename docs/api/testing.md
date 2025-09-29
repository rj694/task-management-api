# API Testing Guide

> Comprehensive guide for testing the Task Management API with both shell scripts and programmatic approaches.

## Table of Contents

1. [Overview](#overview)
2. [Quick Start](#quick-start)
3. [Shell-Based Testing](#shell-based-testing)
4. [Programmatic Testing](#programmatic-testing)
5. [Authentication Patterns](#authentication-patterns)
6. [Common Use Cases](#common-use-cases)
7. [Testing Edge Cases](#testing-edge-cases)
8. [Performance Testing](#performance-testing)
9. [Troubleshooting](#troubleshooting)
10. [Best Practices](#best-practices)

## Overview

The Task Management API provides comprehensive testing utilities that handle common JSON formatting, shell escaping issues, and authentication workflows. This guide covers both approaches:

- **Shell-Based Testing**: Using bash/PowerShell scripts with curl commands
- **Programmatic Testing**: TypeScript-based testing with full type safety

### What's Included

| Tool | Purpose | Location |
|------|---------|----------|
| **api-helper.js** | Cross-platform JSON escaping utility | `scripts/api-helper.js` |
| **test-api.sh** | Unix/Linux shell helper functions | `scripts/test-api.sh` |
| **test-api.ps1** | Windows PowerShell helper functions | `scripts/test-api.ps1` |
| **API Test Helper** | TypeScript testing utilities | `src/test/utils/api-test-helper.ts` |
| **DevAuthUtils** | Development authentication utilities | `src/common/api-testing/dev-auth-utilities.ts` |
| **API CLI** | Type-safe command-line interface | `scripts/api-cli.ts` |

## Quick Start

### Prerequisites

- **Node.js** 18+ (for all approaches)
- **Docker** & Docker Compose (for running the API)
- **curl** (for shell-based testing)
- **TypeScript** (for programmatic testing)

### Start the API

```bash
# Start services with Docker
docker-compose up -d

# Or run locally
npm run start:dev
```

### Choose Your Testing Approach

#### Option 1: Shell-Based (Quick & Simple)

```bash
# Source helper functions
source scripts/test-api.sh

# Login with shell helper
api_login "admin@taskmanager.com" "SecurePassword123!"

# Create a project
api_create_project "My Test Project" "Testing the API"
```

#### Option 2: Programmatic (Type-Safe & Powerful)

```typescript
import { createAuthenticatedTestHelper } from '@test/utils/api-test-helper';

// Create authenticated helper
const { helper, session } = await createAuthenticatedTestHelper();

// Create project with type safety
const project = await helper.createProject({
  name: 'My Test Project',
  description: 'Testing the API'
});
```

## Shell-Based Testing

### The JSON Parsing Challenge

When testing APIs with curl, special characters in JSON strings can cause parsing errors:

```bash
# ❌ This fails - shell interprets the ! character
curl -d '{"password":"Pass123!"}' http://localhost:3000/api/auth/login

# ✅ Solution: Use the API helper
source scripts/test-api.sh
api_login "user@example.com" "Pass123!"
```

### Using Shell Helpers

#### Unix/Linux (bash/zsh)

```bash
# Load helper functions
source scripts/test-api.sh

# Authentication
api_register "user@example.com" "SecurePass123!" "username" "First" "Last"
api_login "user@example.com" "SecurePass123!"
api_logout

# Project Management
api_list_projects
api_create_project "Project Name" "Description"
api_update_project "$PROJECT_ID" "New Name" "New Description"
api_delete_project "$PROJECT_ID"

# Task Management
api_list_tasks "$PROJECT_ID"
api_create_task "$PROJECT_ID" "Task Title" "Description" "HIGH"
api_update_task "$TASK_ID" "Updated Title" "" "DONE" "LOW"
```

#### Windows PowerShell

```powershell
# Load helper functions
. .\scripts\test-api.ps1

# Authentication
Api-Register "user@example.com" "SecurePass123!" "username" "First" "Last"
Api-Login "user@example.com" "SecurePass123!"
Api-Logout

# Project Management
Api-ListProjects
Api-CreateProject "Project Name" "Description"
Api-UpdateProject $ProjectId -Name "New Name" -Description "New Description"
Api-DeleteProject $ProjectId

# Task Management
Api-ListTasks $ProjectId
Api-CreateTask $ProjectId "Task Title" -Description "Description" -Priority "HIGH"
Api-UpdateTask $TaskId -Status "DONE" -Priority "LOW"
```

### JSON Helper Utility

The `api-helper.js` utility provides cross-platform JSON handling:

```bash
# Test JSON validity
node scripts/api-helper.js --test-json '{"email":"test@example.com"}'

# Escape JSON for your shell
node scripts/api-helper.js --escape '{"password":"Pass123!"}'

# Generate curl commands
node scripts/api-helper.js --curl-post /auth/login '{"email":"user@example.com","password":"Pass123!"}'

# Check shell compatibility
node scripts/api-helper.js --shell-info
```

## Programmatic Testing

### TypeScript Test Helper

The programmatic approach eliminates JSON escaping issues and provides full type safety:

```typescript
import { createApiTestHelper, createAuthenticatedTestHelper } from '@test/utils/api-test-helper';
import type { ApiTestHelper, ApiTestSession } from '@test/utils/api-test-helper';

describe('API Tests', () => {
  let helper: ApiTestHelper;
  let session: ApiTestSession;

  beforeAll(async () => {
    // Create authenticated helper
    const result = await createAuthenticatedTestHelper({
      email: 'test@example.com',
      password: 'SecurePass123!',  // Special characters work perfectly
      firstName: 'Test',
      lastName: 'User'
    });

    helper = result.helper;
    session = result.session;
  });

  afterAll(async () => {
    await helper.logout();
  });

  it('should create and manage projects', async () => {
    // Create project
    const project = await helper.createProject({
      name: 'Project with "quotes" & symbols!',
      description: 'Unicode support: 测试项目 🚀'
    });

    expect(project.name).toBe('Project with "quotes" & symbols!');
    expect(project.owner.id).toBe(session.user.id);

    // Create task
    const task = await helper.createTask(project.id, {
      title: 'Task with special chars: !@#$%^&*()',
      description: 'Testing all edge cases',
      priority: 'HIGH',
      status: 'TODO'
    });

    expect(task.title).toContain('special chars');
    expect(task.projectId).toBe(project.id);
  });
});
```

### DevAuthUtils for Development

Comprehensive utilities for authentication flows and API testing:

```typescript
import { DevAuthUtils, devAuth } from '@common/api-testing/dev-auth-utilities';

// Quick login with special characters
const session = await devAuth.login({
  email: 'admin@taskmanager.com',
  password: 'P@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./🔒'  // All special chars work!
});

// Use the authenticated API client
const project = await session.api.projects.create({
  name: 'Development Test Project',
  description: 'Created programmatically'
});

// Test password scenarios
const results = await DevAuthUtils.testPasswordScenarios();
console.log(`${results.successful}/${results.results.length} passwords tested`);
```

### API CLI Tool

Command-line interface with full type safety:

```bash
# Authentication
npm run api:cli -- auth login admin@taskmanager.com "P@ssw0rd!#$%"
npm run api:cli -- auth register user@example.com "SecureP@ss123!" username

# Project Management
npm run api:cli -- projects create "Project Name" "Description" \
  --email admin@taskmanager.com --password "P@ss!"
npm run api:cli -- projects list --email admin@taskmanager.com --password "P@ss!"

# Task Management
npm run api:cli -- tasks create "Task Title" --project-id abc123 \
  --email admin@taskmanager.com --password "P@ss!"

# Testing Utilities
npm run api:cli -- test passwords --comprehensive
npm run api:cli -- test environment --email admin@taskmanager.com --password "P@ss!"
npm run api:cli -- test performance --iterations 10

# Interactive Mode
npm run api:cli -- interactive
```

## Authentication Patterns

### Single User Testing

```typescript
describe('Single User Tests', () => {
  let helper: ApiTestHelper;

  beforeAll(async () => {
    const { helper: h } = await createAuthenticatedTestHelper();
    helper = h;
  });

  afterAll(async () => {
    await helper.logout();
  });

  it('should manage user resources', async () => {
    const profile = await helper.getCurrentUser();
    const projects = await helper.getProjects();

    expect(profile.email).toBeDefined();
    expect(projects).toBeInstanceOf(Array);
  });
});
```

### Multiple User Testing

```typescript
describe('Multi-User Tests', () => {
  let users: Array<{ helper: ApiTestHelper; session: ApiTestSession }>;

  beforeAll(async () => {
    // Create multiple authenticated users
    users = await Promise.all([
      createAuthenticatedTestHelper({ firstName: 'User', lastName: 'One' }),
      createAuthenticatedTestHelper({ firstName: 'User', lastName: 'Two' }),
      createAuthenticatedTestHelper({ firstName: 'User', lastName: 'Three' })
    ]);
  });

  afterAll(async () => {
    await Promise.all(users.map(({ helper }) => helper.logout()));
  });

  it('should handle collaboration', async () => {
    const [owner, member1, member2] = users;

    // Owner creates project
    const project = await owner.helper.createProject({
      name: 'Collaborative Project'
    });

    // Members create tasks
    const tasks = await Promise.all([
      member1.helper.createTask(project.id, { title: 'Task 1' }),
      member2.helper.createTask(project.id, { title: 'Task 2' })
    ]);

    expect(tasks).toHaveLength(2);
  });
});
```

### Token Management

The helpers automatically manage authentication tokens:

```typescript
// Check authentication status
console.log('Authenticated:', helper.isAuthenticated());
console.log('Token expired:', helper.isTokenExpired());
console.log('Time remaining:', helper.getTokenTimeRemaining(), 'seconds');

// Manual token refresh
const refreshedSession = await helper.refreshAccessToken();

// Automatic refresh on expired tokens
const project = await helper.createProject({
  name: 'Auto-refresh Test'  // Token refreshed automatically if needed
});
```

## Common Use Cases

### Creating Test Data

```typescript
// Create a complete test environment
async function setupTestEnvironment() {
  const { helper, session } = await createAuthenticatedTestHelper();

  // Create projects
  const projects = await Promise.all([
    helper.createProject({ name: 'Frontend', description: 'React app' }),
    helper.createProject({ name: 'Backend', description: 'API server' }),
    helper.createProject({ name: 'Testing', description: 'Test suite' })
  ]);

  // Create tasks for each project
  for (const project of projects) {
    await Promise.all([
      helper.createTask(project.id, { title: 'Setup', priority: 'HIGH' }),
      helper.createTask(project.id, { title: 'Development', priority: 'MEDIUM' }),
      helper.createTask(project.id, { title: 'Testing', priority: 'LOW' })
    ]);
  }

  return { helper, session, projects };
}
```

### Batch Operations

```bash
#!/bin/bash
source scripts/test-api.sh
api_login "admin@taskmanager.com" "SecurePassword123!"

# Create multiple projects
PROJECTS=(
  "Frontend:React application"
  "Backend:API server"
  "Database:PostgreSQL setup"
)

for project_data in "${PROJECTS[@]}"; do
  name="${project_data%%:*}"
  description="${project_data##*:}"
  api_create_project "$name" "$description"
done
```

### CI/CD Integration

```yaml
# .github/workflows/api-tests.yml
name: API Tests
on: [push, pull_request]

jobs:
  api-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: '18'

      - name: Install dependencies
        run: npm install

      - name: Start services
        run: docker-compose up -d

      - name: Wait for services
        run: sleep 30

      - name: Run API tests
        run: npm run test:e2e
        env:
          TEST_API_URL: http://localhost:3000
          TEST_TIMEOUT: 10000
```

## Testing Edge Cases

### Special Characters in Passwords

```typescript
const problematicPasswords = [
  'BasicPass123!',
  'Complex@Pass#2024$',
  'Symbols!@#$%^&*()_+',
  'Brackets[]{}|\\:";\'<>',
  'Unicode测试🔒Pass1!',
  'JSON{"key":"val"}P1!',
  'SQL\'DROP;--Pass1!',
  'Path\\User\\Docs\\P1!',
  'Full!@#$%^&*()[]{}|\\:";\'<>?,./~`123A'
];

for (const password of problematicPasswords) {
  const { helper } = await createAuthenticatedTestHelper({
    email: `test${Date.now()}@example.com`,
    password  // All special characters work!
  });

  await helper.logout();
}
```

### Network Error Handling

```typescript
it('should handle network errors gracefully', async () => {
  const helper = createApiTestHelper({
    baseUrl: 'http://nonexistent-server:9999',
    timeout: 1000
  });

  await expect(helper.register({
    email: 'test@example.com',
    password: 'TestPassword123!',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User'
  })).rejects.toThrow();
});
```

### Token Expiration

```typescript
it('should handle token expiration gracefully', async () => {
  const { helper } = await createAuthenticatedTestHelper();

  // Force token refresh
  await helper.refreshAccessToken();

  // Operations still work after refresh
  const profile = await helper.getCurrentUser();
  expect(profile).toBeDefined();
});
```

## Performance Testing

### Response Time Testing

```typescript
it('should meet performance requirements', async () => {
  const { helper } = await createAuthenticatedTestHelper();

  const startTime = Date.now();
  const project = await helper.createProject({
    name: 'Performance Test'
  });
  const duration = Date.now() - startTime;

  expect(duration).toBeLessThan(2000); // Under 2 seconds
});
```

### Load Testing

```typescript
it('should handle high load', async () => {
  const { helper } = await createAuthenticatedTestHelper();
  const project = await helper.createProject({ name: 'Load Test' });

  const taskCount = 50;
  const startTime = Date.now();

  // Create many tasks concurrently
  const promises = Array.from({ length: taskCount }, (_, i) =>
    helper.createTask(project.id, {
      title: `Load Test Task ${i + 1}`,
      priority: 'LOW'
    })
  );

  const results = await Promise.allSettled(promises);
  const successful = results.filter(r => r.status === 'fulfilled').length;

  // Expect at least 95% success rate
  expect(successful / taskCount).toBeGreaterThanOrEqual(0.95);
});
```

### Performance Benchmarking

```bash
# Using the CLI tool
npm run api:cli -- test performance --email admin@taskmanager.com --password "Pass!" --iterations 10

# Using DevAuthUtils
const results = await DevAuthUtils.runPerformanceTests({
  iterations: 10,
  includeComplexOperations: true
});
```

## Troubleshooting

### Common Issues and Solutions

| Issue | Symptoms | Solution |
|-------|----------|----------|
| **JSON parsing error** | "Bad escaped character in JSON" | Use API helper utilities or programmatic testing |
| **Command not found** | "api_login: command not found" | Source the script: `source scripts/test-api.sh` |
| **Token expired** | 401 Unauthorized errors | Enable auto-refresh or manually refresh token |
| **Network timeout** | Tests timeout | Increase timeout: `{ timeout: 30000 }` |
| **PowerShell execution** | "Scripts disabled on this system" | `Set-ExecutionPolicy RemoteSigned -Scope CurrentUser` |

### Debugging Tips

#### Enable Verbose Logging

```typescript
// TypeScript
const helper = createApiTestHelper({ verbose: true });

// Shell
export DEBUG=true
api_login "user@example.com" "password"

// CLI
npm run api:cli -- --verbose auth login user@example.com password
```

#### Inspect Session State

```typescript
const session = helper.getSession();
console.log('Session:', JSON.stringify(session, null, 2));
console.log('Expires:', new Date(session.expiresAt * 1000));
console.log('Remaining:', helper.getTokenTimeRemaining(), 'seconds');
```

#### Custom Error Handling

```typescript
try {
  await helper.createProject({ name: 'Test' });
} catch (error) {
  console.error('Request failed:', {
    status: error.response?.status,
    data: error.response?.data,
    config: error.config
  });
}
```

## Best Practices

### 1. Use Type-Safe Interfaces

```typescript
import type {
  ProjectTestResponse,
  TaskTestResponse,
  UserTestResponse
} from '@test/test-types';

const project: ProjectTestResponse = await helper.createProject({
  name: 'Typed Project'
});
```

### 2. Proper Test Isolation

```typescript
beforeEach(async () => {
  await testSetup.resetDatabase();
  helper = (await createAuthenticatedTestHelper()).helper;
});

afterEach(async () => {
  if (helper?.isAuthenticated()) {
    await helper.logout();
  }
});
```

### 3. Environment Configuration

```typescript
const helper = createApiTestHelper({
  baseUrl: process.env.TEST_API_URL || 'http://localhost:3000',
  timeout: parseInt(process.env.TEST_TIMEOUT || '5000'),
  verbose: process.env.TEST_VERBOSE === 'true'
});
```

### 4. Security Best Practices

```bash
# Use environment variables for credentials
export ADMIN_EMAIL="admin@taskmanager.com"
export ADMIN_PASSWORD="SecurePassword123!"

# Clear sensitive data after use
trap 'unset API_TOKEN; rm -f /tmp/taskapi_token_*' EXIT

# Validate responses
RESPONSE=$(api_list_projects)
if ! echo "$RESPONSE" | jq '.' >/dev/null 2>&1; then
  echo "Invalid response format"
  exit 1
fi
```

### 5. Error Handling

```typescript
// Always handle errors gracefully
async function safeApiCall<T>(
  operation: () => Promise<T>,
  fallback?: T
): Promise<T | undefined> {
  try {
    return await operation();
  } catch (error) {
    console.error('API call failed:', error.message);
    return fallback;
  }
}

const project = await safeApiCall(
  () => helper.createProject({ name: 'Test' })
);
```

## Summary

The Task Management API testing infrastructure provides:

- **Shell-based testing** for quick command-line testing
- **Programmatic testing** for type-safe, maintainable test suites
- **Automatic token management** for authentication workflows
- **Special character support** without escaping issues
- **Performance testing** capabilities
- **Comprehensive error handling**

Choose shell-based testing for quick manual tests and debugging. Use programmatic testing for automated test suites, CI/CD integration, and complex test scenarios.

## Additional Resources

- [API Usage Guide](./usage.md) - API endpoints and examples
- [Architecture Overview](../architecture/overview.md) - System design
- [Troubleshooting Guide](../troubleshooting/guide.md) - Common issues
- [Development Guide](../getting-started/development.md) - Local setup