# Task Management API Load Tests

Comprehensive load testing suite for the Task Management API using k6 with TypeScript support.

## Overview

This load testing suite provides comprehensive performance evaluation across all major system components:

- **Authentication Services**: Registration, login, token refresh, OAuth flows
- **Project Management**: CRUD operations, member management, role-based access
- **Task Operations**: Creation, updates, filtering, comments, bulk operations
- **WebSocket Real-time**: Connections, presence system, event broadcasting
- **Mixed Workloads**: Realistic user behaviour simulation

## Prerequisites

- Node.js 18+ 
- k6 load testing tool (`brew install k6` or [download here](https://k6.io/docs/getting-started/installation/))
- Running Task Management API instance
- PostgreSQL database with test data (see main project README)

## Quick Start

```bash
# Install dependencies
npm install

# Build TypeScript test files
npm run build

# Run individual test scenarios
npm run test:auth          # Authentication load tests
npm run test:projects      # Project operations load tests
npm run test:tasks         # Task operations load tests
npm run test:websockets    # WebSocket load tests
npm run test:mixed         # Mixed workload tests

# Run complete test suite
npm run test:all
```

## Project Structure

```
load-tests/
├── src/
│   ├── scenarios/           # Test scenario implementations
│   │   ├── auth.ts         # Authentication testing
│   │   ├── projects.ts     # Project operations testing
│   │   ├── tasks.ts        # Task operations testing
│   │   ├── websockets.ts   # WebSocket real-time testing
│   │   └── mixed-workload.ts # Mixed workload scenarios
│   ├── utils/              # Utility functions
│   │   ├── config.ts       # Test configuration
│   │   ├── test-data.ts    # Test data generation
│   │   └── helpers.ts      # Common helper functions
│   └── types/              # TypeScript definitions
│       └── k6.d.ts        # k6 type extensions
├── dist/                   # Compiled JavaScript files
├── results/                # Test results output
├── reports/                # Generated reports
└── package.json           # Dependencies and scripts
```

## Test Scenarios

### Authentication Tests (`auth.ts`)

Tests user authentication flows with the following scenarios:

- **User Registration**: New user signup with validation
- **User Login**: Credential validation and token generation  
- **Token Refresh**: JWT refresh token rotation
- **Profile Access**: Protected endpoint access

**Performance Targets:**
- p95 response time: < 200ms
- Success rate: > 95%
- Throughput: 50+ RPS

### Project Operations Tests (`projects.ts`)

Tests project management functionality:

- **Project CRUD**: Create, read, update, archive operations
- **Member Management**: Adding/removing project members
- **Role-based Access**: Permission verification
- **Project Listing**: Filtering and pagination

**Performance Targets:**
- p95 response time: < 300ms
- Success rate: > 90%  
- Throughput: 30+ RPS

### Task Operations Tests (`tasks.ts`)

Tests comprehensive task management:

- **Task CRUD**: Create, read, update, delete operations
- **Advanced Filtering**: Complex query scenarios
- **Task Interactions**: Comments, attachments, assignments
- **Bulk Operations**: Multi-task updates

**Performance Targets:**
- p95 response time: < 200ms
- Success rate: > 92%
- Throughput: 40+ RPS

### WebSocket Tests (`websockets.ts`)

Tests real-time functionality:

- **Connection Management**: Establish/maintain WebSocket connections
- **Presence System**: Online status and activity tracking
- **Event Broadcasting**: Real-time event distribution
- **High-frequency Updates**: System capacity testing

**Performance Targets:**
- Connection success: > 95%
- Message delivery: > 90%
- Concurrent connections: 500+

### Mixed Workload Tests (`mixed-workload.ts`)

Simulates realistic user behaviour:

- **User Workflows**: Complete task management workflows
- **Real-time Collaboration**: Multi-user concurrent operations  
- **Background Operations**: Health checks, metrics
- **Heavy User Scenarios**: Power user activity patterns

**Performance Targets:**
- Session success: > 90%
- Workflow completion: > 82%
- System operations: > 1000 total

## Configuration

### Environment Variables

```bash
# Required
export K6_BASE_URL=http://localhost:3000    # API base URL

# Optional  
export K6_TEST_TYPE=load                    # load | stress | peak | smoke
export NODE_ENV=test                        # Environment mode
```

### Test Types

- **Load Testing**: Normal expected load (default)
- **Stress Testing**: Above-normal load to find limits
- **Peak Testing**: Maximum expected load
- **Smoke Testing**: Minimal load for basic validation

## Performance Baselines

See [PERFORMANCE_BASELINES.md](../PERFORMANCE_BASELINES.md) for detailed performance targets and acceptance criteria.

### Key Metrics

- **Response Time**: p95 < 1000ms, p99 < 2000ms
- **Error Rate**: < 1% overall, < 2% under mixed load
- **Throughput**: > 100 RPS combined operations  
- **Concurrent Users**: 50+ sustained
- **WebSocket Connections**: 500+ concurrent

## Test Data Requirements

### Pre-configured Users

The tests expect the following test users to exist in the database:

```typescript
[
  { email: 'loadtest1@example.com', password: 'LoadTest123!' },
  { email: 'loadtest2@example.com', password: 'LoadTest123!' },
  { email: 'loadtest3@example.com', password: 'LoadTest123!' },
  { email: 'loadtest4@example.com', password: 'LoadTest123!' },
  { email: 'loadtest5@example.com', password: 'LoadTest123!' },
]
```

### Database Setup

1. Ensure the API is running with a test database
2. Run database migrations: `npm run db:migrate`
3. Seed test data: `npm run seed` (from main project)

## Running Tests

### Individual Scenarios

```bash
# Authentication testing
npm run test:auth

# Project operations  
npm run test:projects

# Task operations
npm run test:tasks

# WebSocket real-time features
npm run test:websockets  

# Mixed realistic workloads
npm run test:mixed
```

### Complete Test Suite

```bash
# Run all scenarios sequentially
npm run test:all

# With custom configuration
K6_BASE_URL=http://staging.api.com K6_TEST_TYPE=stress npm run test:all
```

### Custom k6 Execution

```bash
# Build first
npm run build

# Run with custom options
k6 run --vus 10 --duration 30s dist/auth.js
k6 run --out json=results/custom-test.json dist/mixed-workload.js
```

## Results and Reporting

### Console Output

Real-time metrics are displayed during test execution:

```
✓ authentication successful
✓ response time OK  
✓ project creation successful

scenarios: (100.00%) 1 scenario, 15 max VUs, 10m30s max duration
default: 15 VUs  0m30s/0m30s (100.00%)

data_received..................: 2.1 MB  70 kB/s
data_sent......................: 156 kB  5.2 kB/s  
http_req_duration..............: avg=145.67ms min=45ms med=132ms max=456ms p(90)=234ms p(95)=289ms
http_req_failed................: 0.31%   ✓ 2        ✗ 634
http_reqs......................: 636     21.2/s
```

### Results Files

Test results are saved in `results/` directory:

- **JSON Format**: Detailed metrics for analysis
- **Summary Reports**: Key performance indicators
- **Time Series Data**: For trend analysis

### Analysis

```bash  
# View JSON results
cat results/auth-test.json | jq '.metrics'

# Generate HTML report (requires additional setup)
k6 run --out json=results/test.json --out html=reports/report.html dist/mixed-workload.js
```

## Troubleshooting

### Common Issues

1. **Connection Refused**
   - Ensure API server is running on correct port
   - Check K6_BASE_URL environment variable
   - Verify network connectivity

2. **Authentication Failures**
   - Confirm test users exist in database
   - Check password requirements match
   - Verify JWT secret configuration

3. **WebSocket Connection Issues**
   - Ensure WebSocket support is enabled
   - Check CORS configuration
   - Verify authentication token format

4. **High Error Rates**
   - Check database connection limits
   - Verify Redis is running for WebSocket tests  
   - Monitor application logs for errors

### Debug Mode

```bash
# Enable verbose logging
DEBUG=* npm run test:auth

# Run with smaller load
K6_TEST_TYPE=smoke npm run test:mixed
```

## Development

### Adding New Tests

1. Create test file in `src/scenarios/`
2. Follow existing patterns for setup/teardown
3. Use helper functions from `src/utils/`
4. Add npm script to `package.json`
5. Update this README

### TypeScript Support

Tests are written in TypeScript for better type safety:

```typescript
import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import { createTestConfig } from '@utils/config';
import { TestCredentials } from '@types/k6';

export const options: Options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '1m', target: 10 },  
    { duration: '30s', target: 0 },
  ],
};

export default function (): void {
  // Test implementation
}
```

## Integration with CI/CD

### GitHub Actions Example

```yaml
name: Load Tests
on: [push, pull_request]
jobs:
  load-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - name: Install k6
        run: |
          wget -q -O - https://github.com/grafana/k6/releases/download/v0.45.0/k6-v0.45.0-linux-amd64.tar.gz | tar -xz
          sudo mv k6-v0.45.0-linux-amd64/k6 /usr/local/bin/
      - name: Start services
        run: docker-compose up -d
      - name: Run load tests  
        run: |
          cd load-tests
          npm install
          K6_TEST_TYPE=smoke npm run test:all
```

## Performance Monitoring

For production monitoring, consider integrating with:

- **Prometheus + Grafana**: Metrics collection and visualization
- **DataDog**: APM and infrastructure monitoring  
- **New Relic**: Application performance monitoring
- **k6 Cloud**: Managed load testing platform

---

For detailed performance baselines and acceptance criteria, see [PERFORMANCE_BASELINES.md](../PERFORMANCE_BASELINES.md).

For questions or issues, refer to the main project documentation or create an issue in the project repository.