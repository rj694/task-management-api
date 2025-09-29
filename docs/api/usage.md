# API Usage Guide

Comprehensive examples and patterns for using the Task Management API effectively.

## Table of Contents

- [Authentication](#authentication)
- [Projects](#projects)
- [Tasks](#tasks)
- [WebSocket Events](#websocket-events)
- [Advanced Features](#advanced-features)
- [Error Handling](#error-handling)
- [Rate Limiting](#rate-limiting)
- [Best Practices](#best-practices)

---

## Authentication

### Registration

**Register a New User:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePassword123!",
    "name": "John Doe"
  }'
```

**Response:**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "550e8400-e29b-41d4-a716-446655440000",
  "expiresAt": 1640995200,
  "tokenType": "Bearer",
  "user": {
    "id": "user-uuid",
    "email": "user@example.com",
    "isVerified": true,
    "isActive": true,
    "createdAt": "2024-01-01T12:00:00.000Z",
    "updatedAt": "2024-01-01T12:00:00.000Z"
  }
}
```

### Login

**Standard Login:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePassword123!"
  }'
```

**Login with Remember Me:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePassword123!",
    "rememberMe": true
  }'
```

### Token Management

**Refresh Access Token:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "550e8400-e29b-41d4-a716-446655440000"
  }'
```

**Logout:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/logout \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

### OAuth2 Authentication

**Google OAuth:**
```bash
# Redirect user to:
curl -X GET "http://localhost:3000/api/v1/auth/google"

# Handle callback (automatic)
# GET /api/v1/auth/google/callback?code=...
```

**GitHub OAuth:**
```bash
# Redirect user to:
curl -X GET "http://localhost:3000/api/v1/auth/github"

# Handle callback (automatic)
# GET /api/v1/auth/github/callback?code=...
```

**Link OAuth Account:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/link-oauth \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": "google",
    "code": "oauth-authorization-code"
  }'
```

---

## Projects

### Project CRUD Operations

**Create Project:**
```bash
curl -X POST http://localhost:3000/api/v1/projects \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My New Project",
    "description": "A comprehensive project for task management"
  }'
```

**List Projects:**
```bash
# Get all accessible projects
curl -X GET http://localhost:3000/api/v1/projects \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Get projects with pagination
curl -X GET "http://localhost:3000/api/v1/projects?page=1&limit=10" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Get only owned projects
curl -X GET "http://localhost:3000/api/v1/projects?role=owner" \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Get Project Details:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Update Project:**
```bash
curl -X PATCH http://localhost:3000/api/v1/projects/project-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Project Name",
    "description": "Updated description",
    "color": "#ef4444"
  }'
```

**Archive Project:**
```bash
curl -X PATCH http://localhost:3000/api/v1/projects/project-uuid/archive \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Delete Project:**
```bash
curl -X DELETE http://localhost:3000/api/v1/projects/project-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

### Project Members

**Get Project Members:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/members \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Add Project Member:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/members \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-uuid",
    "role": "MEMBER"
  }'
```

**Update Member Role:**
```bash
curl -X PATCH http://localhost:3000/api/v1/projects/project-uuid/members/user-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "role": "ADMIN"
  }'
```

**Remove Project Member:**
```bash
curl -X DELETE http://localhost:3000/api/v1/projects/project-uuid/members/user-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

---

## Tasks

### Task CRUD Operations

**Create Task:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/tasks \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Implement user authentication",
    "description": "Add JWT-based authentication with refresh tokens",
    "priority": "HIGH",
    "status": "TODO",
    "dueDate": "2024-12-31T23:59:59.999Z",
    "assigneeId": "user-uuid"
  }'
```

**Get Task Details:**
```bash
curl -X GET http://localhost:3000/api/v1/tasks/task-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Update Task:**
```bash
curl -X PATCH http://localhost:3000/api/v1/tasks/task-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Updated task title",
    "description": "Updated description",
    "priority": "URGENT",
    "status": "IN_PROGRESS",
    "dueDate": "2024-12-25T12:00:00.000Z"
  }'
```

**Assign Task:**
```bash
curl -X PATCH http://localhost:3000/api/v1/tasks/task-uuid/assign \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "assigneeId": "user-uuid"
  }'
```

**Archive Task:**
```bash
curl -X PATCH http://localhost:3000/api/v1/tasks/task-uuid/archive \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

### Task Filtering and Search

**Basic Task Listing:**
```bash
# List tasks in a project
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/tasks \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Cross-project task listing
curl -X GET http://localhost:3000/api/v1/tasks \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Advanced Filtering:**
```bash
# Filter by status
curl -X GET "http://localhost:3000/api/v1/projects/project-uuid/tasks/filter?status=TODO,IN_PROGRESS" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Filter by priority
curl -X GET "http://localhost:3000/api/v1/projects/project-uuid/tasks/filter?priority=HIGH,URGENT" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Filter by assignee
curl -X GET "http://localhost:3000/api/v1/projects/project-uuid/tasks/filter?assigneeId=user-uuid" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Complex filtering with multiple criteria
curl -X GET "http://localhost:3000/api/v1/projects/project-uuid/tasks/filter?status=TODO&priority=HIGH&assigneeId=user-uuid&sortBy=dueDate&sortOrder=asc&page=1&limit=20" \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Search Tasks:**
```bash
# Text search across titles and descriptions
curl -X GET "http://localhost:3000/api/v1/tasks?search=authentication" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Search with filters
curl -X GET "http://localhost:3000/api/v1/tasks?search=API&status=IN_PROGRESS&priority=HIGH" \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

### Bulk Operations

**Bulk Update Tasks:**
```bash
curl -X PATCH http://localhost:3000/api/v1/projects/project-uuid/tasks/bulk \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "taskIds": ["task-uuid-1", "task-uuid-2", "task-uuid-3"],
    "updates": {
      "status": "IN_PROGRESS",
      "assigneeId": "user-uuid"
    }
  }'
```

**Bulk Delete Tasks:**
```bash
curl -X DELETE http://localhost:3000/api/v1/projects/project-uuid/tasks/bulk \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "taskIds": ["task-uuid-1", "task-uuid-2", "task-uuid-3"]
  }'
```

### Task Relationships

**Create Subtask:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/tasks/parent-task-uuid/subtasks \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Subtask title",
    "description": "Subtask description",
    "priority": "MEDIUM"
  }'
```

**Get Task with Subtasks:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/tasks/task-uuid/with-subtasks \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Add Task Dependency:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/tasks/task-uuid/dependencies \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dependsOnTaskId": "prerequisite-task-uuid"
  }'
```

---

## WebSocket Events

### Connection Setup

**Client-side Connection:**
```javascript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  auth: {
    token: 'your-jwt-access-token'
  },
  transports: ['websocket', 'polling']
});

// Connection event handlers
socket.on('connect', () => {
  console.log('Connected to server');
});

socket.on('disconnect', (reason) => {
  console.log('Disconnected:', reason);
});

socket.on('connect_error', (error) => {
  console.log('Connection error:', error.message);
});
```

### Project Events

**Join Project Room:**
```javascript
socket.emit('join.project', {
  projectId: 'project-uuid'
});

socket.on('project.joined', (data) => {
  console.log('Joined project:', data.projectId);
});
```

**Leave Project Room:**
```javascript
socket.emit('leave.project', {
  projectId: 'project-uuid'
});
```

**Project Member Events:**
```javascript
// Listen for new members
socket.on('project.member.added', (data) => {
  console.log('New member added:', data.member);
  // Update UI to show new member
});

// Listen for member removals
socket.on('project.member.removed', (data) => {
  console.log('Member removed:', data.userId);
  // Update UI to remove member
});
```

### Task Events

**Task Creation Events:**
```javascript
socket.on('task.created', (data) => {
  console.log('New task created:', data.task);
  // Add task to UI
});
```

**Task Update Events:**
```javascript
socket.on('task.updated', (data) => {
  console.log('Task updated:', data.task);
  console.log('Changed fields:', data.changes);
  // Update task in UI
});
```

**Task Assignment Events:**
```javascript
socket.on('task.assigned', (data) => {
  console.log('Task assigned:', data.task);
  console.log('Assigned to:', data.assignee);
  // Update task assignment in UI
});
```

**Task Completion Events:**
```javascript
socket.on('task.completed', (data) => {
  console.log('Task completed:', data.task);
  console.log('Completed by:', data.completedBy);
  // Move task to completed section
});
```

### Presence and Activity

**User Presence Updates:**
```javascript
// Send heartbeat (automatically handled by client)
socket.emit('presence.heartbeat');

// Listen for presence updates
socket.on('presence.update', (data) => {
  console.log('User presence:', data.userId, data.status);
  // Update user presence indicator
});
```

**Typing Indicators:**
```javascript
// Start typing
socket.emit('presence.typing.start', {
  projectId: 'project-uuid',
  taskId: 'task-uuid' // optional
});

// Stop typing
socket.emit('presence.typing.stop', {
  projectId: 'project-uuid',
  taskId: 'task-uuid' // optional
});

// Listen for typing events
socket.on('user.typing.start', (data) => {
  console.log('User started typing:', data.user.username);
});

socket.on('user.typing.stop', (data) => {
  console.log('User stopped typing:', data.user.username);
});
```

**Task Viewing Indicators:**
```javascript
// User started viewing task
socket.emit('presence.viewing.task.start', {
  taskId: 'task-uuid'
});

// User stopped viewing task
socket.emit('presence.viewing.task.stop', {
  taskId: 'task-uuid'
});

// Listen for viewing events
socket.on('task.viewer.joined', (data) => {
  console.log('User viewing task:', data.user.username);
});

socket.on('task.viewer.left', (data) => {
  console.log('User stopped viewing task:', data.user.username);
});
```

---

## Advanced Features

### File Attachments

**Upload File Attachment:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/tasks/task-uuid/attachments \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -F "file=@document.pdf" \
  -F "description=Project requirements document"
```

**List Task Attachments:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/tasks/task-uuid/attachments \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Download Attachment:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/tasks/task-uuid/attachments/attachment-uuid \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  --output downloaded-file.pdf
```

### Recurring Tasks

**Create Recurring Task:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/project-uuid/recurring-tasks \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Weekly Team Standup",
    "description": "Weekly team synchronisation meeting",
    "priority": "MEDIUM",
    "assigneeId": "user-uuid",
    "recurrencePattern": {
      "frequency": "WEEKLY",
      "interval": 1,
      "daysOfWeek": [1], // Monday
      "endDate": "2024-12-31T23:59:59.999Z"
    }
  }'
```

**List Recurring Tasks:**
```bash
curl -X GET http://localhost:3000/api/v1/projects/project-uuid/recurring-tasks \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

### Export Functions

**Export Tasks as CSV:**
```bash
curl -X POST http://localhost:3000/api/v1/tasks/export \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "format": "CSV",
    "filters": {
      "projectIds": ["project-uuid"],
      "status": ["TODO", "IN_PROGRESS"],
      "priority": ["HIGH", "URGENT"]
    }
  }'

# Response includes jobId for checking status
```

**Check Export Status:**
```bash
curl -X GET http://localhost:3000/api/v1/tasks/export/job-uuid/status \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

**Download Export:**
```bash
curl -X GET http://localhost:3000/api/v1/tasks/export/job-uuid/download \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  --output tasks-export.csv
```

---

## Error Handling

### Standard Error Response Format

```json
{
  "statusCode": 400,
  "timestamp": "2024-01-01T12:00:00.000Z",
  "path": "/api/v1/tasks",
  "method": "POST",
  "message": "Validation failed",
  "requestId": "req-uuid-123",
  "error": "Validation Failed",
  "details": {
    "field": "title",
    "messages": ["Title must be between 1 and 200 characters"],
    "value": ""
  }
}
```

### Common HTTP Status Codes

- **200 OK**: Request successful
- **201 Created**: Resource created successfully
- **204 No Content**: Request successful, no content returned
- **400 Bad Request**: Invalid request data or format
- **401 Unauthorised**: Authentication required or invalid
- **403 Forbidden**: Insufficient permissions
- **404 Not Found**: Resource not found
- **409 Conflict**: Resource already exists or conflict detected
- **422 Unprocessable Entity**: Validation errors
- **429 Too Many Requests**: Rate limit exceeded
- **500 Internal Server Error**: Server error

### Error Handling Examples

**Validation Error:**
```json
{
  "statusCode": 422,
  "message": "Validation failed",
  "validationErrors": [
    {
      "field": "email",
      "messages": ["Email must be valid"],
      "value": "invalid-email"
    },
    {
      "field": "password",
      "messages": ["Password must contain uppercase, lowercase, number and special character"],
      "value": null
    }
  ]
}
```

**Authentication Error:**
```json
{
  "statusCode": 401,
  "message": "Invalid access token",
  "error": "TokenInvalid",
  "details": {
    "canRefresh": true,
    "context": "Token has expired"
  }
}
```

---

## Rate Limiting

### Default Limits

- **General API**: 100 requests per 15 minutes per IP address
- **Authentication**: 10 login attempts per 15 minutes per IP
- **File Uploads**: 5 uploads per minute per user
- **WebSocket Connections**: 10 connections per user

### Rate Limit Headers

Check these headers in API responses:
- `X-RateLimit-Limit`: Maximum requests allowed
- `X-RateLimit-Remaining`: Requests remaining in current window
- `X-RateLimit-Reset`: Unix timestamp when limit resets

### Handling Rate Limits

```javascript
async function makeApiRequest(url, options) {
  const response = await fetch(url, options);

  // Check rate limit headers
  const remaining = response.headers.get('X-RateLimit-Remaining');
  const reset = response.headers.get('X-RateLimit-Reset');

  if (response.status === 429) {
    const retryAfter = response.headers.get('Retry-After');
    console.log(`Rate limited. Retry after: ${retryAfter} seconds`);

    // Wait and retry
    await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
    return makeApiRequest(url, options);
  }

  return response;
}
```

---

## Best Practices

### Authentication

1. **Store tokens securely** - Use HTTP-only cookies or secure storage
2. **Implement token refresh** - Handle expired tokens gracefully
3. **Use HTTPS in production** - Never send tokens over HTTP
4. **Implement logout** - Clear tokens on logout

### API Usage

1. **Handle errors gracefully** - Always check response status codes
2. **Respect rate limits** - Implement backoff strategies
3. **Use appropriate HTTP methods** - GET for reading, POST for creating, etc.
4. **Validate input data** - Client-side validation improves UX

### WebSocket Connections

1. **Handle disconnections** - Implement reconnection logic
2. **Manage subscriptions** - Join/leave rooms appropriately
3. **Debounce typing events** - Don't spam typing indicators
4. **Clean up listeners** - Remove event listeners when components unmount

### Performance

1. **Use pagination** - Don't fetch all data at once
2. **Implement caching** - Cache frequently accessed data
3. **Batch operations** - Use bulk endpoints when possible
4. **Optimise queries** - Use specific filters to reduce data transfer

### Security

1. **Validate all inputs** - Never trust client data
2. **Use parameterised queries** - Prevent injection attacks
3. **Implement CSRF protection** - Use anti-CSRF tokens
4. **Monitor for abuse** - Implement logging and monitoring

---

For more detailed examples and advanced patterns, see the [Interactive API Documentation](http://localhost:3000/docs).