# Task Management API - Architecture Deep Dive

This document provides comprehensive architectural details for the Task Management API, including detailed implementation patterns, design decisions, and system architecture.

## System Architecture Overview

### High-Level Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Frontend      │    │   Load Balancer │    │   API Gateway   │
│   (React/Vue)   │◄──►│   (nginx)       │◄──►│   (Optional)    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                                       │
                       ┌─────────────────────────────────┴─────────────────────────────────┐
                       │                                                                   │
                       ▼                                                                   ▼
┌─────────────────────────────────┐                                    ┌─────────────────────────────────┐
│        NestJS API Server        │                                    │        WebSocket Server         │
│  ┌─────────┬─────────┬─────────┐│                                    │  ┌─────────┬─────────┬─────────┐│
│  │  Auth   │ Projects│  Tasks  ││                                    │  │ Presence│Real-time│ Collab  ││
│  │ Module  │ Module  │ Module  ││                                    │  │ Service │  Events │ Features││
│  └─────────┴─────────┴─────────┘│                                    │  └─────────┴─────────┴─────────┘│
└─────────────────────────────────┘                                    └─────────────────────────────────┘
                       │                                                                   │
                       └─────────────────────────┬─────────────────────────────────────────┘
                                                 │
                    ┌────────────────┬───────────┴───────────┬────────────────┐
                    │                │                       │                │
                    ▼                ▼                       ▼                ▼
        ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
        │   PostgreSQL    │ │      Redis      │ │   File Storage  │ │  Email Service  │
        │   (Primary DB)  │ │ (Cache/Session) │ │   (Optional)    │ │   (Optional)    │
        └─────────────────┘ └─────────────────┘ └─────────────────┘ └─────────────────┘
```

### Technology Stack Deep Dive

#### Backend Core
- **NestJS**: Provides decorator-based architecture, dependency injection, and modular design
- **TypeScript**: Strict mode enabled for maximum type safety
- **Node.js 18+**: LTS version for stability and performance
- **Express**: Underlying HTTP server (NestJS default)

#### Data Layer
- **PostgreSQL**: Primary database with JSON/JSONB support for flexible schema
- **Prisma ORM**: Type-safe database client with migrations and introspection
- **Redis**: Session storage, caching layer, and pub/sub for WebSockets

#### Real-time Features
- **Socket.io**: WebSocket implementation with fallback support
- **Bull Queue**: Background job processing with Redis backing

#### Authentication & Security
- **JWT**: Stateless authentication with short-lived access tokens (15min)
- **Refresh Tokens**: Long-lived tokens (7 days) with rotation
- **Argon2**: Password hashing (more secure than bcrypt)
- **Helmet**: Security headers middleware

## Detailed Module Architecture

### Authentication Module (`src/modules/auth/`)

#### Components
```
auth/
├── controllers/
│   └── auth.controller.ts      # Login, register, refresh, logout endpoints
├── services/
│   ├── auth.service.ts         # Core authentication logic
│   └── token.service.ts        # JWT generation and validation
├── guards/
│   ├── jwt-auth.guard.ts       # Route protection
│   └── refresh-token.guard.ts  # Refresh-specific validation
├── strategies/
│   ├── jwt.strategy.ts         # Passport JWT strategy
│   └── local.strategy.ts       # Username/password validation
└── dto/
    ├── login.dto.ts
    ├── register.dto.ts
    └── token-response.dto.ts
```

#### Authentication Flow
1. **Registration**: Password hashing → User creation → Auto-verification (dev)
2. **Login**: Credential validation → Access token (15min) + Refresh token (7d)
3. **Token Refresh**: Refresh token validation → New token pair + Rotation
4. **Logout**: Token invalidation (stateless - relies on expiry)

#### Security Features
- Password complexity validation
- Rate limiting (100 requests/15min)
- Token blacklisting (optional, not implemented for performance)
- Refresh token rotation for enhanced security

### Projects Module (`src/modules/projects/`)

#### Domain Model
```typescript
interface Project {
  id: string;           // UUID
  name: string;         // 1-100 characters
  description?: string; // Optional, max 500 characters
  color: string;        // Hex color for UI
  owner: User;          // Project creator (immutable)
  members: ProjectMember[];
  tasks: Task[];
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectMember {
  userId: string;
  projectId: string;
  role: 'VIEWER' | 'MEMBER' | 'ADMIN';
  joinedAt: Date;
}
```

#### Business Rules
- **Ownership**: Project owner cannot be changed after creation
- **Permissions**:
  - VIEWER: Read-only access to project and tasks
  - MEMBER: Can create/update tasks, cannot manage members
  - ADMIN: Full project management except ownership transfer
- **Soft Delete**: Projects are archived, not deleted
- **Member Limits**: Configurable (default: 50 members per project)

### Tasks Module (`src/modules/tasks/`)

#### Domain Model
```typescript
interface Task {
  id: string;
  title: string;           // 1-200 characters
  description?: string;    // Optional, max 2000 characters
  status: TaskStatus;      // TODO | IN_PROGRESS | IN_REVIEW | COMPLETED
  priority: TaskPriority;  // LOW | MEDIUM | HIGH | URGENT
  position: number;        // For ordering within project
  projectId: string;
  assigneeId?: string;     // Optional assignment
  creatorId: string;       // Task creator
  parentId?: string;       // Subtask support
  tags: TaskTag[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  dueDate?: Date;
  completedAt?: Date;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

#### Advanced Features
- **Positioning System**: Tasks maintain order within project using position field
- **Hierarchical Structure**: Subtasks supported via parentId relationship
- **Tagging System**: Flexible tag-based categorization
- **Comments**: Threaded commenting system with mentions
- **Attachments**: File metadata storage (actual files in external storage)
- **Dependencies**: Task blocking relationships
- **Recurring Tasks**: Template-based task generation

#### Task State Management
```typescript
// Valid status transitions
const statusTransitions = {
  TODO: ['IN_PROGRESS'],
  IN_PROGRESS: ['TODO', 'IN_REVIEW', 'COMPLETED'],
  IN_REVIEW: ['IN_PROGRESS', 'COMPLETED'],
  COMPLETED: ['IN_PROGRESS'] // Allow reopening
};
```

### Users Module (`src/modules/users/`)

#### User Profile Management
- **Profile Updates**: Name, avatar, timezone, preferences
- **Notification Settings**: Granular control over email/push notifications
- **Privacy Settings**: Profile visibility, activity tracking
- **Account Management**: Password changes, account deletion

#### Notification System
```typescript
interface NotificationPreferences {
  emailNotificationsEnabled: boolean;
  notificationFrequency: 'INSTANT' | 'DAILY' | 'WEEKLY';
  reminderHoursBefore: number; // Due date reminders
  dailySummaryTime: string;    // "HH:MM" format
  instantNotifications: {
    taskAssigned: boolean;
    taskCompleted: boolean;
    projectInvitation: boolean;
    taskComment: boolean;
  };
}
```

### Notifications Module (`src/modules/notifications/`)

#### Real-time Event System
```typescript
// WebSocket event patterns
interface EventPatterns {
  // Task events
  'task.created': TaskCreatedPayload;
  'task.updated': TaskUpdatedPayload;
  'task.assigned': TaskAssignedPayload;
  'task.completed': TaskCompletedPayload;

  // Project events
  'project.member.added': MemberAddedPayload;
  'project.member.removed': MemberRemovedPayload;

  // Presence events
  'user.presence.update': PresenceUpdatePayload;
  'user.typing.start': TypingPayload;
  'user.typing.stop': TypingPayload;
}
```

#### Room Management
- **Project Rooms**: Users auto-join rooms for projects they're members of
- **Task Rooms**: Temporary rooms for task-specific collaboration
- **Presence System**: Track online users, typing indicators, task viewing

## Data Architecture

### Database Design Principles

#### Schema Design
- **UUID Primary Keys**: All entities use UUID for distributed system compatibility
- **Timestamps**: All tables have `created_at` and `updated_at`
- **Soft Deletes**: Use `is_archived` boolean instead of hard deletes
- **Audit Trails**: Comprehensive activity logging for all mutations
- **Referential Integrity**: Foreign key constraints with CASCADE/SET NULL as appropriate

#### Indexing Strategy
```sql
-- Performance-critical indexes
CREATE INDEX idx_tasks_project_position ON tasks(project_id, position);
CREATE INDEX idx_tasks_assignee_status ON tasks(assignee_id, status) WHERE is_archived = false;
CREATE INDEX idx_activities_user_created ON activities(user_id, created_at DESC);
CREATE INDEX idx_project_members_user ON project_members(user_id);

-- Full-text search indexes
CREATE INDEX idx_tasks_search ON tasks USING gin(to_tsvector('english', title || ' ' || COALESCE(description, '')));
CREATE INDEX idx_projects_search ON projects USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));
```

#### JSON/JSONB Usage
```typescript
// Activity log storage (flexible schema)
interface ActivityLog {
  id: string;
  userId: string;
  action: string;
  entityType: 'task' | 'project' | 'user';
  entityId: string;
  metadata: Record<string, any>; // JSONB field for flexible data
  createdAt: Date;
}

// User preferences (evolving schema)
interface UserPreferences {
  theme: 'light' | 'dark' | 'system';
  language: string;
  timezone: string;
  customSettings: Record<string, any>; // JSONB for extensibility
}
```

## Security Architecture

### Authentication Security
- **JWT Secret Rotation**: Supports secret rotation without service disruption
- **Token Payload Minimization**: Only essential data in JWT payload
- **Refresh Token Security**: Stored hashed in database, rotated on use
- **Session Management**: Stateless design with optional token blacklisting

### Authorization Model
```typescript
// Role-based permissions matrix
const permissions = {
  project: {
    OWNER: ['read', 'write', 'delete', 'manage_members', 'transfer_ownership'],
    ADMIN: ['read', 'write', 'manage_members'],
    MEMBER: ['read', 'write'],
    VIEWER: ['read']
  },
  task: {
    CREATOR: ['read', 'write', 'delete'],
    ASSIGNEE: ['read', 'write'],
    PROJECT_MEMBER: ['read'],
    PROJECT_VIEWER: ['read']
  }
};
```

### Data Protection
- **Input Sanitization**: All inputs validated and sanitized
- **SQL Injection Prevention**: Prisma ORM with parameterized queries
- **XSS Protection**: Helmet middleware with CSP headers
- **Rate Limiting**: Configurable per endpoint and user
- **CORS**: Restrictive CORS policy for production

## Performance Architecture

### Caching Strategy
```typescript
// Multi-layer caching
interface CachingLayers {
  redis: {
    sessions: '24h',
    userProfiles: '1h',
    projectMembers: '30min',
    taskCounts: '5min'
  };
  applicationLevel: {
    configCache: 'in-memory',
    permissionCache: 'in-memory-with-ttl'
  };
  httpLevel: {
    staticAssets: 'CDN + browser cache',
    apiResponses: 'conditional caching'
  };
}
```

### Database Performance
- **Connection Pooling**: 10 max connections with queue management
- **Query Optimization**: Selective field loading, join optimization
- **Pagination**: Cursor-based pagination for large datasets
- **Background Jobs**: Heavy operations moved to Bull queues

### Scalability Considerations
- **Stateless Design**: Enables horizontal scaling
- **Database Sharding**: Designed for future sharding by project_id
- **Microservice Ready**: Modular design supports service extraction
- **Load Balancing**: Session-less design supports any load balancing strategy

## Deployment Architecture

### Production Setup
```yaml
# docker-compose.production.yml structure
services:
  api:
    replicas: 3
    resources:
      limits: { memory: '512M', cpus: '0.5' }
    health_check: '/health'

  postgres:
    replicas: 1
    resources:
      limits: { memory: '1G', cpus: '1' }
    backup_schedule: '0 2 * * *'

  redis:
    replicas: 1
    persistence: 'aof'
    maxmemory_policy: 'allkeys-lru'
```

### Monitoring & Observability
- **Health Checks**: Comprehensive health endpoints
- **Metrics**: Prometheus-compatible metrics export
- **Logging**: Structured JSON logging with correlation IDs
- **Tracing**: OpenTelemetry-ready for distributed tracing
- **Error Tracking**: Sentry integration for error monitoring

### Backup & Recovery
- **Database**: Automated daily backups with point-in-time recovery
- **Files**: Redundant storage with versioning
- **Configuration**: GitOps approach for infrastructure as code
- **Disaster Recovery**: Documented recovery procedures and RTO/RPO targets

---

For implementation details and development guidelines, see the main project documentation.