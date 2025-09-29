import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import { promisify } from 'util';
import { exec } from 'child_process';
import type { Configuration } from '@config';
import type {
  PortCheckResult,
  PortManagerConfig,
  ProcessInfo,
  DevelopmentServerPattern,
} from '@common/interfaces';

const execAsync = promisify(exec);

/**
 * Service for managing port availability and conflict detection
 *
 * Features:
 * - Port availability checking with timeout protection
 * - Process identification for ports in use
 * - Development server detection
 * - Alternative port suggestion
 * - Cross-platform compatibility
 *
 * This service helps prevent the multiple server instance conflicts
 * that were identified during API testing.
 */
@Injectable()
export class PortManagerService {
  private readonly logger = new Logger(PortManagerService.name);
  private readonly config: PortManagerConfig;

  /**
   * Patterns for detecting development servers
   */
  private readonly developmentServerPatterns: DevelopmentServerPattern[] = [
    {
      commandPattern: /nest\s+start/i,
      namePattern: /nest/i,
      description: 'NestJS development server',
      confidence: 0.9,
    },
    {
      commandPattern: /npm\s+run\s+(start|dev)/i,
      namePattern: /npm/i,
      description: 'npm development script',
      confidence: 0.8,
    },
    {
      commandPattern: /node.*--watch/i,
      namePattern: /node/i,
      description: 'Node.js with file watching',
      confidence: 0.7,
    },
    {
      commandPattern: /nodemon/i,
      namePattern: /nodemon/i,
      description: 'Nodemon development server',
      confidence: 0.9,
    },
    {
      commandPattern: /ts-node.*--watch/i,
      namePattern: /ts-node/i,
      description: 'TypeScript development server',
      confidence: 0.8,
    },
    {
      commandPattern: /webpack.*--watch/i,
      namePattern: /webpack/i,
      description: 'Webpack development server',
      confidence: 0.7,
    },
  ];

  constructor(private readonly configService: ConfigService<Configuration>) {
    const appConfig = this.configService.get('app', { infer: true })!;

    this.config = {
      defaultPort: appConfig.port,
      portRange: {
        min: 3000,
        max: 3100,
      },
      maxPortAttempts: 20,
      checkTimeoutMs: 5000,
    };

    this.logger.debug('PortManagerService initialized', {
      defaultPort: this.config.defaultPort,
      portRange: this.config.portRange,
      maxPortAttempts: this.config.maxPortAttempts,
    });
  }

  /**
   * Check if a specific port is available
   *
   * @param port - Port number to check
   * @returns Promise resolving to port check result
   */
  async checkPortAvailability(port: number): Promise<PortCheckResult> {
    this.logger.debug(`Checking availability of port ${port}`);

    try {
      // First, try to bind to the port to check availability
      const available = await this.isPortFree(port);

      if (available) {
        this.logger.debug(`Port ${port} is available`);
        return {
          port,
          available: true,
        };
      }

      // Port is in use, get process information
      this.logger.debug(
        `Port ${port} is in use, gathering process information`,
      );
      const processInfo = await this.getProcessInfoForPort(port);

      return {
        port,
        available: false,
        processInfo,
      };
    } catch (error) {
      this.logger.error(`Error checking port ${port}:`, error);
      return {
        port,
        available: false,
        error:
          error instanceof Error ? error.message : 'Unknown error occurred',
      };
    }
  }

  /**
   * Find an available port, starting from the preferred port
   *
   * @param preferredPort - Preferred port to use if available
   * @returns Promise resolving to an available port number
   * @throws Error if no available port is found within the range
   */
  async findAvailablePort(preferredPort?: number): Promise<number> {
    const startPort = preferredPort || this.config.defaultPort;
    this.logger.debug(`Finding available port starting from ${startPort}`);

    // First, check if the preferred port is available
    const preferredResult = await this.checkPortAvailability(startPort);
    if (preferredResult.available) {
      this.logger.debug(`Preferred port ${startPort} is available`);
      return startPort;
    }

    this.logger.debug(
      `Preferred port ${startPort} is not available, searching for alternatives`,
    );

    // Search for an available port in the configured range
    const { min, max } = this.config.portRange;
    let attempts = 0;

    for (let port = Math.max(startPort + 1, min); port <= max; port++) {
      if (attempts >= this.config.maxPortAttempts) {
        break;
      }

      attempts++;
      const result = await this.checkPortAvailability(port);

      if (result.available) {
        this.logger.log(
          `Found available port: ${port} (after ${attempts} attempts)`,
        );
        return port;
      }

      this.logger.debug(`Port ${port} is not available, continuing search`);
    }

    throw new Error(
      `No available port found in range ${min}-${max} after ${attempts} attempts. ` +
        `Please check for running processes or expand the port range.`,
    );
  }

  /**
   * Get detailed process information for a port
   *
   * @param port - Port number to investigate
   * @returns Promise resolving to process information or undefined if not found
   */
  async getProcessInfoForPort(port: number): Promise<ProcessInfo | undefined> {
    this.logger.debug(`Getting process information for port ${port}`);

    try {
      const processInfo = await this.getPortProcessInfo(port);
      if (!processInfo) {
        return undefined;
      }

      // Determine if this appears to be a development server
      const isDevelopmentServer = this.isDevelopmentServerProcess(
        processInfo.command,
        processInfo.name,
      );

      return {
        ...processInfo,
        isDevelopmentServer,
      };
    } catch (error) {
      this.logger.debug(`Could not get process info for port ${port}:`, error);
      return undefined;
    }
  }

  /**
   * Get configuration for port management
   */
  getConfig(): PortManagerConfig {
    return { ...this.config };
  }

  /**
   * Check if a port is free by attempting to bind to it
   *
   * @param port - Port number to check
   * @returns Promise resolving to true if port is free
   */
  private async isPortFree(port: number): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      const server = net.createServer();
      let resolved = false;

      // Set timeout for the check
      const timeout = setTimeout(() => {
        if (resolved) return;
        resolved = true;
        server.close();
        resolve(false);
      }, this.config.checkTimeoutMs);

      server.listen(port, () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeout);
        server.close(() => {
          resolve(true);
        });
      });

      server.on('error', () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeout);
        resolve(false);
      });
    });
  }

  /**
   * Get process information for a specific port using system commands
   *
   * @param port - Port number to investigate
   * @returns Promise resolving to basic process information
   */
  private async getPortProcessInfo(
    port: number,
  ): Promise<Omit<ProcessInfo, 'isDevelopmentServer'> | undefined> {
    try {
      // Use different commands based on the operating system
      const { platform } = process;
      let command: string;

      if (platform === 'win32') {
        // Windows: use netstat
        command = `netstat -ano | findstr :${port}`;
      } else {
        // Unix-like systems: use lsof if available, fallback to netstat
        command = `lsof -i :${port} -t | head -1`;
      }

      const { stdout } = await execAsync(command);

      if (!stdout.trim()) {
        return undefined;
      }

      if (platform === 'win32') {
        return this.parseWindowsNetstatOutput(stdout, port);
      } else {
        const pid = parseInt(stdout.trim(), 10);
        if (isNaN(pid)) {
          return undefined;
        }
        return this.getUnixProcessInfo(pid);
      }
    } catch (error) {
      this.logger.debug(`Failed to get process info for port ${port}:`, error);
      return undefined;
    }
  }

  /**
   * Parse Windows netstat output to extract process information
   */
  private parseWindowsNetstatOutput(
    output: string,
    port: number,
  ): Omit<ProcessInfo, 'isDevelopmentServer'> | undefined {
    const lines = output.trim().split('\n');

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 5) {
        const localAddress = parts[1];
        const pidStr = parts[4];

        if (localAddress && localAddress.includes(`:${port}`) && pidStr) {
          const pid = parseInt(pidStr, 10);
          if (!isNaN(pid)) {
            return {
              pid,
              name: 'Unknown',
              command: 'Unknown',
              user: undefined,
            };
          }
        }
      }
    }

    return undefined;
  }

  /**
   * Get detailed process information for a PID on Unix-like systems
   */
  private async getUnixProcessInfo(
    pid: number,
  ): Promise<Omit<ProcessInfo, 'isDevelopmentServer'> | undefined> {
    try {
      // Get process command line
      const { stdout: psOutput } = await execAsync(
        `ps -p ${pid} -o pid,user,comm,args --no-headers`,
      );

      if (!psOutput.trim()) {
        return undefined;
      }

      const parts = psOutput.trim().split(/\s+/);
      if (parts.length < 4) {
        return undefined;
      }

      const user = parts[1] || 'Unknown';
      const name = parts[2] || 'Unknown';
      const command = parts.slice(3).join(' ') || 'Unknown';

      return {
        pid,
        name,
        command,
        user,
      };
    } catch (error) {
      this.logger.debug(
        `Failed to get Unix process info for PID ${pid}:`,
        error,
      );
      return {
        pid,
        name: 'Unknown',
        command: 'Unknown',
        user: undefined,
      };
    }
  }

  /**
   * Determine if a process appears to be a development server
   *
   * @param command - Process command line
   * @param name - Process name
   * @returns True if the process appears to be a development server
   */
  private isDevelopmentServerProcess(command: string, name: string): boolean {
    for (const pattern of this.developmentServerPatterns) {
      if (pattern.commandPattern.test(command)) {
        return true;
      }

      if (pattern.namePattern && pattern.namePattern.test(name)) {
        return true;
      }
    }

    return false;
  }
}
