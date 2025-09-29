/**
 * Health check interfaces for monitoring application status and detailed service metrics
 */

/**
 * Status of a health check component
 */
export enum HealthStatus {
  UP = 'UP',
  DOWN = 'DOWN',
  DEGRADED = 'DEGRADED',
}

/**
 * Individual component health check result
 */
export interface HealthIndicator {
  name: string;
  status: HealthStatus;
  message?: string;
  responseTime?: number;
  details?: Record<string, unknown>;
}

/**
 * Basic health check response
 */
export interface HealthCheckResponse {
  status: HealthStatus;
  timestamp: string;
  uptime: number;
  environment: string;
}

/**
 * Detailed health check response with component statuses
 */
export interface DetailedHealthCheckResponse extends HealthCheckResponse {
  checks: HealthIndicator[];
  version: string;
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  cpu?: {
    usage: number;
    cores: number;
  };
}

/**
 * Liveness probe response for Kubernetes
 */
export interface LivenessResponse {
  status: 'ok' | 'error';
  timestamp: string;
}

/**
 * Readiness probe response for Kubernetes
 */
export interface ReadinessResponse {
  status: 'ready' | 'not_ready';
  timestamp: string;
  checks?: {
    database: boolean;
    redis: boolean;
    queues: boolean;
    websocket?: boolean;
  };
}

/**
 * Public detailed health check response with non-sensitive information
 * Used for monitoring tools that cannot provide authentication
 */
export interface PublicDetailedHealthResponse extends HealthCheckResponse {
  checks: Array<{
    name: string;
    status: HealthStatus;
    message?: string;
    responseTime?: number;
  }>;
  version: string;
  totalChecks: number;
  healthyChecks: number;
  degradedChecks: number;
  failedChecks: number;
}

// ========================================
// Enhanced Metrics Interfaces
// ========================================

/**
 * Performance percentiles for response time analysis
 */
export interface PerformancePercentiles {
  p50: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  avg: number;
}

/**
 * API endpoint performance metrics
 */
export interface EndpointMetrics {
  endpoint: string;
  method: string;
  totalRequests: number;
  responseTimeMs: PerformancePercentiles;
  errorRate: number;
  lastUpdated: string;
  recentSamples: number[]; // Last N response times
}

/**
 * Database connection pool metrics
 */
export interface DatabasePoolMetrics {
  totalConnections: number;
  activeConnections: number;
  idleConnections: number;
  waitingConnections: number;
  averageQueryTime: number;
  slowQueries: number;
  connectionErrors: number;
  poolUtilisation: number; // Percentage
}

/**
 * Enhanced database health indicator
 */
export interface DatabaseHealthDetails {
  connectionPool: DatabasePoolMetrics;
  recentQueryPerformance: PerformancePercentiles;
  tableCounts: Record<string, number>;
  lastMigration?: string;
}

/**
 * Queue performance metrics for individual queue
 */
export interface QueueMetrics {
  name: string;
  jobsProcessedPerMinute: number;
  averageProcessingTime: number;
  jobCounts: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  failureRate: number;
  oldestJobWaitTime?: number;
  processingVelocity: number; // Jobs processed per second
}

/**
 * WebSocket connection metrics
 */
export interface WebSocketMetrics {
  activeConnections: number;
  connectionsPerProject: Record<string, number>;
  connectionRate: number; // Connections per minute
  disconnectionRate: number; // Disconnections per minute
  messagesPerSecond: number;
  averageMessageLatency: number;
  activeRooms: number;
  totalEventsEmitted: number;
  errorRate: number;
}

/**
 * Enhanced system resource metrics
 */
export interface SystemResourceMetrics {
  memory: {
    used: number;
    total: number;
    percentage: number;
    heap: {
      used: number;
      total: number;
      limit: number;
    };
    external: number;
    rss: number;
    buffers?: number;
  };
  cpu: {
    usage: number;
    cores: number;
    loadAverage: number[];
    processTime: {
      user: number;
      system: number;
    };
  };
  disk?: {
    usedGB: number;
    totalGB: number;
    percentage: number;
    path: string;
  };
  network?: {
    bytesReceived: number;
    bytesSent: number;
    connectionsActive: number;
  };
}

/**
 * Historical metrics data point
 */
export interface MetricsDataPoint {
  timestamp: string;
  responseTime?: number;
  memoryUsage?: number;
  cpuUsage?: number;
  activeConnections?: number;
  queueDepth?: number;
}

/**
 * Time window for metrics collection
 */
export enum MetricsTimeWindow {
  LAST_HOUR = '1h',
  LAST_DAY = '24h',
  LAST_WEEK = '7d',
}

/**
 * Comprehensive service metrics response
 */
export interface ServiceMetricsResponse {
  timestamp: string;
  uptime: number;
  endpoints: EndpointMetrics[];
  database: DatabaseHealthDetails;
  queues: QueueMetrics[];
  websocket: WebSocketMetrics;
  system: SystemResourceMetrics;
  trends: {
    timeWindow: MetricsTimeWindow;
    dataPoints: MetricsDataPoint[];
  };
}

/**
 * Metrics summary for dashboard display
 */
export interface MetricsSummaryResponse {
  status: HealthStatus;
  timestamp: string;
  uptime: number;
  keyMetrics: {
    averageResponseTime: number;
    errorRate: number;
    activeUsers: number;
    queueBacklog: number;
    memoryUsage: number;
    cpuUsage: number;
  };
  alerts: MetricsAlert[];
}

/**
 * Metrics alert for threshold breaches
 */
export interface MetricsAlert {
  level: 'warning' | 'critical';
  component: string;
  message: string;
  value: number;
  threshold: number;
  timestamp: string;
}

/**
 * Enhanced detailed health response with metrics
 */
export interface EnhancedDetailedHealthResponse
  extends DetailedHealthCheckResponse {
  metrics?: ServiceMetricsResponse;
  performance?: {
    responseTimeP95: number;
    errorRate: number;
    throughput: number;
  };
}
