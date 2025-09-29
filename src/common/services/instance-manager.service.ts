import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { promisify } from 'util';
import { exec } from 'child_process';
import type { Configuration } from '@config';
import type {
  ServerInstance,
  InstanceManagerConfig,
  InstanceConflictResult,
  InstanceRecommendation,
  InstanceOperationResult,
  InstanceHealthStatus,
} from '@common/interfaces';

const execAsync = promisify(exec);

/**
 * Service for managing server instance lifecycle and preventing conflicts
 *
 * Features:
 * - PID file management for instance tracking
 * - Single instance enforcement in development
 * - Stale instance cleanup
 * - Instance conflict detection and resolution
 * - Cross-platform compatibility
 *
 * This service prevents multiple development server instances that
 * cause database state isolation and port conflicts.
 */
@Injectable()
export class InstanceManagerService implements OnModuleDestroy {
  private readonly logger = new Logger(InstanceManagerService.name);
  private readonly config: InstanceManagerConfig;
  private readonly pidFilePath: string;
  private currentInstance?: ServerInstance;

  constructor(private readonly configService: ConfigService<Configuration>) {
    const appConfig = this.configService.get('app', { infer: true })!;
    const isProductionOrTest = ['production', 'test'].includes(
      appConfig.environment,
    );

    // Only enable instance management in development environment
    this.config = {
      enabled: !isProductionOrTest,
      pidDirectory: path.join(os.tmpdir(), 'task-management-api'),
      pidFileMaxAgeMs: 24 * 60 * 60 * 1000, // 24 hours
      processCheckTimeoutMs: 5000,
      autoCleanupStale: true,
    };

    this.pidFilePath = path.join(this.config.pidDirectory, 'server.pid');

    this.logger.debug('InstanceManagerService initialized', {
      enabled: this.config.enabled,
      pidDirectory: this.config.pidDirectory,
      pidFilePath: this.pidFilePath,
    });
  }

  /**
   * Initialise instance management
   * Should be called during application bootstrap
   *
   * @param port - Port the server will listen on
   * @returns Promise resolving to conflict detection result
   */
  async initialize(port: number): Promise<InstanceConflictResult> {
    if (!this.config.enabled) {
      this.logger.debug(
        'Instance management disabled in production/test environment',
      );
      return {
        hasConflicts: false,
        conflictCount: 0,
        conflicts: [],
        recommendations: [],
      };
    }

    this.logger.debug('Initializing instance management', { port });

    try {
      // Ensure PID directory exists
      await this.ensurePidDirectory();

      // Check for existing instances
      const conflictResult = await this.detectConflicts();

      if (conflictResult.hasConflicts) {
        this.logger.warn(
          `Detected ${conflictResult.conflictCount} conflicting instances`,
          { conflicts: conflictResult.conflicts },
        );

        // Auto-cleanup stale instances if enabled
        if (this.config.autoCleanupStale) {
          await this.cleanupStaleInstances();
          // Re-check after cleanup
          const updatedResult = await this.detectConflicts();
          if (updatedResult.hasConflicts) {
            return updatedResult;
          }
        } else {
          return conflictResult;
        }
      }

      // Create current instance record
      await this.createCurrentInstance(port);

      this.logger.log('Instance management initialised successfully', {
        port,
        pidFile: this.pidFilePath,
      });

      return {
        hasConflicts: false,
        conflictCount: 0,
        conflicts: [],
        recommendations: [],
      };
    } catch (error) {
      this.logger.error('Failed to initialise instance management:', error);
      throw error;
    }
  }

  /**
   * Detect conflicting server instances
   *
   * @returns Promise resolving to conflict detection result
   */
  async detectConflicts(): Promise<InstanceConflictResult> {
    if (!this.config.enabled) {
      return {
        hasConflicts: false,
        conflictCount: 0,
        conflicts: [],
        recommendations: [],
      };
    }

    this.logger.debug('Detecting instance conflicts');

    try {
      const instances = await this.discoverInstances();
      const conflicts = instances.filter(instance => !instance.isCurrent);

      const recommendations: InstanceRecommendation[] = [];

      for (const conflict of conflicts) {
        // Check if process is still running
        const isRunning = await this.isProcessRunning(conflict.pid);

        if (!isRunning) {
          recommendations.push({
            type: 'cleanup_stale',
            description: `Remove stale PID file for stopped process (PID ${conflict.pid})`,
            action: `Clean up stale instance on port ${conflict.port}`,
            target: { pid: conflict.pid, port: conflict.port },
            autoExecutable: true,
          });
        } else {
          recommendations.push({
            type: 'kill_process',
            description: `Terminate running development server (PID ${conflict.pid})`,
            action: `Kill process ${conflict.pid} running on port ${conflict.port}`,
            target: { pid: conflict.pid, port: conflict.port },
            autoExecutable: true,
          });
        }
      }

      if (conflicts.length > 0) {
        recommendations.push({
          type: 'use_different_port',
          description: 'Start server on a different port to avoid conflicts',
          action: 'Use --port flag or set PORT environment variable',
          autoExecutable: false,
        });
      }

      return {
        hasConflicts: conflicts.length > 0,
        conflictCount: conflicts.length,
        conflicts,
        recommendations,
      };
    } catch (error) {
      this.logger.error('Error detecting conflicts:', error);
      return {
        hasConflicts: false,
        conflictCount: 0,
        conflicts: [],
        recommendations: [],
      };
    }
  }

  /**
   * Clean up stale instances (stopped processes)
   *
   * @returns Promise resolving to operation result
   */
  async cleanupStaleInstances(): Promise<InstanceOperationResult> {
    if (!this.config.enabled) {
      return {
        success: true,
        message: 'Instance management disabled',
        affectedInstances: 0,
        actions: [],
      };
    }

    this.logger.debug('Cleaning up stale instances');

    const actions: string[] = [];
    let affectedInstances = 0;

    try {
      const instances = await this.discoverInstances();

      for (const instance of instances) {
        if (instance.isCurrent) {
          continue;
        }

        const isRunning = await this.isProcessRunning(instance.pid);
        const instanceAge = Date.now() - instance.startedAt.getTime();

        if (!isRunning || instanceAge > this.config.pidFileMaxAgeMs) {
          try {
            await this.removeInstanceFile(instance);
            actions.push(
              `Removed stale instance PID ${instance.pid} (port ${instance.port})`,
            );
            affectedInstances++;
          } catch (error) {
            this.logger.warn(
              `Failed to remove stale instance ${instance.pid}:`,
              error,
            );
          }
        }
      }

      const message =
        affectedInstances > 0
          ? `Cleaned up ${affectedInstances} stale instances`
          : 'No stale instances found';

      this.logger.debug(message, { affectedInstances, actions });

      return {
        success: true,
        message,
        affectedInstances,
        actions,
      };
    } catch (error) {
      this.logger.error('Error during stale instance cleanup:', error);
      return {
        success: false,
        message: 'Failed to clean up stale instances',
        error: error instanceof Error ? error : new Error(String(error)),
        affectedInstances: 0,
        actions,
      };
    }
  }

  /**
   * Get current instance health status
   *
   * @returns Promise resolving to health status
   */
  async getHealthStatus(): Promise<InstanceHealthStatus> {
    if (!this.config.enabled || !this.currentInstance) {
      return {
        current: {
          pid: process.pid,
          port: 0,
          startedAt: new Date(),
          workingDirectory: process.cwd(),
          command: process.argv.join(' '),
          nodeVersion: process.version,
          isCurrent: true,
        },
        hasConflicts: false,
        otherInstances: [],
        status: 'healthy',
        message: 'Instance management disabled',
        checkedAt: new Date(),
      };
    }

    try {
      const conflictResult = await this.detectConflicts();

      const status: InstanceHealthStatus['status'] = conflictResult.hasConflicts
        ? 'warning'
        : 'healthy';

      const message = conflictResult.hasConflicts
        ? `${conflictResult.conflictCount} conflicting instances detected`
        : 'No instance conflicts detected';

      return {
        current: this.currentInstance,
        hasConflicts: conflictResult.hasConflicts,
        otherInstances: conflictResult.conflicts,
        status,
        message,
        checkedAt: new Date(),
      };
    } catch (error) {
      this.logger.error('Error checking instance health:', error);
      return {
        current: this.currentInstance,
        hasConflicts: false,
        otherInstances: [],
        status: 'error',
        message: 'Failed to check instance health',
        checkedAt: new Date(),
      };
    }
  }

  /**
   * Get current instance information
   */
  getCurrentInstance(): ServerInstance | undefined {
    return this.currentInstance;
  }

  /**
   * Get configuration
   */
  getConfig(): InstanceManagerConfig {
    return { ...this.config };
  }

  /**
   * Cleanup on module destruction
   */
  async onModuleDestroy(): Promise<void> {
    if (this.config.enabled && this.currentInstance) {
      try {
        await this.removeInstanceFile(this.currentInstance);
        this.logger.debug('Cleaned up current instance PID file');
      } catch (error) {
        this.logger.warn('Failed to cleanup PID file on shutdown:', error);
      }
    }
  }

  /**
   * Ensure the PID directory exists
   */
  private async ensurePidDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.config.pidDirectory, { recursive: true });
    } catch (error) {
      this.logger.error('Failed to create PID directory:', error);
      throw error;
    }
  }

  /**
   * Create current instance record
   */
  private async createCurrentInstance(port: number): Promise<void> {
    this.currentInstance = {
      pid: process.pid,
      port,
      startedAt: new Date(),
      workingDirectory: process.cwd(),
      command: process.argv.join(' '),
      nodeVersion: process.version,
      isCurrent: true,
    };

    const pidData = {
      ...this.currentInstance,
      startedAt: this.currentInstance.startedAt.toISOString(),
    };

    try {
      await fs.writeFile(this.pidFilePath, JSON.stringify(pidData, null, 2));
      this.logger.debug('Created current instance PID file', {
        pid: process.pid,
        port,
        pidFile: this.pidFilePath,
      });
    } catch (error) {
      this.logger.error('Failed to create PID file:', error);
      throw error;
    }
  }

  /**
   * Discover all known instances
   */
  private async discoverInstances(): Promise<ServerInstance[]> {
    const instances: ServerInstance[] = [];

    try {
      // Check for PID file
      const pidFileExists = await this.fileExists(this.pidFilePath);
      if (pidFileExists) {
        const instance = await this.loadInstanceFromPidFile();
        if (instance) {
          instances.push(instance);
        }
      }

      return instances;
    } catch (error) {
      this.logger.debug('Error discovering instances:', error);
      return instances;
    }
  }

  /**
   * Load instance information from PID file
   */
  private async loadInstanceFromPidFile(): Promise<ServerInstance | undefined> {
    try {
      const content = await fs.readFile(this.pidFilePath, 'utf-8');
      const data = JSON.parse(content);

      return {
        pid: data.pid,
        port: data.port,
        startedAt: new Date(data.startedAt),
        workingDirectory: data.workingDirectory,
        command: data.command,
        nodeVersion: data.nodeVersion,
        isCurrent: data.pid === process.pid,
      };
    } catch (error) {
      this.logger.debug('Failed to load instance from PID file:', error);
      return undefined;
    }
  }

  /**
   * Check if a process is still running
   */
  private async isProcessRunning(pid: number): Promise<boolean> {
    try {
      // Use different approaches based on platform
      if (process.platform === 'win32') {
        const { stdout } = await execAsync(`tasklist /FI "PID eq ${pid}"`);
        return stdout.includes(pid.toString());
      } else {
        // Unix-like systems: use kill -0 to check if process exists
        await execAsync(`kill -0 ${pid}`);
        return true;
      }
    } catch {
      return false;
    }
  }

  /**
   * Remove instance file
   */
  private async removeInstanceFile(instance: ServerInstance): Promise<void> {
    try {
      if (instance.isCurrent || instance.pid === process.pid) {
        await fs.unlink(this.pidFilePath);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * Check if a file exists
   */
  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}
