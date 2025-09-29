# Task Management API - Development Guide

Complete guide for setting up, developing, and contributing to the Task Management API. Follow these workflows for consistent development practices and optimal team collaboration.

---

## Quick Development Setup

### Prerequisites
- **Node.js** 18+ (LTS recommended)
- **Docker** & Docker Compose
- **Git** with SSH configured
- **PostgreSQL** 15+ (optional, Docker provided)
- **Redis** 7.0+ (optional, Docker provided)

### 1. Clone and Initial Setup
```bash
# Clone repository
git clone git@github.com:rj694/task-management-api.git
cd task-management-api

# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env
```

### 2. Start Dependencies
```bash
# Start PostgreSQL and Redis with Docker
docker-compose up -d postgres redis

# Wait for services to be ready (30 seconds)
sleep 30

# Verify services are running
docker-compose ps
```

### 3. Database Setup
```bash
# Run database migrations
npm run db:migrate

# Seed development data
npm run seed

# Open Prisma Studio to verify database setup
npm run db:studio
```

### 4. Start Development Server
```bash
# Start API server with hot reload
npm run start:dev

# Server will start on http://localhost:3000
# API documentation available at http://localhost:3000/docs
```

### 5. Verify Setup
```bash
# Test health endpoint
curl http://localhost:3000/health

# Test authentication (using seeded data)
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@taskmanager.com","password":"SecurePassword123!"}'
```

---

## Development Workflows

### Daily Development Routine

#### Morning Setup
```bash
# Pull latest changes
git pull origin main

# Install any new dependencies
npm install

# Check for database migrations
npx prisma migrate status

# Run migrations if needed
npm run db:migrate

# Start development environment
npm run dev:fresh    # Clean restart
```

#### Code Development
```bash
# Create feature branch
git checkout -b feature/task-name

# Start development server
npm run start:dev

# Run tests in watch mode
npm run test:watch

# Run type checking continuously
npm run typecheck:watch
```

#### Pre-commit Checklist
```bash
# Type checking
npm run typecheck

# Linting and formatting
npm run lint
npm run format

# Run all tests
npm run test

# Integration tests
npm run test:e2e

# Coverage check (aim for 80%+)
npm run test:cov
```

### Git Workflow

#### Branch Strategy
- **main**: Production-ready code
- **develop**: Integration branch (if using GitFlow)
- **feature/**: New features (`feature/user-authentication`)
- **fix/**: Bug fixes (`fix/login-validation`)
- **chore/**: Maintenance tasks (`chore/update-dependencies`)

#### Commit Standards
```bash
# Use Conventional Commits
git commit -m "feat: add user authentication endpoint"
git commit -m "fix: resolve login validation issue"
git commit -m "docs: update API documentation"
git commit -m "test: add integration tests for auth"
git commit -m "refactor: optimise database queries"
git commit -m "chore: update dependencies"

# Include issue references
git commit -m "feat: add task filtering (#123)"
```

#### Pull Request Process
1. **Create Feature Branch**
   ```bash
   git checkout -b feature/task-filtering
   ```

2. **Develop and Test**
   ```bash
   # Make changes
   # Add tests
   # Ensure all checks pass
   npm run pre-commit
   ```

3. **Push and Create PR**
   ```bash
   git push origin feature/task-filtering
   # Create pull request via GitHub UI
   ```

4. **PR Requirements**
   - [ ] All tests pass
   - [ ] Code coverage maintained
   - [ ] Documentation updated
   - [ ] Breaking changes documented
   - [ ] Reviewed and approved

---

## Testing Strategy

### Test Structure
```
src/
├── modules/
│   ├── auth/
│   │   ├── auth.service.spec.ts          # Unit tests
│   │   ├── auth.controller.spec.ts       # Controller tests
│   │   └── auth.integration.spec.ts      # Integration tests
│   └── tasks/
│       ├── tasks.service.spec.ts
│       └── tasks.integration.spec.ts
test/
├── e2e/                                  # End-to-end tests
│   ├── auth.e2e-spec.ts
│   └── tasks.e2e-spec.ts
└── helpers/                              # Test utilities
    ├── database-helper.ts
    └── api-client.ts
```

### Unit Testing

#### Service Testing Example
```typescript
// auth.service.spec.ts
describe('AuthService', () => {
  let service: AuthService;
  let userRepository: MockRepository<User>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useClass: MockRepository },
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    service = module.get(AuthService);
    userRepository = module.get(getRepositoryToken(User));
  });

  describe('validateUser', () => {
    it('should return user when credentials are valid', async () => {
      // Given
      const email = 'test@example.com';
      const password = 'password123';
      const user = createMockUser({ email });

      userRepository.findOne.mockResolvedValue(user);
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);

      // When
      const result = await service.validateUser(email, password);

      // Then
      expect(result).toEqual(user);
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { email } });
    });

    it('should return null when user not found', async () => {
      // Given
      userRepository.findOne.mockResolvedValue(null);

      // When
      const result = await service.validateUser('test@example.com', 'password');

      // Then
      expect(result).toBeNull();
    });
  });
});
```

### Integration Testing

#### API Integration Tests
```typescript
// auth.integration.spec.ts
describe('Auth Integration', () => {
  let app: INestApplication;
  let apiTest: ApiTestContext;

  beforeAll(async () => {
    apiTest = await createApiTestContext();
    app = apiTest.app;
  });

  beforeEach(async () => {
    await apiTest.resetTestState();
  });

  describe('POST /auth/register', () => {
    it('should register new user successfully', async () => {
      // Given
      const userData = {
        email: 'newuser@example.com',
        password: 'SecurePassword123!',
        firstName: 'John',
        lastName: 'Doe',
      };

      // When
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      // Then
      expect(response.body).toMatchObject({
        user: {
          email: userData.email,
          firstName: userData.firstName,
          lastName: userData.lastName,
        },
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });
    });

    it('should reject registration with weak password', async () => {
      // Given
      const userData = {
        email: 'test@example.com',
        password: 'weak',
        firstName: 'John',
        lastName: 'Doe',
      };

      // When & Then
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toContain('password');
        });
    });
  });
});
```

### End-to-End Testing

#### Complete User Journey Tests
```typescript
// tasks.e2e-spec.ts
describe('Task Management E2E', () => {
  let apiTest: ApiTestContext;

  beforeAll(async () => {
    apiTest = await createApiTestContext();
  });

  it('should complete full task management workflow', async () => {
    // 1. Register and authenticate user
    const { user, apiClient } = await apiTest.createAuthenticatedUser({
      email: 'e2e-user@example.com',
      password: 'TestPassword123!',
    });

    // 2. Create project
    const project = await apiClient.projects.create({
      name: 'E2E Test Project',
      description: 'Project for end-to-end testing',
    });

    // 3. Create tasks
    const task1 = await apiClient.tasks.create(project.id, {
      title: 'First Task',
      description: 'Description for first task',
      priority: 'HIGH',
    });

    const task2 = await apiClient.tasks.create(project.id, {
      title: 'Second Task',
      priority: 'MEDIUM',
    });

    // 4. Update task status
    const updatedTask = await apiClient.tasks.update(project.id, task1.id, {
      status: 'IN_PROGRESS',
    });

    // 5. Filter tasks
    const highPriorityTasks = await apiClient.tasks.filter(project.id, {
      priority: 'HIGH',
    });

    // 6. Complete task
    await apiClient.tasks.update(project.id, task1.id, {
      status: 'COMPLETED',
    });

    // Assertions
    expect(project.name).toBe('E2E Test Project');
    expect(task1.title).toBe('First Task');
    expect(updatedTask.status).toBe('IN_PROGRESS');
    expect(highPriorityTasks).toHaveLength(1);
  });
});
```

### Test Commands
```bash
# Unit tests
npm run test                    # Run all unit tests
npm run test:watch             # Run tests in watch mode
npm run test auth              # Run specific module tests
npm run test -- --coverage    # Run with coverage

# Integration tests
npm run test:integration       # Run integration tests
npm run test:integration:watch # Integration tests in watch mode

# End-to-end tests
npm run test:e2e              # Run E2E tests
npm run test:e2e:watch        # E2E tests in watch mode

# All tests with coverage
npm run test:all              # Run all test suites
npm run test:cov              # Generate coverage report
```

---

## Database Development

### Schema Management

#### Creating Migrations
```bash
# Generate migration from schema changes
npx prisma migrate dev --name add-user-preferences

# Create empty migration for data changes
npx prisma migrate dev --create-only --name seed-initial-data

# Apply migrations
npx prisma migrate dev

# Reset database (development only)
npx prisma migrate reset --force
```

#### Prisma Studio
```bash
# Open Prisma Studio GUI
npx prisma studio

# Available at http://localhost:5555
# Browse and edit database records visually
```

### Database Testing

#### Test Database Setup
```bash
# Setup test database
DATABASE_URL_TEST=postgresql://user:password@localhost:5432/taskdb_test npx prisma migrate deploy

# Seed test data
DATABASE_URL_TEST=postgresql://user:password@localhost:5432/taskdb_test npm run seed:test
```

#### Test Data Management
```typescript
// test/helpers/database-helper.ts
export class DatabaseHelper {
  static async resetDatabase(): Promise<void> {
    // Truncate all tables in correct order
    await prisma.$executeRaw`TRUNCATE TABLE activities, task_comments, tasks, project_members, projects, users RESTART IDENTITY CASCADE`;
  }

  static async seedBasicData(): Promise<TestData> {
    const user = await prisma.user.create({
      data: {
        email: 'test@example.com',
        password: await bcrypt.hash('password123', 10),
        firstName: 'Test',
        lastName: 'User',
      },
    });

    const project = await prisma.project.create({
      data: {
        name: 'Test Project',
        ownerId: user.id,
      },
    });

    return { user, project };
  }
}
```

---

## Code Standards and Patterns

### TypeScript Standards

#### Type Safety Rules
```typescript
// Always use explicit return types for functions
async function createUser(userData: CreateUserDto): Promise<User> {
  return this.userService.create(userData);
}

// Use strict null checks
function getUserName(user: User | null): string | null {
  return user?.firstName ?? null;
}

// Prefer interfaces for object shapes
interface CreateProjectRequest {
  name: string;
  description?: string;
  color?: string;
}

// Use enums for constants
enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}
```

#### Error Handling Patterns
```typescript
// Business exceptions with proper inheritance
export class InvalidCredentialsException extends UnauthorizedException {
  constructor() {
    super('Invalid credentials provided');
  }
}

// Service error handling
async function authenticateUser(email: string, password: string): Promise<User> {
  try {
    const user = await this.userRepository.findByEmail(email);
    if (!user || !await this.validatePassword(password, user.password)) {
      throw new InvalidCredentialsException();
    }
    return user;
  } catch (error) {
    if (error instanceof InvalidCredentialsException) {
      throw error;
    }
    this.logger.error('Authentication failed', error);
    throw new InternalServerErrorException('Authentication service unavailable');
  }
}
```

### API Design Standards

#### Controller Patterns
```typescript
@Controller('projects')
@ApiTags('Projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new project' })
  @ApiResponse({ status: 201, description: 'Project created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async create(
    @CurrentUser() user: User,
    @Body() createProjectDto: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.create(user.id, createProjectDto);
    return this.mapToResponseDto(project);
  }

  @Get(':id')
  @ApiParam({ name: 'id', description: 'Project ID' })
  async findOne(
    @CurrentUser() user: User,
    @Param('id') id: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.findOneForUser(id, user.id);
    return this.mapToResponseDto(project);
  }

  private mapToResponseDto(project: Project): ProjectResponseDto {
    return {
      id: project.id,
      name: project.name,
      description: project.description,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  }
}
```

#### DTO Validation
```typescript
// Input DTOs with comprehensive validation
export class CreateTaskDto {
  @IsString()
  @IsNotEmpty()
  @Length(1, 200)
  @ApiProperty({ description: 'Task title', example: 'Complete user authentication' })
  title: string;

  @IsString()
  @IsOptional()
  @Length(0, 2000)
  @ApiProperty({ description: 'Task description', required: false })
  description?: string;

  @IsEnum(TaskPriority)
  @ApiProperty({ enum: TaskPriority, description: 'Task priority level' })
  priority: TaskPriority;

  @IsOptional()
  @IsDateString()
  @ApiProperty({ description: 'Due date in ISO format', required: false })
  dueDate?: string;

  @IsOptional()
  @IsUUID()
  @ApiProperty({ description: 'Assignee user ID', required: false })
  assigneeId?: string;
}

// Response DTOs for consistent API responses
export class TaskResponseDto {
  @ApiProperty({ description: 'Task unique identifier' })
  id: string;

  @ApiProperty({ description: 'Task title' })
  title: string;

  @ApiProperty({ description: 'Task description', required: false })
  description?: string;

  @ApiProperty({ enum: TaskStatus, description: 'Current task status' })
  status: TaskStatus;

  @ApiProperty({ enum: TaskPriority, description: 'Task priority level' })
  priority: TaskPriority;

  @ApiProperty({ description: 'Task creation timestamp' })
  createdAt: string;

  @ApiProperty({ description: 'Last update timestamp' })
  updatedAt: string;
}
```

### Service Layer Patterns

#### Business Logic Organisation
```typescript
@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private tasksRepository: Repository<Task>,
    private readonly projectsService: ProjectsService,
    private readonly activityService: ActivityService,
  ) {}

  async create(projectId: string, userId: string, createTaskDto: CreateTaskDto): Promise<Task> {
    // Verify project access
    await this.projectsService.verifyUserAccess(projectId, userId, 'MEMBER');

    // Business logic
    const position = await this.getNextPosition(projectId);

    // Database transaction
    return await this.tasksRepository.manager.transaction(async (manager) => {
      const task = await manager.save(Task, {
        ...createTaskDto,
        projectId,
        creatorId: userId,
        position,
        status: TaskStatus.TODO,
      });

      // Log activity
      await this.activityService.log(userId, 'task.created', {
        taskId: task.id,
        projectId,
        title: task.title,
      });

      return task;
    });
  }

  async update(id: string, userId: string, updateTaskDto: UpdateTaskDto): Promise<Task> {
    const task = await this.findOneOrFail(id);

    // Authorisation check
    await this.projectsService.verifyUserAccess(task.projectId, userId, 'MEMBER');

    // Status transition validation
    if (updateTaskDto.status) {
      this.validateStatusTransition(task.status, updateTaskDto.status);
    }

    // Apply updates
    const updatedTask = await this.tasksRepository.save({
      ...task,
      ...updateTaskDto,
      updatedAt: new Date(),
    });

    // Log activity for status changes
    if (updateTaskDto.status && updateTaskDto.status !== task.status) {
      await this.activityService.log(userId, 'task.status_changed', {
        taskId: id,
        oldStatus: task.status,
        newStatus: updateTaskDto.status,
      });
    }

    return updatedTask;
  }

  private async findOneOrFail(id: string): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id } });
    if (!task) {
      throw new NotFoundException(`Task with ID ${id} not found`);
    }
    return task;
  }
}
```

---

## Development Tools and Scripts

### Custom npm Scripts

#### Development Scripts
```json
{
  "scripts": {
    "dev:server": "node scripts/dev-server.js",
    "dev:fresh": "node scripts/cleanup-instances.js --kill-all && npm run start:dev",
    "dev:cleanup": "node scripts/cleanup-instances.js",
    "start:dev": "nest start --watch",
    "start:debug": "nest start --debug --watch",
    "start:prod": "node dist/main"
  }
}
```

#### Database Scripts
```json
{
  "scripts": {
    "db:migrate": "npx prisma migrate dev",
    "db:reset": "npx prisma migrate reset",
    "db:studio": "npx prisma studio",
    "db:seed": "tsx src/database/seed.ts",
    "db:status": "npx prisma migrate status"
  }
}
```

#### Testing Scripts
```json
{
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "test:cov": "jest --coverage",
    "test:debug": "node --inspect-brk -r tsconfig-paths/register -r ts-node/register node_modules/.bin/jest --runInBand",
    "test:e2e": "jest --config ./test/jest-e2e.json",
    "test:integration": "jest --config ./test/jest-integration.json"
  }
}
```

### Development Utilities

#### Environment Validation
```typescript
// src/config/env.validation.ts
import { plainToInstance } from 'class-transformer';
import { IsEnum, IsNumber, IsString, validateSync } from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsString()
  DATABASE_URL: string;

  @IsString()
  JWT_SECRET: string;

  @IsNumber()
  PORT: number = 3000;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }
  return validatedConfig;
}
```

#### Logger Configuration
```typescript
// src/common/logger/logger.config.ts
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';

const isProduction = process.env.NODE_ENV === 'production';

export const loggerConfig = WinstonModule.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
    winston.format.colorize({ all: !isProduction }),
  ),
  defaultMeta: { service: 'task-management-api' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
    ...(isProduction
      ? [
          new winston.transports.File({
            filename: 'logs/error.log',
            level: 'error',
          }),
          new winston.transports.File({ filename: 'logs/combined.log' }),
        ]
      : []),
  ],
});
```

---

## Performance Development

### Local Performance Testing

#### Load Testing Setup
```bash
# Install k6 for load testing
brew install k6  # macOS
# or
curl https://github.com/grafana/k6/releases/download/v0.45.0/k6-v0.45.0-linux-amd64.tar.gz -L | tar xvz --strip-components 1
```

#### Performance Test Scripts
```javascript
// scripts/load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export let options = {
  vus: 10,
  duration: '30s',
};

export function setup() {
  // Login to get auth token
  const loginResponse = http.post('http://localhost:3000/api/v1/auth/login', {
    email: 'admin@taskmanager.com',
    password: 'SecurePassword123!',
  });

  return { token: JSON.parse(loginResponse.body).accessToken };
}

export default function(data) {
  const headers = {
    'Authorization': `Bearer ${data.token}`,
    'Content-Type': 'application/json',
  };

  // Test endpoints
  const responses = http.batch([
    ['GET', 'http://localhost:3000/api/v1/projects', null, { headers }],
    ['GET', 'http://localhost:3000/health', null, {}],
  ]);

  check(responses[0], {
    'projects endpoint status is 200': (r) => r.status === 200,
    'response time < 200ms': (r) => r.timings.duration < 200,
  });

  sleep(1);
}
```

#### Performance Monitoring
```typescript
// src/common/interceptors/performance.interceptor.ts
@Injectable()
export class PerformanceInterceptor implements NestInterceptor {
  constructor(private readonly logger: Logger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const startTime = Date.now();

    return next.handle().pipe(
      tap(() => {
        const endTime = Date.now();
        const duration = endTime - startTime;

        if (duration > 1000) { // Log slow requests
          this.logger.warn(`Slow request: ${request.method} ${request.url} - ${duration}ms`);
        }
      }),
    );
  }
}
```

### Database Performance

#### Query Performance Analysis
```sql
-- Enable query timing
\timing on

-- Analyse slow queries
EXPLAIN ANALYZE SELECT * FROM tasks WHERE project_id = 'uuid';

-- Check index usage
SELECT schemaname, tablename, attname, n_distinct, correlation
FROM pg_stats
WHERE tablename = 'tasks';

-- Monitor query performance
SELECT query, mean_time, calls, total_time
FROM pg_stat_statements
ORDER BY mean_time DESC
LIMIT 10;
```

---

## Security Development

### Security Testing

#### Authentication Security Tests
```typescript
// test/security/auth.security.spec.ts
describe('Authentication Security', () => {
  it('should prevent SQL injection in login', async () => {
    const maliciousEmail = "'; DROP TABLE users; --";

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: maliciousEmail,
        password: 'password',
      })
      .expect(400);

    // Verify users table still exists
    const userCount = await userRepository.count();
    expect(userCount).toBeGreaterThan(0);
  });

  it('should rate limit login attempts', async () => {
    const credentials = {
      email: 'test@example.com',
      password: 'wrongpassword',
    };

    // Make 6 failed attempts (rate limit is 5)
    for (let i = 0; i < 6; i++) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(credentials);

      if (i < 5) {
        expect(response.status).toBe(401);
      } else {
        expect(response.status).toBe(429); // Too Many Requests
      }
    }
  });
});
```

#### Input Validation Security
```typescript
// test/security/validation.security.spec.ts
describe('Input Validation Security', () => {
  it('should sanitise XSS attempts in task creation', async () => {
    const { apiClient } = await apiTest.createAuthenticatedUser();
    const project = await apiTest.createTestProject();

    const xssPayload = '<script>alert("XSS")</script>';

    const task = await apiClient.tasks.create(project.id, {
      title: xssPayload,
      description: `<img src="x" onerror="${xssPayload}">`,
      priority: 'HIGH',
    });

    // Verify HTML is escaped
    expect(task.title).not.toContain('<script>');
    expect(task.description).not.toContain('onerror');
  });
});
```

### Secure Coding Practices

#### Password Handling
```typescript
// src/common/utils/password.util.ts
import * as argon2 from 'argon2';

export class PasswordUtil {
  private static readonly ARGON2_OPTIONS = {
    type: argon2.argon2id,
    memoryCost: 2 ** 16, // 64 MB
    timeCost: 3,
    parallelism: 1,
  };

  static async hash(password: string): Promise<string> {
    return argon2.hash(password, this.ARGON2_OPTIONS);
  }

  static async verify(hashedPassword: string, plainPassword: string): Promise<boolean> {
    try {
      return await argon2.verify(hashedPassword, plainPassword);
    } catch (error) {
      return false;
    }
  }

  static validateStrength(password: string): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (password.length < 8) {
      errors.push('Password must be at least 8 characters long');
    }

    if (!/(?=.*[a-z])/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }

    if (!/(?=.*[A-Z])/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }

    if (!/(?=.*\d)/.test(password)) {
      errors.push('Password must contain at least one number');
    }

    if (!/(?=.*[!@#$%^&*])/.test(password)) {
      errors.push('Password must contain at least one special character');
    }

    return { valid: errors.length === 0, errors };
  }
}
```

---

## Debugging and Troubleshooting

### Development Debugging

#### VS Code Debug Configuration
```json
// .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug NestJS",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/node_modules/@nestjs/cli/bin/nest.js",
      "args": ["start", "--debug", "--watch"],
      "env": {
        "NODE_ENV": "development"
      },
      "envFile": "${workspaceFolder}/.env",
      "console": "integratedTerminal",
      "restart": true,
      "runtimeArgs": ["--nolazy"],
      "sourceMaps": true
    },
    {
      "name": "Debug Jest Tests",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/node_modules/.bin/jest",
      "args": ["--runInBand"],
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen",
      "env": {
        "NODE_ENV": "test"
      }
    }
  ]
}
```

#### Common Debug Commands
```bash
# Debug specific test
npm run test:debug -- --testNamePattern="should create user"

# Debug with Node inspector
node --inspect-brk -r tsconfig-paths/register -r ts-node/register src/main.ts

# Debug database queries
DEBUG=prisma:* npm run start:dev

# Debug Redis operations
DEBUG=ioredis:* npm run start:dev
```

### Error Investigation

#### Log Analysis
```bash
# Monitor application logs
tail -f logs/combined.log | grep ERROR

# Filter logs by correlation ID
grep "req-123456" logs/combined.log

# Analyse error patterns
grep "error" logs/combined.log | cut -d' ' -f4 | sort | uniq -c
```

#### Database Debugging
```sql
-- Check for blocking queries
SELECT blocked_locks.pid AS blocked_pid,
       blocked_activity.usename AS blocked_user,
       blocking_locks.pid AS blocking_pid,
       blocking_activity.usename AS blocking_user,
       blocked_activity.query AS blocked_statement,
       blocking_activity.query AS current_statement_in_blocking_process
FROM pg_catalog.pg_locks blocked_locks
JOIN pg_catalog.pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
JOIN pg_catalog.pg_locks blocking_locks ON blocking_locks.locktype = blocked_locks.locktype
JOIN pg_catalog.pg_stat_activity blocking_activity ON blocking_activity.pid = blocking_locks.pid
WHERE NOT blocked_locks.granted;

-- Monitor connection pool
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
```

---

## Contributing Guidelines

### Code Review Standards

#### Review Checklist
- [ ] **Functionality**: Code works as expected
- [ ] **Tests**: Adequate test coverage (unit + integration)
- [ ] **Performance**: No obvious performance issues
- [ ] **Security**: No security vulnerabilities
- [ ] **Style**: Follows project coding standards
- [ ] **Documentation**: Code is well-documented
- [ ] **Breaking Changes**: Documented and justified

#### Review Process
1. **Author Self-Review**
   - Review own code before creating PR
   - Run all tests and checks locally
   - Update documentation if needed

2. **Peer Review**
   - At least one approving review required
   - Focus on logic, security, and maintainability
   - Suggest improvements constructively

3. **Maintainer Review**
   - Final approval from project maintainers
   - Architecture and design decisions
   - Release impact assessment

### Documentation Standards

#### Code Documentation
```typescript
/**
 * Creates a new task within the specified project.
 *
 * @param projectId - The UUID of the project to create the task in
 * @param userId - The UUID of the user creating the task
 * @param createTaskDto - The task creation data
 * @returns Promise resolving to the created task
 *
 * @throws {ForbiddenException} When user lacks project access
 * @throws {ValidationException} When task data is invalid
 *
 * @example
 * ```typescript
 * const task = await tasksService.create(
 *   'project-uuid',
 *   'user-uuid',
 *   { title: 'New Task', priority: 'HIGH' }
 * );
 * ```
 */
async create(projectId: string, userId: string, createTaskDto: CreateTaskDto): Promise<Task> {
  // Implementation...
}
```

#### API Documentation
```typescript
// Use Swagger decorators comprehensively
@ApiOperation({
  summary: 'Create a new task',
  description: 'Creates a new task within the specified project. The user must have MEMBER or higher access to the project.',
})
@ApiParam({
  name: 'projectId',
  description: 'Project UUID',
  example: 'a1b2c3d4-e5f6-4a5b-8c7d-9e8f7a6b5c4d'
})
@ApiBody({
  type: CreateTaskDto,
  description: 'Task creation data',
  examples: {
    basic: {
      summary: 'Basic task',
      value: {
        title: 'Complete user authentication',
        priority: 'HIGH'
      }
    },
    detailed: {
      summary: 'Detailed task',
      value: {
        title: 'Implement OAuth integration',
        description: 'Add Google and GitHub OAuth providers',
        priority: 'MEDIUM',
        dueDate: '2024-12-31T23:59:59Z',
        assigneeId: 'user-uuid'
      }
    }
  }
})
@ApiResponse({
  status: 201,
  description: 'Task created successfully',
  type: TaskResponseDto
})
@ApiResponse({
  status: 403,
  description: 'Insufficient project permissions'
})
```

---

## Team Collaboration

### Communication Standards

#### Issue Reporting
```markdown
## Bug Report Template

**Description**
Clear description of the bug

**Steps to Reproduce**
1. Step one
2. Step two
3. Step three

**Expected Behaviour**
What should happen

**Actual Behaviour**
What actually happens

**Environment**
- Node.js version:
- npm version:
- OS:
- Database version:

**Additional Context**
Screenshots, logs, or other context
```

#### Feature Requests
```markdown
## Feature Request Template

**Problem Statement**
What problem does this solve?

**Proposed Solution**
How should this be implemented?

**Alternatives Considered**
Other approaches considered

**Acceptance Criteria**
- [ ] Criterion 1
- [ ] Criterion 2
- [ ] Criterion 3

**Technical Requirements**
- Database changes needed
- API endpoints affected
- Breaking changes
```

### Development Environment Sharing

#### Docker Development
```yaml
# docker-compose.dev.yml - Team development environment
version: '3.8'
services:
  api:
    build:
      context: .
      dockerfile: Dockerfile.dev
    volumes:
      - .:/app
      - /app/node_modules
    ports:
      - "3000:3000"
      - "9229:9229" # Debug port
    environment:
      - NODE_ENV=development
      - DEBUG=*
    depends_on:
      - postgres
      - redis

  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: taskdb_dev
      POSTGRES_USER: developer
      POSTGRES_PASSWORD: devpass
    ports:
      - "5432:5432"
    volumes:
      - postgres_dev:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_dev:/data

volumes:
  postgres_dev:
  redis_dev:
```

---

For production deployment guides, see [deployment.md](deployment.md).
For API usage and integration, see [api-usage.md](api-usage.md).