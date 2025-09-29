import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { exec } from 'child_process';
import { InstanceManagerService } from './instance-manager.service';
import type { Configuration } from '@config';
import type {
  ServerInstance,
  InstanceConflictResult,
} from '@common/interfaces';

// Mock modules
jest.mock('fs/promises');
jest.mock('child_process');
jest.mock('os');
jest.mock('path');

const mockFs = fs as jest.Mocked<typeof fs>;
const mockExec = exec as jest.MockedFunction<typeof exec>;
const mockOs = os as jest.Mocked<typeof os>;
const mockPath = path as jest.Mocked<typeof path>;

describe('InstanceManagerService', () => {
  let service: InstanceManagerService;
  let configService: jest.Mocked<ConfigService<Configuration>>;

  const mockAppConfig = {
    environment: 'development' as const,
    port: 3000,
  };

  const mockPidDir = '/tmp/task-management-api';
  const mockPidFile = '/tmp/task-management-api/server.pid';

  beforeEach(async () => {
    // Clear all mocks first
    jest.clearAllMocks();

    // Mock the Logger to prevent noisy test output
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    // Mock ConfigService
    const mockConfigService = {
      get: jest.fn(),
    };

    mockConfigService.get.mockImplementation((key: string) => {
      if (key === 'app') {
        return mockAppConfig;
      }
      return undefined;
    });

    // Mock os.tmpdir
    mockOs.tmpdir.mockReturnValue('/tmp');

    // Mock path.join
    mockPath.join.mockImplementation((...segments) => segments.join('/'));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstanceManagerService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<InstanceManagerService>(InstanceManagerService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('initialise', () => {
    it('should initialise successfully when no conflicts exist', async () => {
      const port = 3000;

      // Mock successful PID directory creation
      mockFs.mkdir.mockResolvedValue(undefined);

      // Mock no existing PID file
      mockFs.access.mockRejectedValue(new Error('ENOENT'));

      // Mock successful instance creation
      mockFs.writeFile.mockResolvedValue(undefined);

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(false);
      expect(result.conflicts).toHaveLength(0);
      expect(result.recommendations).toHaveLength(0);
      expect(mockFs.mkdir).toHaveBeenCalledWith(mockPidDir, {
        recursive: true,
      });
      expect(mockFs.writeFile).toHaveBeenCalled();
    });

    it('should detect conflicts and provide recommendations', async () => {
      const port = 3001;
      const existingInstance: ServerInstance = {
        pid: 1234,
        port: 3000,
        startedAt: new Date('2024-01-01T10:00:00Z'),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      };

      // Mock existing PID directory
      mockFs.mkdir.mockResolvedValue(undefined);

      // Mock existing PID file
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(existingInstance));

      // Mock process still running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('kill -0 1234')) {
            callback?.(null, '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      // Mock successful instance creation
      mockFs.writeFile.mockResolvedValue(undefined);

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(true);
      expect(result.conflicts).toBeDefined();
      expect(result.conflicts).toHaveLength(1);
      expect(result.recommendations.length).toBeGreaterThan(0);
    });

    it('should clean up stale instances when auto-cleanup is enabled', async () => {
      const port = 3000;
      const staleInstance: ServerInstance = {
        pid: 5678,
        port: 3000,
        startedAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25 hours ago
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      };

      // Mock existing PID file with stale instance
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(staleInstance));

      // Mock process not running (stale)
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('kill -0 5678')) {
            callback?.(new Error('No such process'), '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      // Mock successful cleanup
      mockFs.unlink.mockResolvedValue(undefined);
      mockFs.writeFile.mockResolvedValue(undefined);
      mockFs.mkdir.mockResolvedValue(undefined);

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(false);
      expect(mockFs.unlink).toHaveBeenCalledWith(mockPidFile);
      expect(mockFs.writeFile).toHaveBeenCalled();
    });

    it('should handle production environment gracefully', async () => {
      const port = 3000;

      // Mock production environment
      configService.get.mockImplementation((key: string) => {
        if (key === 'app') {
          return { ...mockAppConfig, environment: 'production' as const };
        }
        return undefined;
      });

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(false);
      expect(result.hasConflicts).toBe(false);
      expect(mockFs.mkdir).not.toHaveBeenCalled();
      expect(mockFs.writeFile).not.toHaveBeenCalled();
    });
  });

  describe('getCurrentInstance', () => {
    it('should return current instance when PID file exists and process is running', async () => {
      const mockInstance: ServerInstance = {
        pid: 1234,
        port: 3000,
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: true,
      };

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(mockInstance));

      // Mock process running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes(`kill -0 ${mockInstance.pid}`)) {
            callback?.(null, '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getCurrentInstance();

      expect(result).toEqual(mockInstance);
    });

    it('should return null when no PID file exists', async () => {
      mockFs.access.mockRejectedValue(new Error('ENOENT'));

      const result = await service.getCurrentInstance();

      expect(result).toBeNull();
    });

    it('should return null when process is not running', async () => {
      const mockInstance: ServerInstance = {
        pid: 1234,
        port: 3000,
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: true,
      };

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(mockInstance));

      // Mock process not running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes(`kill -0 ${mockInstance.pid}`)) {
            callback?.(new Error('No such process'), '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getCurrentInstance();

      expect(result).toBeNull();
    });
  });

  describe('cleanupStaleInstances', () => {
    it('should remove stale instance files', async () => {
      const staleInstance: ServerInstance = {
        pid: 9999,
        port: 3000,
        startedAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25 hours ago
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      };

      // Mock stale PID file exists
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(staleInstance));

      // Mock process not running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('kill -0 9999')) {
            callback?.(new Error('No such process'), '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      mockFs.unlink.mockResolvedValue(undefined);

      const result = await service.cleanupStaleInstances();

      expect(result.affectedInstances).toBe(1);
      expect(result.actions).toContain('Cleaned up stale instance');
      expect(mockFs.unlink).toHaveBeenCalledWith(mockPidFile);
    });

    it('should not remove fresh instances', async () => {
      const freshInstance: ServerInstance = {
        pid: 1111,
        port: 3000,
        startedAt: new Date(Date.now() - 1 * 60 * 60 * 1000), // 1 hour ago
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      };

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(freshInstance));

      // Mock process running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('kill -0 1111')) {
            callback?.(null, '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.cleanupStaleInstances();

      expect(result.affectedInstances).toBe(0);
      expect(mockFs.unlink).not.toHaveBeenCalled();
    });

    it('should handle cleanup errors gracefully', async () => {
      mockFs.access.mockRejectedValue(new Error('Permission denied'));

      const result = await service.cleanupStaleInstances();

      expect(result.affectedInstances).toBe(0);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('Permission denied');
    });
  });

  describe('shutdown', () => {
    it('should clean up current instance PID file', async () => {
      mockFs.access.mockResolvedValue(undefined);
      mockFs.unlink.mockResolvedValue(undefined);

      await service.onModuleDestroy();

      expect(mockFs.unlink).toHaveBeenCalledWith(mockPidFile);
    });

    it('should handle missing PID file gracefully', async () => {
      mockFs.access.mockRejectedValue(new Error('ENOENT'));

      await expect(service.onModuleDestroy()).resolves.not.toThrow();
      expect(mockFs.unlink).not.toHaveBeenCalled();
    });

    it('should handle cleanup errors gracefully', async () => {
      mockFs.access.mockResolvedValue(undefined);
      mockFs.unlink.mockRejectedValue(new Error('Permission denied'));

      await expect(service.onModuleDestroy()).resolves.not.toThrow();
    });
  });

  describe('getConfig', () => {
    it('should return instance manager configuration', () => {
      const config = service.getConfig();

      expect(config).toEqual({
        enabled: true,
        autoCleanupStale: true,
        staleThresholdMs: 24 * 60 * 60 * 1000, // 24 hours
        pidDirectory: mockPidDir,
        maxInstances: 3,
      });
    });

    it('should disable in production environment', async () => {
      // Recreate service with production config
      configService.get.mockImplementation((key: string) => {
        if (key === 'app') {
          return { ...mockAppConfig, environment: 'production' as const };
        }
        return undefined;
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          InstanceManagerService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const prodService = module.get<InstanceManagerService>(
        InstanceManagerService,
      );
      const config = prodService.getConfig();

      expect(config.enabled).toBe(false);
    });
  });

  describe('conflict detection', () => {
    it('should detect port conflicts', async () => {
      const port = 3000;
      const conflictingInstance: ServerInstance = {
        pid: 2222,
        port: 3000, // Same port
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      };

      mockFs.mkdir.mockResolvedValue(undefined);
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(conflictingInstance));

      // Mock process running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('kill -0 2222')) {
            callback?.(null, '', '');
          }
          return { pid: 1234 } as any;
        },
      );

      mockFs.writeFile.mockResolvedValue(undefined);

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(true);
      expect(result.hasConflicts).toBe(true);
      expect(result.recommendations).toContain(
        expect.stringContaining('port conflict'),
      );
    });

    it('should detect too many instances', async () => {
      const port = 3001;

      // Mock multiple existing instances (simulating too many)
      const instances = Array.from({ length: 5 }, (_, i) => ({
        pid: 3000 + i,
        port: 3000 + i,
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: false,
      }));

      mockFs.mkdir.mockResolvedValue(undefined);
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(instances[0]));

      // Mock processes running
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          const pidMatch = command.match(/kill -0 (\d+)/);
          if (pidMatch && pidMatch[1]) {
            const pid = parseInt(pidMatch[1]);
            if (pid >= 3000 && pid < 3005) {
              callback?.(null, '', '');
            } else {
              callback?.(new Error('No such process'), '', '');
            }
          }
          return { pid: 1234 } as any;
        },
      );

      mockFs.writeFile.mockResolvedValue(undefined);

      // Set maxInstances to 3 for this test
      service.getConfig().maxInstances = 3;

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(true);
      expect(result.recommendations).toContain(
        expect.stringContaining('too many instances'),
      );
    });
  });

  describe('cross-platform compatibility', () => {
    it('should handle Windows platform', async () => {
      const mockInstance: ServerInstance = {
        pid: 1234,
        port: 3000,
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: true,
      };

      // Mock platform as Windows
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(mockInstance));

      // Mock Windows tasklist command
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('tasklist') && command.includes('PID eq 1234')) {
            callback?.(
              null,
              {
                stdout: '"node.exe","1234","Console","1","52,428 K"',
                stderr: '',
              } as any,
              '',
            );
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getCurrentInstance();

      expect(result).toEqual(mockInstance);
    });
  });

  describe('error handling', () => {
    it('should handle file system errors during initialization', async () => {
      const port = 3000;

      // Mock directory creation failure
      mockFs.mkdir.mockRejectedValue(new Error('Permission denied'));

      const result: InstanceConflictResult = await service.initialize(port);

      expect(result.hasConflicts).toBe(false);
      // Should degrade gracefully and not throw
    });

    it('should handle corrupted PID file', async () => {
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue('invalid json content');

      const result = await service.getCurrentInstance();

      expect(result).toBeNull();
    });

    it('should handle command execution failures', async () => {
      const mockInstance: ServerInstance = {
        pid: 1234,
        port: 3000,
        startedAt: new Date(),
        workingDirectory: '/app',
        command: 'npm run start:dev',
        nodeVersion: 'v18.0.0',
        isCurrent: true,
      };

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(JSON.stringify(mockInstance));

      // Mock command execution error
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          callback?.(new Error('Command failed'), '', '');
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getCurrentInstance();

      // Should assume process is not running when command fails
      expect(result).toBeNull();
    });
  });
});
