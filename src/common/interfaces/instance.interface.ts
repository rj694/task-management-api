/**
 * Interfaces for server instance management and conflict detection
 *
 * These interfaces support development-time server instance management,
 * including port conflict detection, single instance enforcement,
 * and process lifecycle management.
 */

/**
 * Represents a running server instance
 */
export interface ServerInstance {
  /** Process ID of the running instance */
  pid: number;
  /** Port the server is listening on */
  port: number;
  /** Timestamp when the server was started */
  startedAt: Date;
  /** Working directory where the server was started */
  workingDirectory: string;
  /** Command used to start the server */
  command: string;
  /** Node.js version running the server */
  nodeVersion: string;
  /** Whether this is the current instance */
  isCurrent: boolean;
}

/**
 * Result of port availability checking
 */
export interface PortCheckResult {
  /** The port that was checked */
  port: number;
  /** Whether the port is available for use */
  available: boolean;
  /** Process information if port is in use */
  processInfo?: ProcessInfo;
  /** Error message if port check failed */
  error?: string;
}

/**
 * Information about a process using a port
 */
export interface ProcessInfo {
  /** Process ID */
  pid: number;
  /** Process name/command */
  name: string;
  /** Command line arguments */
  command: string;
  /** User running the process */
  user?: string;
  /** Whether this appears to be a development server */
  isDevelopmentServer: boolean;
}

/**
 * Configuration for port management
 */
export interface PortManagerConfig {
  /** Default port to use if none specified */
  defaultPort: number;
  /** Range of ports to try if default is unavailable */
  portRange: {
    min: number;
    max: number;
  };
  /** Maximum number of ports to try */
  maxPortAttempts: number;
  /** Timeout for port availability checks in milliseconds */
  checkTimeoutMs: number;
}

/**
 * Configuration for instance management
 */
export interface InstanceManagerConfig {
  /** Whether instance management is enabled */
  enabled: boolean;
  /** Directory for storing PID files */
  pidDirectory: string;
  /** Maximum age of PID files before considering them stale */
  pidFileMaxAgeMs: number;
  /** Timeout for process validation checks */
  processCheckTimeoutMs: number;
  /** Whether to automatically clean up stale instances */
  autoCleanupStale: boolean;
  /** Maximum number of instances allowed before warning */
  maxInstances?: number;
}

/**
 * Result of instance conflict detection
 */
export interface InstanceConflictResult {
  /** Whether conflicts were detected */
  hasConflicts: boolean;
  /** Number of conflicting instances found */
  conflictCount: number;
  /** List of conflicting instances */
  conflicts: ServerInstance[];
  /** Recommended actions to resolve conflicts */
  recommendations: InstanceRecommendation[];
}

/**
 * Recommendation for resolving instance conflicts
 */
export interface InstanceRecommendation {
  /** Type of recommendation */
  type:
    | 'kill_process'
    | 'use_different_port'
    | 'cleanup_stale'
    | 'manual_intervention';
  /** Human-readable description */
  description: string;
  /** Specific action to take */
  action: string;
  /** Process or port this recommendation applies to */
  target?: {
    pid?: number;
    port?: number;
  };
  /** Whether this action is safe to perform automatically */
  autoExecutable: boolean;
}

/**
 * Instance management operation result
 */
export interface InstanceOperationResult {
  /** Whether the operation was successful */
  success: boolean;
  /** Human-readable message describing the result */
  message: string;
  /** Error details if operation failed */
  error?: Error;
  /** Number of instances affected by the operation */
  affectedInstances: number;
  /** List of actions that were performed */
  actions: string[];
}

/**
 * Instance health status
 */
export interface InstanceHealthStatus {
  /** Current instance information */
  current: ServerInstance;
  /** Whether any conflicts were detected */
  hasConflicts: boolean;
  /** List of other detected instances */
  otherInstances: ServerInstance[];
  /** Overall health status */
  status: 'healthy' | 'warning' | 'error';
  /** Status message */
  message: string;
  /** Timestamp of the health check */
  checkedAt: Date;
}

/**
 * Development server detection patterns
 */
export interface DevelopmentServerPattern {
  /** Command pattern to match */
  commandPattern: RegExp;
  /** Process name pattern to match */
  namePattern?: RegExp;
  /** Description of what this pattern matches */
  description: string;
  /** Confidence level that this is a development server (0-1) */
  confidence: number;
}
