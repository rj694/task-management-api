# Troubleshooting Guide

> Comprehensive troubleshooting guide for common issues in development, testing, and production.

## Quick Issue Resolution

### Most Common Issues

| Issue | Quick Fix | Details |
|-------|-----------|---------|
| **Server won't start** | `npm run dev:cleanup --kill-all` | [Multiple instances](#development-server-issues) |
| **Tests failing** | `npm run test:reset` | [Test database issues](#test-database-issues) |
| **Database connection failed** | Check Docker services | [Database connectivity](#database-connection-issues) |
| **TypeScript errors** | See TypeScript section | [Compilation issues](#typescript-compilation-errors) |
| **Authentication failing** | Check JWT secrets | [Auth troubleshooting](#jwt-token-issues) |
| **JSON parsing errors** | Use API helper utilities | [JSON special characters](#json-parsing-and-special-characters) |

### Emergency Commands

```bash
# Nuclear option - reset everything
npm run dev:fresh
npm run db:reset --force
npm run seed

# Check system status
docker-compose ps
npm run health:check

# Kill all development instances
npm run dev:cleanup --kill-all
```

---

## Development Environment Issues

### Development Server Issues

#### Problem: Multiple Server Instances Running

**Symptoms:**
- Port already in use errors
- Inconsistent API responses
- Server responses from unexpected ports
- Database connection conflicts

**Diagnosis:**
```bash
# Check running instances
npm run dev:cleanup --list

# Check specific ports
lsof -i :3000
lsof -i :3001
netstat -tulpn | grep :3000
```

**Solutions:**
```bash
# Kill all development instances
npm run dev:cleanup --kill-all

# Kill specific port
npm run dev:cleanup --port 3001

# Start fresh development environment
npm run dev:fresh

# Start with automatic conflict resolution
npm run dev:server --kill-conflicts
```

#### Problem: Hot Reload Not Working

**Symptoms:**
- Changes not reflected in API responses
- Need to manually restart server
- TypeScript compilation errors persist

**Solutions:**
```bash
# Check file watchers
echo fs.inotify.max_user_watches=524288 | sudo tee -a /etc/sysctl.conf
sudo sysctl -p

# Clear module cache
rm -rf node_modules/.cache
rm -rf dist/

# Restart with clean state
npm run dev:fresh
```

#### Problem: Environment Variables Not Loading

**Symptoms:**
- Server starts but configuration is wrong
- Database connections fail
- JWT tokens not working

**Solutions:**
```bash
# Verify .env file exists
ls -la .env*

# Check environment loading
node -e "console.log(process.env.DATABASE_URL)"

# Common fixes
cp .env.example .env
source .env  # For shell scripts
```

### Docker Issues

#### Problem: Docker Services Won't Start

**Symptoms:**
- `docker-compose up` fails
- Database/Redis containers exit immediately
- Network connectivity issues

**Diagnosis:**
```bash
# Check Docker status
docker --version
docker-compose --version
sudo systemctl status docker

# Check container logs
docker-compose logs postgres
docker-compose logs redis
```

**Solutions:**
```bash
# Restart Docker daemon
sudo systemctl restart docker

# Clean Docker state
docker-compose down -v
docker system prune -f

# Rebuild containers
docker-compose build --no-cache
docker-compose up -d
```

---

## Database Issues

### Database Connection Issues

#### Problem: Cannot Connect to Database

**Symptoms:**
- "Connection refused" errors
- Timeout errors
- Authentication failures

**Diagnosis:**
```bash
# Check if PostgreSQL is running
docker-compose ps postgres
pg_isready -h localhost -p 5432

# Test connection directly
psql postgresql://user:password@localhost:5432/taskdb -c "SELECT version();"
```

**Solutions:**
```bash
# Start database container
docker-compose up -d postgres

# Wait for database to be ready
until pg_isready -h localhost -p 5432; do sleep 1; done

# Check connection string format
echo $DATABASE_URL
# Should be: postgresql://user:password@host:port/database
```

#### Problem: Database Connection Pool Exhausted

**Symptoms:**
- "Too many connections" errors
- API requests timeout
- Application becomes unresponsive

**Solutions:**
```sql
-- Check current connections
SELECT count(*) FROM pg_stat_activity;

-- Kill idle connections
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state = 'idle' AND state_change < now() - interval '1 hour';
```

```typescript
// Adjust connection pool settings in schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  pool = {
    min = 2,
    max = 10,
    timeout = 30,
  }
}
```

### Migration Issues

#### Problem: Migration Failures

**Symptoms:**
- Migrations fail to apply
- "relation already exists" errors
- Schema out of sync

**Solutions:**
```bash
# Check migration status
npx prisma migrate status

# Reset migrations (development only)
npx prisma migrate reset --force

# Resolve migration conflicts
npx prisma migrate resolve --applied "migration-name"

# Generate new migration
npx prisma migrate dev --name fix-schema-issue
```

#### Problem: Schema Drift

**Symptoms:**
- Prisma warnings about schema drift
- Database doesn't match Prisma schema

**Solutions:**
```bash
# Check for drift
npx prisma db pull --print

# Reset to match schema
npx prisma db push --force-reset

# Generate migration to fix drift
npx prisma migrate diff \
  --from-schema-datamodel prisma/schema.prisma \
  --to-schema-datasource prisma/schema.prisma
```

### Data Issues

#### Problem: Inconsistent Test Data

**Symptoms:**
- User registration fails with "email already exists"
- Login attempts fail with existing users
- Foreign key constraint violations

**Resolution:**
```bash
# Development data reset
npm run db:reset -- --force  # ⚠️ Deletes all data
npm run seed                  # Populate development data

# Test database reset
DATABASE_URL_TEST=postgresql://user:pass@localhost:5432/taskdb_test \
  npx prisma migrate reset --force
```

---

## TypeScript Compilation Errors

### Current Status

- **Total TypeScript Errors**: 160 (as of last analysis)
- **Status**: Test infrastructure requires comprehensive type safety fixes
- **Primary Issue**: Test files contain numerous type mismatches and missing type assertions

### Error Distribution

| Error Code | Count | Description | Priority |
|------------|-------|-------------|----------|
| TS2532 | 44 | Object is possibly 'undefined' | HIGH |
| TS2551 | 26 | Property does not exist on type | HIGH |
| TS2349 | 22 | This expression is not callable | HIGH |
| TS18046 | 19 | Error type is 'unknown' | MEDIUM |
| TS2345 | 13 | Argument type mismatch | HIGH |

### Common Solutions

#### Database Schema Evolution (TS2551, TS2339)

**Issue**: Test mocks use outdated User model properties
**Examples**: `firstName` vs `first_name`, missing notification preferences

```typescript
// Update mock factories to match database schema
const createMockUser = (overrides?: Partial<User>): User => ({
  id: 'test-user-id',
  email: 'test@example.com',
  username: 'testuser',
  first_name: null,    // Use database field names
  last_name: null,
  // Add all notification fields from schema
  email_notifications_enabled: true,
  notification_frequency: 'DAILY',
  ...overrides,
});
```

#### Null vs Undefined Type Mismatches (TS2532)

**Issue**: Database nullable fields (`string | null`) vs optional types (`string | undefined`)

```typescript
// Use null coercion
const payload: JwtPayload = {
  sub: user.id,
  email: user.email,
  username: user.username ?? undefined, // Convert null to undefined
};

// Use optional chaining
const displayName = user?.firstName ?? 'Unknown User';

// Type guards
if (user?.email) {
  console.log(user.email.toLowerCase());
}
```

#### Missing Error Type Assertions (TS18046)

**Issue**: Catch blocks using untyped `error` parameter

```typescript
// Type-safe error handling
try {
  await riskyOperation();
} catch (error: unknown) {
  if (error instanceof Error) {
    console.error('Operation failed:', error.message);
  } else {
    console.error('Unknown error:', error);
  }
}

// Use error type guards
function isHttpException(error: unknown): error is HttpException {
  return error instanceof HttpException;
}
```

### Resolution Strategy

```bash
# Run TypeScript compiler to get current errors
npx tsc --noEmit

# Fix errors by category
npx tsc --noEmit 2>&1 | grep "TS2532" | head -10
npx tsc --noEmit 2>&1 | grep "TS2551" | head -10

# Find files needing updates
find src/ -name "*.spec.ts" -exec grep -l "firstName\|lastName" {} \;
grep -r "user\.username" src/ --include="*.ts"
```

---

## Authentication Issues

### JWT Token Issues

#### Problem: Token Validation Failing

**Symptoms:**
- "Unauthorised" errors for valid tokens
- Login works but API calls fail
- Intermittent authentication issues

**Diagnosis:**
```bash
# Decode JWT token (without verification)
node -e "console.log(JSON.parse(Buffer.from('TOKEN_PAYLOAD_PART'.split('.')[1], 'base64').toString()))"

# Check token expiry
curl -H "Authorization: Bearer YOUR_TOKEN" http://localhost:3000/api/v1/auth/me
```

**Solutions:**
```bash
# Verify JWT secrets match
echo $JWT_SECRET
echo $JWT_REFRESH_SECRET

# Check token expiry settings
grep -r "expiresIn" src/

# Clear any cached tokens
redis-cli FLUSHDB
```

#### Problem: Refresh Token Rotation Issues

**Symptoms:**
- Cannot refresh access tokens
- Refresh tokens become invalid
- User logged out unexpectedly

**Solutions:**
```typescript
// Check refresh token implementation
async refreshTokens(refreshToken: string) {
  // Verify old token
  const payload = await this.jwtService.verifyAsync(refreshToken, {
    secret: this.configService.get('JWT_REFRESH_SECRET'),
  });

  // Generate new tokens
  const tokens = await this.generateTokens(payload.sub);

  // Invalidate old refresh token
  await this.invalidateRefreshToken(refreshToken);

  return tokens;
}
```

---

## JSON Parsing and Special Characters

### Problem

Special characters in passwords (like `!`, `"`, `\`) cause "Bad escaped character in JSON" errors when using curl with direct string literals.

### Root Cause

Shell interpretation of special characters before JSON parsing. Single quotes are not valid JSON delimiters.

### Solutions

#### Option 1: Use JSON Files
```bash
# Create JSON file
echo '{"email":"user@example.com","password":"Pass123!"}' > data.json

# Use with curl
curl -d @data.json -H "Content-Type: application/json" \
  http://localhost:3000/api/auth/login
```

#### Option 2: Use Node.js for Escaping
```bash
# Generate properly escaped JSON
JSON_DATA=$(node -e "console.log(JSON.stringify({
  email: 'user@example.com',
  password: 'P@ss!#$%'
}))")

curl -d "$JSON_DATA" http://localhost:3000/api/auth/login
```

#### Option 3: Use API Helper Scripts
```bash
# Use the provided utilities
source scripts/test-api.sh
api_login "user@example.com" "P@ss!#$%"

# Or use the JSON helper
node scripts/api-helper.js --escape '{"password":"Pass123!"}'
```

### Available Utilities

- **`scripts/api-helper.js`** - Cross-platform JSON escaping and validation
- **`scripts/test-api.sh`** - Unix/Linux shell helper functions
- **`scripts/test-api.ps1`** - Windows PowerShell helper functions

---

## Test Database Issues

### Problem: Tests Fail with Data Conflicts

**Symptoms:**
- Tests pass individually but fail in suite
- "User already exists" errors
- Foreign key constraint violations

**Solutions:**
```typescript
// Implement proper test isolation
beforeEach(async () => {
  // Truncate in correct order to avoid FK violations
  await prisma.$executeRaw`
    TRUNCATE TABLE activities, task_comments, tasks,
    project_members, projects, users
    RESTART IDENTITY CASCADE
  `;
});

// Or use transactions for faster cleanup
beforeEach(async () => {
  await prisma.$transaction([
    prisma.activity.deleteMany(),
    prisma.taskComment.deleteMany(),
    prisma.task.deleteMany(),
    prisma.projectMember.deleteMany(),
    prisma.project.deleteMany(),
    prisma.user.deleteMany(),
  ]);
});
```

### Problem: Async Test Timeouts

**Symptoms:**
- Tests timeout after 30 seconds
- Database operations hang
- Connection pool exhaustion

**Solutions:**
```typescript
// Increase test timeout for slow operations
describe('Integration Tests', () => {
  beforeAll(async () => {
    // Setup
  }, 60000); // 60 second timeout

  it('should create project with tasks', async () => {
    // Test implementation
  }, 10000); // 10 second timeout per test
});

// Ensure proper cleanup
afterAll(async () => {
  await prisma.$disconnect();
  await app.close();
});
```

---

## API Issues

### CORS Errors

**Symptoms:**
- Browser blocks API requests
- "Access-Control-Allow-Origin" errors
- Preflight request failures

**Solutions:**
```typescript
// Configure CORS properly
app.enableCors({
  origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});
```

### Request Validation Failures

**Symptoms:**
- 400 Bad Request errors
- Validation messages unclear
- Required fields reported as missing

**Solutions:**
```typescript
// Check DTO validation
export class CreateTaskDto {
  @IsString()
  @IsNotEmpty()
  @Length(1, 200)
  title: string;

  @IsOptional()
  @IsString()
  @Length(0, 2000)
  description?: string;
}

// Enable detailed validation errors
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  disableErrorMessages: false,
  validationError: { target: true, value: true },
}));
```

---

## Performance Issues

### Slow API Response Times

**Symptoms:**
- Requests take longer than 1 second
- Timeout errors
- High CPU/memory usage

**Diagnosis:**
```bash
# Monitor API performance
curl -w "@curl-format.txt" http://localhost:3000/api/v1/projects

# Check database query performance
tail -f logs/database.log | grep "slow query"

# Monitor system resources
htop
free -h
iostat -x 1
```

**Solutions:**
```sql
-- Add missing indexes
CREATE INDEX CONCURRENTLY idx_tasks_project_status
  ON tasks(project_id, status);

-- Analyse query performance
EXPLAIN ANALYZE SELECT * FROM tasks WHERE project_id = $1;

-- Update table statistics
ANALYZE tasks;
```

```typescript
// Implement caching
@CacheKey('projects-list')
@CacheTTL(300) // 5 minutes
async findAll(@CurrentUser() user: User) {
  return this.projectsService.findAllForUser(user.id);
}
```

### Memory Leaks

**Symptoms:**
- Memory usage continuously increases
- Application becomes unresponsive
- Out of memory errors

**Diagnosis:**
```bash
# Monitor memory usage
watch -n 1 'ps aux | grep node | grep -v grep'

# Node.js heap analysis
node --inspect-brk src/main.js
# Connect Chrome DevTools for heap analysis
```

**Solutions:**
```typescript
// Proper cleanup in services
export class TasksService implements OnModuleDestroy {
  async onModuleDestroy() {
    // Clean up subscriptions, timers, connections
    this.eventSubscription?.unsubscribe();
    this.timers.forEach(timer => clearInterval(timer));
  }
}
```

---

## WebSocket Issues

### Authentication Failures

**Symptoms:**
- Socket connections rejected
- Authentication middleware not triggered
- Users cannot join project rooms

**Solutions:**
```typescript
// Proper WebSocket auth setup
@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGINS?.split(','),
    credentials: true,
  },
})
export class NotificationsGateway implements OnGatewayConnection {
  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token ||
                   client.handshake.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        throw new UnauthorizedException('No token provided');
      }

      const payload = this.jwtService.verify(token);
      client.data.user = await this.userService.findById(payload.sub);

    } catch (error) {
      client.disconnect();
      return;
    }
  }
}
```

---

## Production Issues

### Build Failures

**Symptoms:**
- Docker build fails
- TypeScript compilation errors
- Missing dependencies in production

**Solutions:**
```dockerfile
# Multi-stage build for better error handling
FROM node:18-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

FROM node:18-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:18-alpine AS production
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package*.json ./
EXPOSE 3000
CMD ["npm", "run", "start:prod"]
```

### Environment Configuration

**Symptoms:**
- Application starts but behaves incorrectly
- Database connections fail in production
- Missing environment variables

**Solutions:**
```bash
# Validate environment variables
node -e "
const required = ['DATABASE_URL', 'JWT_SECRET', 'REDIS_URL'];
const missing = required.filter(key => !process.env[key]);
if (missing.length > 0) {
  console.error('Missing environment variables:', missing);
  process.exit(1);
}
console.log('All required environment variables present');
"
```

---

## Emergency Procedures

### Complete System Reset (Development)

```bash
#!/bin/bash
# Emergency reset script

echo "🚨 Emergency system reset starting..."

# Stop all services
docker-compose down -v
npm run dev:cleanup --kill-all --force

# Clean Docker
docker system prune -af
docker volume prune -f

# Clean application
rm -rf node_modules/
rm -rf dist/
rm -rf logs/

# Reinstall
npm install

# Reset database
docker-compose up -d postgres redis
sleep 30
npm run migrate:reset --force
npm run seed

# Verify
npm run health:check

echo "✅ System reset complete"
```

### Production Emergency Response

```bash
# 1. Immediate response
kubectl rollout undo deployment/task-api  # Rollback
kubectl scale deployment/task-api --replicas=3  # Scale up

# 2. Investigate
kubectl logs -f deployment/task-api
kubectl describe pod task-api-xxx

# 3. Database emergency backup
pg_dump $DATABASE_URL > emergency_backup_$(date +%Y%m%d_%H%M%S).sql

# 4. Service restart
kubectl rollout restart deployment/task-api
```

---

## Monitoring and Debugging

### Log Analysis

```bash
# Search for errors with context
grep -B 5 -A 5 "ERROR" logs/combined.log

# Filter by correlation ID
grep "req-12345" logs/combined.log | jq '.'

# Analyse error patterns
awk '/ERROR/ {print $4}' logs/combined.log | sort | uniq -c | sort -nr
```

### Health Checks

```typescript
// Comprehensive health check endpoint
@Get('health/detailed')
async getDetailedHealth(): Promise<any> {
  const checks = await Promise.allSettled([
    this.checkDatabase(),
    this.checkRedis(),
    this.checkExternalServices(),
  ]);

  return {
    status: checks.every(check => check.status === 'fulfilled') ? 'UP' : 'DEGRADED',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version,
    environment: process.env.NODE_ENV,
    checks: {
      database: checks[0],
      redis: checks[1],
      external: checks[2],
    },
    system: {
      memory: process.memoryUsage(),
      uptime: process.uptime(),
      loadAverage: os.loadavg(),
    },
  };
}
```

---

## Getting Help

### Before Seeking Help

1. **Check This Guide**: Search for your specific error message
2. **Check Logs**: Look in `logs/` directory for detailed errors
3. **Verify Environment**: Ensure all required services are running
4. **Test Isolation**: Try to reproduce in a clean environment

### Bug Report Template

```markdown
**Environment:**
- Node.js version: `node --version`
- npm version: `npm --version`
- Operating System:
- Docker version: `docker --version`

**Description:**
Clear description of the issue

**Steps to Reproduce:**
1. Step one
2. Step two
3. Step three

**Expected vs Actual:**
- Expected: What should happen
- Actual: What actually happens

**Logs:**
\```
Paste relevant log entries here
\```

**Additional Context:**
Screenshots, configuration files, or other context
```

## Related Documentation

- [Development Guide](../getting-started/development.md) - Local setup and workflows
- [Deployment Guide](../getting-started/deployment.md) - Production deployment
- [API Testing Guide](../api/testing.md) - Testing utilities and patterns
- [API Usage Guide](../api/usage.md) - API endpoints and examples
- [Architecture Overview](../architecture/overview.md) - System design

## Issue History

### Resolved Issues
- ✅ JSON parsing with special characters (v1.2.0)
- ✅ API prefix inconsistencies (v1.1.0)
- ✅ Instance management conflicts (v1.3.0)
- ✅ Database connection pooling (v1.2.1)
- ✅ Logout implementation improvements (v1.4.0)

### Active Issues
- ⚠️ TypeScript compilation errors (160 errors)
- ⚠️ Test coverage below 80% in some modules
- ⚠️ API helper script minor bugs (undefined variable at line 1533)

### Next Steps
1. Resolve TypeScript compilation errors systematically
2. Improve test coverage for authentication and task modules
3. Fix minor bugs in API helper utilities
4. Implement automated regression testing for resolved issues