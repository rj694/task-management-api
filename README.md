# Task Management API

A production-ready REST and WebSocket API for collaborative task management, built with TypeScript, NestJS, and PostgreSQL.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![NestJS](https://img.shields.io/badge/NestJS-11.0+-red?logo=nestjs&logoColor=white)](https://nestjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-blue?logo=postgresql&logoColor=white)](https://postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7.0+-red?logo=redis&logoColor=white)](https://redis.io/)
[![License](https://img.shields.io/badge/License-UNLICENSED-yellow)](#license)

## Overview

This API provides comprehensive task and project management capabilities with real-time collaboration features. The system supports multiple users, role-based access control, and WebSocket-powered live updates.

**Core Features:**
- JWT authentication with OAuth2 support (Google, GitHub)
- Real-time collaboration via WebSocket connections
- Project and task management with dependencies
- Role-based access control and user management
- File attachments and bulk operations
- Comprehensive audit logging and monitoring
- PostgreSQL database with Prisma ORM
- Docker containerisation and deployment support

---

## Quick Start

### Prerequisites
- [Docker](https://docs.docker.com/get-docker/) and Docker Compose
- [Git](https://git-scm.com/downloads)

### Installation

**1. Clone and Configure**
```bash
git clone https://github.com/rj694/task-management-api.git
cd task-management-api
cp .env.example .env
```

**2. Start Infrastructure Services**
```bash
# Start PostgreSQL and Redis
docker-compose up -d

# Monitor service logs
docker-compose logs -f postgres redis
```

**3. Start the API Application**
```bash
# Install dependencies
npm install

# Run database migrations
npm run db:migrate

# Start the API server (separate terminal)
npm run start:dev
```

**4. Verify Installation**
```bash
# Health check (API runs on port 3000)
curl http://localhost:3000/health

# Expected response: {"status":"UP","timestamp":"..."}
```

**5. Test Authentication**
```bash
# Register a new user
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "developer@example.com",
    "password": "SecurePassword123!",
    "name": "Developer User"
  }'
```

### Resources
- **API Documentation**: http://localhost:3000/docs (Swagger/OpenAPI)
- **Database Administration**: http://localhost:8080 (pgAdmin)
- **Development Setup**: [docs/getting-started/development.md](docs/getting-started/development.md)

---

## Architecture

### Authentication and Security
- JWT authentication with refresh token rotation (15-minute access tokens, 7-day refresh tokens)
- OAuth2 integration with Google and GitHub providers
- Argon2 password hashing with configurable work factor
- Rate limiting and request throttling
- Role-based access control with granular permissions

### Project Management
- Multi-user projects with role hierarchy (Owner, Admin, Member, Viewer)
- Real-time collaboration with WebSocket connections
- Project-level permissions and access control
- Team activity tracking and audit logs

### Task Management
- Complete task lifecycle management (creation, assignment, completion, archival)
- Task priorities, due dates, and status tracking
- Subtask relationships and dependency management
- Bulk operations for efficient task administration
- Recurring task scheduling with cron-like patterns
- File attachment support with metadata storage

### Real-time Capabilities
- WebSocket integration for live updates across connected clients
- User presence tracking and online status indicators
- Real-time activity streams and notifications
- Collaborative editing indicators

### Data Management
- Advanced filtering with complex query support
- Full-text search across tasks and projects
- Data export functionality (CSV, PDF formats)
- Comprehensive performance monitoring and health checks

---

## API Usage

### Authentication

**User Registration:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePassword123!",
    "name": "John Doe"
  }'
```

**User Login:**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "SecurePassword123!"
  }'

# Response includes: accessToken, refreshToken, expiresAt, user
```

**Authenticated Requests:**
```bash
# Store token from login response
export TOKEN="your-access-token-here"

# Use Bearer token for authenticated endpoints
curl -X GET http://localhost:3000/api/v1/projects \
  -H "Authorization: Bearer $TOKEN"
```

### Project Operations

**Create Project:**
```bash
curl -X POST http://localhost:3000/api/v1/projects \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Development Project",
    "description": "Software development tasks"
  }'
```

**List Projects:**
```bash
curl -X GET http://localhost:3000/api/v1/projects \
  -H "Authorization: Bearer $TOKEN"
```

### Task Operations

**Create Task:**
```bash
curl -X POST http://localhost:3000/api/v1/projects/{projectId}/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Implement user authentication",
    "description": "Add JWT-based authentication system",
    "priority": "HIGH",
    "status": "TODO"
  }'
```

**Query Tasks:**
```bash
# Filter tasks by status and priority
curl -X GET "http://localhost:3000/api/v1/projects/{projectId}/tasks/filter?status=TODO&priority=HIGH" \
  -H "Authorization: Bearer $TOKEN"
```

### WebSocket Integration

```javascript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  auth: { token: 'your-jwt-token' }
});

// Join project for real-time updates
socket.emit('join.project', { projectId: 'project-uuid' });

// Handle real-time task updates
socket.on('task.updated', (data) => {
  console.log('Task updated:', data);
});
```

---

## Documentation

### API Reference
- **[Interactive API Documentation](http://localhost:3000/docs)** - Swagger/OpenAPI interface
- **[API Usage Guide](docs/api/usage.md)** - Comprehensive endpoint examples and patterns
- **[API Testing Guide](docs/api/testing.md)** - Testing methodologies and utilities

### Setup and Deployment
- **[Development Setup](docs/getting-started/development.md)** - Local development environment configuration
- **[Production Deployment](docs/getting-started/deployment.md)** - Docker, cloud, and enterprise deployment strategies
- **[Configuration Reference](docs/getting-started/deployment.md#configuration)** - Environment variables and system settings

### Architecture and Development
- **[System Architecture](docs/architecture/overview.md)** - Technical design patterns and system structure
- **[Circuit Breaker Operations](docs/architecture/circuit-breaker.md)** - Resilience patterns and failure handling
- **[Troubleshooting Guide](docs/troubleshooting/guide.md)** - Common issues and debugging procedures

---

## Development

### Local Development Setup

```bash
# Clone and install dependencies
git clone https://github.com/rj694/task-management-api.git
cd task-management-api
npm install

# Start database services
docker-compose up -d postgres redis

# Configure environment
cp .env.example .env

# Initialise database
npm run db:migrate
npm run seed

# Start development server
npm run start:dev
```

### Development Commands

```bash
# Development workflow
npm run start:dev        # Development server with hot reload
npm run typecheck       # TypeScript compilation verification
npm run lint            # Code linting with ESLint
npm run format          # Code formatting with Prettier
npm run test            # Execute test suites

# Database management
npm run db:migrate      # Apply database migrations
npm run db:studio       # Launch Prisma Studio interface
npm run seed            # Populate database with test data
```

### Code Quality Standards

- TypeScript with strict mode enabled and comprehensive type checking
- ESLint and Prettier for consistent code formatting and linting
- Conventional Commits specification for clear git history
- Minimum 80% test coverage required for all new features

**Pre-commit Validation:**
```bash
npm run typecheck && npm run lint && npm run test
```

### Load Testing

The project includes comprehensive k6-based load testing for performance validation.

**Setup k6 Load Testing Tool:**
```bash
# macOS
brew install k6

# Linux (choose your architecture)
wget https://github.com/grafana/k6/releases/download/v0.47.0/k6-v0.47.0-linux-amd64.tar.gz
tar -xzf k6-v0.47.0-linux-amd64.tar.gz
sudo mv k6-v0.47.0-linux-amd64/k6 /usr/local/bin/

# Windows
# Download installer from https://k6.io/docs/getting-started/installation/
```

**Run Load Tests:**
```bash
# Individual test suites
npm run load-test:auth       # Authentication endpoints
npm run load-test:projects   # Project operations
npm run load-test:tasks      # Task operations
npm run load-test:websockets # WebSocket connections

# Combined testing
npm run load-test:mixed      # Mixed workload simulation
npm run load-test:all        # Complete test suite

# Test modes
npm run load-test:smoke      # Quick validation (light load)
npm run load-test:stress     # Stress testing (heavy load)
```

### Generated Directories

The following directories are automatically created during development and are not tracked in version control:

- **`uploads/`** - User file attachments and uploads
- **`logs/`** - Application and audit logs (rotated daily)
- **`dist/`** - TypeScript compilation output
- **`coverage/`** - Jest test coverage reports
- **`.turbo/`** - Build cache (if using Turborepo)
- **`node_modules/`** - NPM dependencies

These directories will be created automatically when needed by the application.

---

## Contributing

Contributions are welcome for bug fixes, feature additions, and documentation improvements.

### Getting Started

**1. Repository Setup**
```bash
git clone https://github.com/rj694/task-management-api.git
cd task-management-api
```

**2. Development Environment**
```bash
npm install
cp .env.example .env
docker-compose up -d postgres redis
npm run db:migrate && npm run seed
```

**3. Feature Development**
```bash
git checkout -b feature/your-feature-name
npm run start:dev       # Start development server
npm run test:watch      # Run tests in watch mode
npm run typecheck       # Verify TypeScript compilation
```

### Submission Requirements

Before submitting a pull request, ensure:

- [ ] All tests pass (`npm run test`)
- [ ] TypeScript compiles without errors (`npm run typecheck`)
- [ ] Code passes linting checks (`npm run lint`)
- [ ] Documentation updated for new features
- [ ] Commit messages follow [Conventional Commits](https://conventionalcommits.org/) specification

### Priority Areas

**Performance and Monitoring**
- Performance optimisations and monitoring enhancements
- Database query optimisation
- Caching strategies and implementation

**Authentication and Security**
- Additional OAuth providers (Microsoft, LinkedIn, Apple)
- Security audit and vulnerability assessments
- Advanced permission systems

**API and Integration**
- Advanced search and filtering capabilities
- Mobile API optimisations
- Webhook integration support

### Code Review Process

1. Submit pull request with detailed description and rationale
2. Automated CI/CD checks must pass successfully
3. Code review by project maintainers
4. Address review feedback and update as required
5. Final approval and merge by maintainers

---

## Support and Licensing

### Support Channels

- **Bug Reports**: Submit detailed GitHub Issues with reproduction steps
- **Feature Requests**: Propose enhancements with clear use cases and business justification
- **Documentation Questions**: Consult existing documentation before creating issues
- **Security Vulnerabilities**: Report privately to maintainers

### Documentation Resources

- [Interactive API Documentation](http://localhost:3000/docs)
- [Troubleshooting Guide](docs/troubleshooting/guide.md)
- [Development Setup Guide](docs/getting-started/development.md)
- [System Architecture Overview](docs/architecture/overview.md)

### Licensing

**UNLICENSED** - This project is proprietary software with all rights reserved.

This software is provided for evaluation and development purposes only. Commercial usage requires explicit written permission from the project maintainers.

### Technology Stack

Built with [NestJS](https://nestjs.com/), [TypeScript](https://www.typescriptlang.org/), [Prisma](https://www.prisma.io/), [PostgreSQL](https://www.postgresql.org/), and [Redis](https://redis.io/).

---

**Task Management API** - Production-ready collaborative task management system