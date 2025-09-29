/**
 * Startup health check interfaces for progressive module loading and error boundaries
 */

import type { HealthStatus, HealthIndicator } from './health.interface';

/**
 * Branded type for startup correlation tracking
 */
export type StartupCorrelationId = string & {
  readonly __brand: 'StartupCorrelationId';
};

/**
 * Startup phases for progressive loading
 */
export enum StartupPhase {
  ENVIRONMENT_CHECK = 'ENVIRONMENT_CHECK',
  DEPENDENCY_VALIDATION = 'DEPENDENCY_VALIDATION',
  MODULE_CREATION = 'MODULE_CREATION',
  MODULE_INITIALISATION = 'MODULE_INITIALISATION',
  SERVER_STARTUP = 'SERVER_STARTUP',
  READY = 'READY',
}

/**
 * Module loading status for progressive loading
 */
export enum ModuleLoadingStatus {
  PENDING = 'PENDING',
  LOADING = 'LOADING',
  LOADED = 'LOADED',
  FAILED = 'FAILED',
}

/**
 * Individual module health check result
 */
export interface ModuleHealthIndicator extends HealthIndicator {
  moduleName: string;
  loadingStatus: ModuleLoadingStatus;
  dependencies: string[];
  loadTimeMs?: number;
  error?: {
    code: string;
    message: string;
    stack?: string;
    context?: Record<string, unknown>;
  };
}

/**
 * Startup phase result
 */
export interface StartupPhaseResult {
  phase: StartupPhase;
  status: HealthStatus;
  startTime: number;
  endTime?: number;
  duration?: number;
  error?: {
    code: string;
    message: string;
    stack?: string;
    context?: Record<string, unknown>;
  };
  details?: Record<string, unknown>;
}

/**
 * External dependency health check
 */
export interface DependencyHealthCheck {
  name: string;
  type: 'database' | 'redis' | 'email' | 'external';
  status: HealthStatus;
  responseTimeMs?: number;
  connectionString?: string; // Sanitised for logging
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  lastChecked: number;
}

/**
 * Startup configuration validation result
 */
export interface ConfigurationValidationResult {
  isValid: boolean;
  requiredVariables: {
    name: string;
    isSet: boolean;
    isRequired: boolean;
  }[];
  validationErrors: {
    field: string;
    message: string;
    value?: unknown;
  }[];
}

/**
 * Complete startup health check response
 */
export interface StartupHealthResponse {
  correlationId: StartupCorrelationId;
  status: HealthStatus;
  currentPhase: StartupPhase;
  startTime: number;
  totalDuration?: number;
  phases: StartupPhaseResult[];
  modules: ModuleHealthIndicator[];
  dependencies: DependencyHealthCheck[];
  configuration: ConfigurationValidationResult;
  recommendations?: string[];
  timestamp: string;
}

/**
 * Startup error with recovery suggestions
 */
export interface StartupError {
  correlationId: StartupCorrelationId;
  phase: StartupPhase;
  moduleName?: string;
  errorCode: string;
  message: string;
  stack?: string;
  context?: Record<string, unknown>;
  recoverySuggestions: string[];
  retryable: boolean;
  timestamp: number;
}

/**
 * Module dependency definition
 */
export interface ModuleDependency {
  name: string;
  type: 'internal' | 'external';
  required: boolean;
  healthCheckEndpoint?: string;
  timeout?: number;
}

/**
 * Module configuration for progressive loading
 */
export interface ModuleConfiguration {
  name: string;
  displayName: string;
  dependencies: ModuleDependency[];
  loadOrder: number;
  timeout: number;
  retryCount: number;
  healthCheckInterval?: number;
  criticalForStartup: boolean;
}

/**
 * Startup configuration options
 */
export interface StartupOptions {
  timeoutMs: number;
  retryAttempts: number;
  progressiveLoading: boolean;
  failOnNonCriticalModules: boolean;
  enableDetailedLogging: boolean;
  healthCheckInterval: number;
  moduleConfigurations: ModuleConfiguration[];
}

/**
 * Startup metrics for monitoring
 */
export interface StartupMetrics {
  correlationId: StartupCorrelationId;
  totalStartupTime: number;
  moduleLoadTimes: Record<string, number>;
  dependencyCheckTimes: Record<string, number>;
  phaseTimings: Record<StartupPhase, number>;
  retryAttempts: number;
  failedModules: string[];
  warnings: string[];
  environment: string;
  nodeVersion: string;
  memoryUsageAtStartup: {
    heapUsed: number;
    heapTotal: number;
    external: number;
    rss: number;
  };
}

/**
 * Readiness check specifically for startup completion
 */
export interface StartupReadinessCheck {
  isReady: boolean;
  readyModules: string[];
  pendingModules: string[];
  failedModules: string[];
  criticalModuleStatus: Record<string, ModuleLoadingStatus>;
  lastHealthCheck: number;
  nextHealthCheck?: number;
}

/**
 * Health check provider interface for modules
 */
export interface StartupHealthCheckProvider {
  getHealthIndicator(): Promise<ModuleHealthIndicator>;
  validateDependencies(): Promise<DependencyHealthCheck[]>;
  onStartupComplete?(): Promise<void>;
}

/**
 * Recovery strategy for failed modules
 */
export interface ModuleRecoveryStrategy {
  moduleName: string;
  strategy: 'retry' | 'skip' | 'fallback' | 'manual';
  maxRetries?: number;
  retryDelay?: number;
  fallbackModule?: string;
  recoverySuggestions: string[];
}
