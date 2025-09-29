# Task Management API - Production Deployment Guide

This guide provides comprehensive instructions for deploying the Task Management API to production environments, including cloud platforms, containerisation, and enterprise configurations.

---

## Quick Production Setup

### Prerequisites
- Docker & Docker Compose
- PostgreSQL 15+
- Redis 7.0+
- Node.js 18+ (if building from source)
- SSL certificates for HTTPS

### 1. Clone and Configure
```bash
git clone https://github.com/rj694/task-management-api.git
cd task-management-api
cp .env.example .env.production
```

### 2. Configure Environment
```bash
# Edit .env.production with production values
nano .env.production
```

**Critical Production Variables:**
```bash
NODE_ENV=production
DATABASE_URL=postgresql://username:password@db-host:5432/taskdb_prod
REDIS_URL=redis://redis-host:6379
JWT_SECRET=your-cryptographically-secure-secret-key
JWT_REFRESH_SECRET=your-separate-refresh-secret-key
CORS_ORIGINS=https://yourdomain.com,https://app.yourdomain.com
```

### 3. Deploy with Docker
```bash
# Build and start all services
docker-compose -f docker-compose.prod.yml up -d

# Run database migrations
docker-compose -f docker-compose.prod.yml exec api npm run migrate:deploy

# Verify deployment
curl https://your-domain.com/health
```

---

## Production Environment Configuration

### Environment Variables Reference

#### Core Application
```bash
# Application
NODE_ENV=production                    # Required: production mode
PORT=3000                             # Application port (default: 3000)
API_PREFIX=api/v1                     # API route prefix

# Security
JWT_SECRET=                           # Required: 32+ character secret
JWT_REFRESH_SECRET=                   # Required: separate refresh secret
JWT_ACCESS_TOKEN_EXPIRY=15m           # Access token expiry
JWT_REFRESH_TOKEN_EXPIRY=7d           # Refresh token expiry
CORS_ORIGINS=                         # Required: comma-separated domains

# Database
DATABASE_URL=                         # Required: PostgreSQL connection string
DATABASE_POOL_MIN=5                   # Minimum pool connections
DATABASE_POOL_MAX=20                  # Maximum pool connections

# Redis
REDIS_URL=                           # Required: Redis connection string
REDIS_PASSWORD=                      # Redis password if required

# Rate Limiting
RATE_LIMIT_WINDOW=15                 # Rate limit window (minutes)
RATE_LIMIT_MAX=1000                  # Max requests per window
```

#### Optional Services
```bash
# Email (optional)
SMTP_HOST=                           # Email server host
SMTP_PORT=587                        # Email server port
SMTP_USER=                           # SMTP username
SMTP_PASSWORD=                       # SMTP password
FROM_EMAIL=noreply@yourdomain.com    # From email address

# File Storage (optional)
AWS_S3_BUCKET=                       # S3 bucket name
AWS_ACCESS_KEY_ID=                   # AWS access key
AWS_SECRET_ACCESS_KEY=               # AWS secret key
AWS_REGION=us-east-1                 # AWS region

# Monitoring (optional)
SENTRY_DSN=                          # Sentry error tracking
LOG_LEVEL=info                       # Logging level
METRICS_ENABLED=true                 # Enable metrics collection
```

### Security Configuration

#### SSL/TLS Setup
```bash
# Option 1: Let's Encrypt with Certbot
sudo certbot --nginx -d api.yourdomain.com
sudo certbot renew --dry-run

# Option 2: Custom certificates
cp your-cert.pem /etc/ssl/certs/
cp your-key.pem /etc/ssl/private/
chown root:root /etc/ssl/private/your-key.pem
chmod 600 /etc/ssl/private/your-key.pem
```

#### Firewall Configuration
```bash
# UFW (Ubuntu)
sudo ufw allow 22/tcp                # SSH
sudo ufw allow 80/tcp                # HTTP (redirect to HTTPS)
sudo ufw allow 443/tcp               # HTTPS
sudo ufw --force enable

# iptables example
iptables -A INPUT -p tcp --dport 22 -j ACCEPT
iptables -A INPUT -p tcp --dport 80 -j ACCEPT
iptables -A INPUT -p tcp --dport 443 -j ACCEPT
```

---

## Cloud Platform Deployments

### Railway Deployment

**1. Prepare Project**
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and initialise
railway login
railway init
```

**2. Configure Services**
```bash
# Add PostgreSQL
railway add postgresql

# Add Redis
railway add redis

# Set environment variables
railway variables set NODE_ENV=production
railway variables set JWT_SECRET=your-secret-key
railway variables set CORS_ORIGINS=https://your-app.railway.app
```

**3. Deploy**
```bash
# Deploy from current directory
railway up

# Monitor deployment
railway logs
```

**Railway Configuration (railway.json)**
```json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": {
    "builder": "NIXPACKS"
  },
  "deploy": {
    "numReplicas": 1,
    "restartPolicyType": "ON_FAILURE",
    "sleepApplication": false
  }
}
```

### Render Deployment

**1. Connect Repository**
- Connect GitHub repository to Render
- Select "Web Service" for API
- Select "PostgreSQL" for database
- Select "Redis" for caching

**2. Build Configuration**
```bash
# Build Command
npm ci && npm run build

# Start Command
npm run start:prod

# Environment
NODE_VERSION=18
```

**3. Environment Variables**
Set all production environment variables in Render dashboard.

### AWS Deployment

#### Using AWS App Runner
**1. Create apprunner.yaml**
```yaml
version: 1.0
runtime: nodejs18
build:
  commands:
    pre-build:
      - npm ci
    build:
      - npm run build
run:
  runtime-version: 18
  command: npm run start:prod
  network:
    port: 3000
  env:
    - name: NODE_ENV
      value: production
    - name: PORT
      value: 3000
```

**2. Deploy via AWS CLI**
```bash
# Create App Runner service
aws apprunner create-service \
  --service-name task-management-api \
  --source-configuration '{
    "ImageRepository": {
      "ImageIdentifier": "public.ecr.aws/aws-containers/hello-app-runner:latest",
      "ImageConfiguration": {
        "Port": "3000"
      }
    },
    "AutoDeploymentsEnabled": true
  }'
```

#### Using EC2 with Docker
**1. Launch EC2 Instance**
```bash
# Ubuntu 22.04 LTS recommended
# t3.medium minimum (2 vCPU, 4GB RAM)
# Configure security groups for ports 80, 443, 22
```

**2. Install Docker**
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker ubuntu

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

**3. Deploy Application**
```bash
# Clone repository
git clone https://github.com/rj694/task-management-api.git
cd task-management-api

# Configure environment
cp .env.example .env.production
# Edit .env.production with production values

# Start services
docker-compose -f docker-compose.prod.yml up -d

# Setup SSL with Let's Encrypt
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d api.yourdomain.com
```

### Digital Ocean Deployment

**1. Create Droplet**
```bash
# Ubuntu 22.04, minimum 2GB RAM
# Add SSH key during creation
# Enable monitoring and backups
```

**2. App Platform Configuration**
```yaml
# .do/app.yaml
name: task-management-api
services:
- name: api
  source_dir: /
  github:
    repo: rj694/task-management-api
    branch: main
  run_command: npm start
  environment_slug: node-js
  instance_count: 1
  instance_size_slug: basic-xxs
  http_port: 3000
  routes:
  - path: /
  env:
  - key: NODE_ENV
    value: production
  - key: DATABASE_URL
    value: ${DATABASE_URL}

databases:
- name: task-db
  engine: PG
  version: "15"
  size: basic-xs

- name: task-cache
  engine: REDIS
  version: "7"
```

---

## Container Orchestration

### Docker Compose Production

**docker-compose.prod.yml**
```yaml
version: '3.8'
services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    depends_on:
      - api
    restart: unless-stopped

  api:
    build:
      context: .
      dockerfile: Dockerfile.prod
    environment:
      - NODE_ENV=production
      - DATABASE_URL=${DATABASE_URL}
      - REDIS_URL=redis://redis:6379
      - JWT_SECRET=${JWT_SECRET}
    depends_on:
      - postgres
      - redis
    restart: unless-stopped
    deploy:
      replicas: 2
      resources:
        limits:
          memory: 512M
        reservations:
          memory: 256M

  postgres:
    image: postgres:15-alpine
    environment:
      - POSTGRES_DB=taskdb_prod
      - POSTGRES_USER=${DB_USER}
      - POSTGRES_PASSWORD=${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./backups:/backups
    restart: unless-stopped
    deploy:
      resources:
        limits:
          memory: 1G

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes --requirepass ${REDIS_PASSWORD}
    volumes:
      - redis_data:/data
    restart: unless-stopped

volumes:
  postgres_data:
  redis_data:
```

**Production Dockerfile (Dockerfile.prod)**
```dockerfile
# Multi-stage build for optimised production image
FROM node:18-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

FROM node:18-alpine AS production

# Create app user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nextjs -u 1001

WORKDIR /app

# Copy dependencies
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs . .

# Build application
RUN npm run build

# Remove dev dependencies and source files
RUN rm -rf src/ test/ *.md *.json tsconfig.json

USER nextjs

EXPOSE 3000

CMD ["npm", "run", "start:prod"]
```

### Kubernetes Deployment

**k8s/namespace.yaml**
```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: task-management
```

**k8s/configmap.yaml**
```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: task-api-config
  namespace: task-management
data:
  NODE_ENV: "production"
  PORT: "3000"
  API_PREFIX: "api/v1"
  RATE_LIMIT_WINDOW: "15"
  RATE_LIMIT_MAX: "1000"
```

**k8s/secret.yaml**
```yaml
apiVersion: v1
kind: Secret
metadata:
  name: task-api-secrets
  namespace: task-management
type: Opaque
data:
  JWT_SECRET: # base64 encoded
  JWT_REFRESH_SECRET: # base64 encoded
  DATABASE_URL: # base64 encoded
  REDIS_URL: # base64 encoded
```

**k8s/deployment.yaml**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: task-api
  namespace: task-management
spec:
  replicas: 3
  selector:
    matchLabels:
      app: task-api
  template:
    metadata:
      labels:
        app: task-api
    spec:
      containers:
      - name: api
        image: task-management-api:latest
        ports:
        - containerPort: 3000
        envFrom:
        - configMapRef:
            name: task-api-config
        - secretRef:
            name: task-api-secrets
        resources:
          requests:
            memory: 256Mi
            cpu: 250m
          limits:
            memory: 512Mi
            cpu: 500m
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
```

**k8s/service.yaml**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: task-api-service
  namespace: task-management
spec:
  selector:
    app: task-api
  ports:
  - port: 80
    targetPort: 3000
  type: ClusterIP
```

**k8s/ingress.yaml**
```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: task-api-ingress
  namespace: task-management
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
spec:
  tls:
  - hosts:
    - api.yourdomain.com
    secretName: task-api-tls
  rules:
  - host: api.yourdomain.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: task-api-service
            port:
              number: 80
```

---

## Database Management

### Production Database Setup

#### PostgreSQL Configuration
```sql
-- Create production database and user
CREATE DATABASE taskdb_prod;
CREATE USER taskdb_user WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE taskdb_prod TO taskdb_user;

-- Configure for production performance
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
ALTER SYSTEM SET maintenance_work_mem = '64MB';
ALTER SYSTEM SET checkpoint_completion_target = 0.9;
ALTER SYSTEM SET wal_buffers = '16MB';
ALTER SYSTEM SET default_statistics_target = 100;
SELECT pg_reload_conf();
```

#### Migration Strategy
```bash
# Production migration workflow
npm run migrate:deploy              # Deploy pending migrations
npm run migrate:status              # Check migration status
npm run migrate:reset --force       # Emergency reset (destructive)

# Rollback strategy
npm run migrate:rollback            # Rollback last migration
npm run migrate:rollback --to=20231201000000  # Rollback to specific migration
```

### Backup Strategy

#### Automated Backups
```bash
#!/bin/bash
# /opt/scripts/backup-database.sh

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backups/postgresql"
DB_NAME="taskdb_prod"
RETENTION_DAYS=30

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Perform backup
pg_dump "$DATABASE_URL" > "$BACKUP_DIR/backup_${DB_NAME}_${DATE}.sql"

# Compress backup
gzip "$BACKUP_DIR/backup_${DB_NAME}_${DATE}.sql"

# Remove old backups
find "$BACKUP_DIR" -name "backup_${DB_NAME}_*.sql.gz" -mtime +$RETENTION_DAYS -delete

# Upload to S3 (optional)
aws s3 cp "$BACKUP_DIR/backup_${DB_NAME}_${DATE}.sql.gz" \
  "s3://your-backup-bucket/database/backup_${DB_NAME}_${DATE}.sql.gz"
```

**Setup Cron Job**
```bash
# Edit crontab
crontab -e

# Add daily backup at 2 AM
0 2 * * * /opt/scripts/backup-database.sh >> /var/log/backup.log 2>&1
```

#### Point-in-Time Recovery
```bash
# Enable WAL archiving in postgresql.conf
wal_level = replica
archive_mode = on
archive_command = 'test ! -f /backups/wal/%f && cp %p /backups/wal/%f'
max_wal_senders = 3

# Create base backup
pg_basebackup -D /backups/base -Ft -z -P

# Recovery example
# 1. Stop PostgreSQL
sudo systemctl stop postgresql

# 2. Restore from base backup
tar -xzf /backups/base/base.tar.gz -C /var/lib/postgresql/data/

# 3. Create recovery.conf
echo "restore_command = 'cp /backups/wal/%f %p'" > /var/lib/postgresql/data/recovery.conf
echo "recovery_target_time = '2024-01-01 12:00:00'" >> /var/lib/postgresql/data/recovery.conf

# 4. Start PostgreSQL
sudo systemctl start postgresql
```

---

## Monitoring and Observability

### Health Checks and Monitoring

#### Application Health Endpoints
```typescript
// Additional health check endpoints for production monitoring
@Get('health/detailed')
async getDetailedHealth(): Promise<DetailedHealthResponse> {
  return {
    status: 'UP',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version,
    environment: process.env.NODE_ENV,
    database: await this.checkDatabase(),
    redis: await this.checkRedis(),
    memory: process.memoryUsage(),
    uptime: process.uptime(),
  };
}
```

#### Monitoring with Prometheus
```yaml
# docker-compose monitoring addition
  prometheus:
    image: prom/prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'

  grafana:
    image: grafana/grafana
    ports:
      - "3001:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
    volumes:
      - grafana_data:/var/lib/grafana
```

**prometheus.yml**
```yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: 'task-management-api'
    static_configs:
      - targets: ['api:3000']
    metrics_path: '/metrics'
    scrape_interval: 30s
```

#### Error Tracking with Sentry
```bash
# Install Sentry SDK
npm install @sentry/node @sentry/tracing

# Configure in main.ts
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});
```

### Log Management

#### Structured Logging Configuration
```typescript
// logger.config.ts
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';

export const loggerConfig = WinstonModule.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  transports: [
    new winston.transports.File({
      filename: '/var/log/app/error.log',
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 10,
    }),
    new winston.transports.File({
      filename: '/var/log/app/combined.log',
      maxsize: 5242880,
      maxFiles: 10,
    }),
  ],
});
```

#### Log Rotation with Logrotate
```bash
# /etc/logrotate.d/task-management-api
/var/log/app/*.log {
    daily
    rotate 30
    compress
    delaycompress
    missingok
    create 0644 www-data www-data
    postrotate
        systemctl reload task-management-api
    endscript
}
```

---

## Performance Optimisation

### Caching Strategy

#### Redis Configuration
```bash
# Production Redis configuration (/etc/redis/redis.conf)
maxmemory 256mb
maxmemory-policy allkeys-lru
save 900 1
save 300 10
save 60 10000
appendonly yes
appendfsync everysec
```

#### Application-Level Caching
```typescript
// cache.config.ts
import { CacheModule } from '@nestjs/cache-manager';
import * as redisStore from 'cache-manager-redis-store';

export const cacheConfig = CacheModule.register({
  store: redisStore,
  host: process.env.REDIS_HOST,
  port: process.env.REDIS_PORT,
  password: process.env.REDIS_PASSWORD,
  ttl: 300, // 5 minutes default TTL
  max: 1000, // Maximum number of items in cache
});
```

### Database Performance

#### Connection Pooling
```typescript
// database.config.ts
export const databaseConfig = {
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
      pool: {
        min: 5,
        max: 20,
        acquireTimeoutMillis: 60000,
        createTimeoutMillis: 30000,
        destroyTimeoutMillis: 5000,
        idleTimeoutMillis: 30000,
        reapIntervalMillis: 1000,
        createRetryIntervalMillis: 200,
      },
    },
  },
};
```

#### Query Optimisation
```sql
-- Add production indexes for optimal performance
CREATE INDEX CONCURRENTLY idx_tasks_project_status ON tasks(project_id, status) WHERE is_archived = false;
CREATE INDEX CONCURRENTLY idx_tasks_assignee_due_date ON tasks(assignee_id, due_date) WHERE due_date IS NOT NULL;
CREATE INDEX CONCURRENTLY idx_activities_project_created ON activities(project_id, created_at DESC);
CREATE INDEX CONCURRENTLY idx_project_members_user_role ON project_members(user_id, role);

-- Full-text search indexes
CREATE INDEX CONCURRENTLY idx_tasks_fts ON tasks USING gin(to_tsvector('english', title || ' ' || COALESCE(description, '')));
CREATE INDEX CONCURRENTLY idx_projects_fts ON projects USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));

-- Partial indexes for common filters
CREATE INDEX CONCURRENTLY idx_tasks_active ON tasks(project_id, updated_at DESC) WHERE is_archived = false;
CREATE INDEX CONCURRENTLY idx_tasks_overdue ON tasks(due_date, status) WHERE due_date < NOW() AND status != 'COMPLETED';
```

---

## Security Hardening

### SSL/TLS Configuration

#### Nginx SSL Configuration
```nginx
# /etc/nginx/sites-available/task-management-api
server {
    listen 80;
    server_name api.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/api.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.yourdomain.com/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;

    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Application Security

#### Environment Variable Security
```bash
# Use a secrets management system in production
# AWS Systems Manager Parameter Store example
export JWT_SECRET=$(aws ssm get-parameter --name "/task-api/jwt-secret" --with-decryption --query 'Parameter.Value' --output text)
export DATABASE_PASSWORD=$(aws ssm get-parameter --name "/task-api/db-password" --with-decryption --query 'Parameter.Value' --output text)

# Or use Docker secrets
docker service create \
  --name task-api \
  --secret jwt-secret \
  --secret db-password \
  task-management-api:latest
```

#### Rate Limiting Enhancement
```typescript
// Enhanced rate limiting for production
import { RateLimiterRedis } from 'rate-limiter-flexible';

const rateLimiter = new RateLimiterRedis({
  storeClient: redisClient,
  keyPrefix: 'api_rate_limit',
  points: 1000, // Number of requests
  duration: 900, // Per 15 minutes
  blockDuration: 900, // Block for 15 minutes if exceeded
});

// Different limits for different endpoints
const authLimiter = new RateLimiterRedis({
  storeClient: redisClient,
  keyPrefix: 'auth_rate_limit',
  points: 5, // 5 attempts
  duration: 900, // Per 15 minutes
  blockDuration: 1800, // Block for 30 minutes
});
```

---

## Troubleshooting

### Common Production Issues

#### Database Connection Issues
```bash
# Check database connectivity
pg_isready -h localhost -p 5432

# Test connection with credentials
psql postgresql://username:password@host:5432/database -c "SELECT version();"

# Check connection pool status
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
```

#### Memory Issues
```bash
# Monitor memory usage
free -h
ps aux --sort=-%mem | head

# Check Node.js heap usage
curl http://localhost:3000/health/detailed | jq '.memory'

# Increase Node.js memory limit if needed
NODE_OPTIONS="--max-old-space-size=1024" npm run start:prod
```

#### Performance Issues
```bash
# Check slow queries
SELECT query, mean_time, calls
FROM pg_stat_statements
ORDER BY mean_time DESC
LIMIT 10;

# Monitor Redis performance
redis-cli info stats
redis-cli slowlog get 10

# Application performance
curl -w "@curl-format.txt" -s http://localhost:3000/health
```

### Emergency Procedures

#### Service Recovery
```bash
# Quick service restart
docker-compose restart api

# Rebuild and restart if configuration changed
docker-compose down
docker-compose up -d --build

# Check logs for errors
docker-compose logs --tail=50 api
```

#### Database Emergency Recovery
```bash
# Create emergency backup
pg_dump $DATABASE_URL > emergency_backup_$(date +%Y%m%d_%H%M%S).sql

# Restore from backup if needed
psql $DATABASE_URL < emergency_backup_20240101_120000.sql

# Reset database in emergency (destructive)
npm run migrate:reset --force
npm run seed:production
```

---

## Maintenance and Updates

### Update Procedures

#### Application Updates
```bash
# 1. Create backup
pg_dump $DATABASE_URL > pre_update_backup_$(date +%Y%m%d_%H%M%S).sql

# 2. Pull latest code
git fetch origin
git checkout main
git pull origin main

# 3. Install dependencies
npm ci

# 4. Run migrations
npm run migrate:deploy

# 5. Build application
npm run build

# 6. Restart services
docker-compose restart api

# 7. Verify deployment
curl https://your-domain.com/health
npm run test:e2e:production
```

#### Security Updates
```bash
# Check for security vulnerabilities
npm audit

# Update dependencies
npm update
npm audit fix

# Rebuild Docker image
docker build -t task-management-api:latest .
docker-compose up -d --no-deps api
```

### Scheduled Maintenance

#### Weekly Maintenance Tasks
```bash
#!/bin/bash
# /opt/scripts/weekly-maintenance.sh

# Update system packages
apt update && apt upgrade -y

# Clean up Docker
docker system prune -f
docker volume prune -f

# Rotate logs
logrotate -f /etc/logrotate.d/task-management-api

# Update SSL certificates
certbot renew --quiet

# Database maintenance
psql $DATABASE_URL -c "VACUUM ANALYZE;"
psql $DATABASE_URL -c "REINDEX DATABASE taskdb_prod;"

# Clear old Redis data
redis-cli FLUSHDB
```

**Setup Weekly Maintenance Cron**
```bash
# Edit crontab
crontab -e

# Add weekly maintenance on Sunday at 3 AM
0 3 * * 0 /opt/scripts/weekly-maintenance.sh >> /var/log/maintenance.log 2>&1
```

---

For detailed development setup and local configuration, see [development.md](development.md).
For common issues and troubleshooting, see [troubleshooting.md](troubleshooting.md).