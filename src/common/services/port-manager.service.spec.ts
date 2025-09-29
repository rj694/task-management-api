import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import * as net from 'net';
import { promisify } from 'util';
import { exec } from 'child_process';
import { PortManagerService } from './port-manager.service';
import type { Configuration } from '@config';
import type { PortCheckResult, ProcessInfo } from '@common/interfaces';

const execAsync = promisify(exec);

// Mock modules
jest.mock('child_process');
jest.mock('net');

const mockExec = exec as jest.MockedFunction<typeof exec>;
const mockNetCreateServer = net.createServer as jest.MockedFunction<
  typeof net.createServer
>;

describe('PortManagerService', () => {
  let service: PortManagerService;
  let configService: jest.Mocked<ConfigService<Configuration>>;

  const mockAppConfig = {
    port: 3000,
    environment: 'development' as const,
  };

  const mockServer = {
    listen: jest.fn(),
    close: jest.fn(),
    on: jest.fn(),
  };

  beforeEach(async () => {
    // Clear all mocks first
    jest.clearAllMocks();
    jest.useFakeTimers();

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

    // Mock net.createServer
    mockNetCreateServer.mockReturnValue(mockServer as any);

    // Reset server mock methods
    mockServer.listen.mockImplementation((port, callback) => {
      if (callback) callback();
      return mockServer;
    });
    mockServer.close.mockImplementation(callback => {
      if (callback) callback();
      return mockServer;
    });
    mockServer.on.mockReturnValue(mockServer);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PortManagerService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<PortManagerService>(PortManagerService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('checkPortAvailability', () => {
    it('should return available true when port is free', async () => {
      const port = 3000;

      // Mock successful server listen
      mockServer.listen.mockImplementation((portNum, callback) => {
        expect(portNum).toBe(port);
        if (callback) callback();
        return mockServer;
      });

      mockServer.close.mockImplementation(callback => {
        if (callback) callback();
        return mockServer;
      });

      const result: PortCheckResult = await service.checkPortAvailability(port);

      expect(result).toEqual({
        port,
        available: true,
      });
      expect(mockNetCreateServer).toHaveBeenCalled();
      expect(mockServer.listen).toHaveBeenCalledWith(
        port,
        expect.any(Function),
      );
      expect(mockServer.close).toHaveBeenCalled();
    });

    it('should return available false with process info when port is in use', async () => {
      const port = 3001;

      // Mock server error (port in use)
      mockServer.listen.mockImplementation((portNum, callback) => {
        // Don't call callback, simulate error
        return mockServer;
      });

      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          // Simulate port in use error
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      // Mock process information discovery
      const mockProcessInfo: Omit<ProcessInfo, 'isDevelopmentServer'> = {
        pid: 1234,
        name: 'node',
        command: 'npm run start:dev',
        user: 'testuser',
      };

      // Mock lsof command for Unix systems
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof') && command.includes(`-i :${port}`)) {
            callback?.(null, '1234', '');
          } else if (command.includes('ps -p 1234')) {
            callback?.(null, '1234 testuser node npm run start:dev', '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result: PortCheckResult = await service.checkPortAvailability(port);

      expect(result.port).toBe(port);
      expect(result.available).toBe(false);
      expect(result.processInfo).toBeDefined();
      expect(result.processInfo?.pid).toBe(1234);
      expect(result.processInfo?.isDevelopmentServer).toBe(true); // npm run start:dev pattern
    });

    it('should handle timeout during port check', async () => {
      const port = 3002;

      // Mock server that doesn't respond
      mockServer.listen.mockImplementation(() => {
        // Don't call callback - simulate hanging
        return mockServer;
      });

      mockServer.on.mockReturnValue(mockServer);

      const checkPromise = service.checkPortAvailability(port);

      // Fast-forward timeout
      jest.advanceTimersByTime(5000);

      const result: PortCheckResult = await checkPromise;

      expect(result.port).toBe(port);
      expect(result.available).toBe(false);
    });

    it('should handle errors gracefully', async () => {
      const port = 3003;

      // Mock net.createServer throwing an error
      mockNetCreateServer.mockImplementation(() => {
        throw new Error('Network error');
      });

      const result: PortCheckResult = await service.checkPortAvailability(port);

      expect(result.port).toBe(port);
      expect(result.available).toBe(false);
      expect(result.error).toBe('Network error');
    });
  });

  describe('findAvailablePort', () => {
    it('should return preferred port when available', async () => {
      const preferredPort = 3000;

      // Mock preferred port as available
      mockServer.listen.mockImplementation((port, callback) => {
        if (callback) callback();
        return mockServer;
      });
      mockServer.close.mockImplementation(callback => {
        if (callback) callback();
        return mockServer;
      });

      const result = await service.findAvailablePort(preferredPort);

      expect(result).toBe(preferredPort);
    });

    it('should find alternative port when preferred is unavailable', async () => {
      const preferredPort = 3000;

      let callCount = 0;
      mockServer.listen.mockImplementation((port, callback) => {
        callCount++;
        if (port === preferredPort) {
          // Preferred port is busy - don't call callback
          return mockServer;
        } else if (port === 3001) {
          // Alternative port is available
          if (callback) callback();
          return mockServer;
        }
        return mockServer;
      });

      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error' && callCount === 1) {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      mockServer.close.mockImplementation(callback => {
        if (callback) callback();
        return mockServer;
      });

      const result = await service.findAvailablePort(preferredPort);

      expect(result).toBe(3001);
    });

    it('should throw error when no ports available in range', async () => {
      const preferredPort = 3000;

      // Mock all ports as unavailable
      mockServer.listen.mockImplementation(() => mockServer);
      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      await expect(service.findAvailablePort(preferredPort)).rejects.toThrow(
        'No available port found in range',
      );
    });

    it('should use default port when no preferred port specified', async () => {
      // Mock default port as available
      mockServer.listen.mockImplementation((port, callback) => {
        expect(port).toBe(mockAppConfig.port);
        if (callback) callback();
        return mockServer;
      });
      mockServer.close.mockImplementation(callback => {
        if (callback) callback();
        return mockServer;
      });

      const result = await service.findAvailablePort();

      expect(result).toBe(mockAppConfig.port);
    });
  });

  describe('getProcessInfoForPort', () => {
    it('should return process info for occupied port on Unix systems', async () => {
      const port = 3000;

      // Mock platform as Unix
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true,
      });

      // Mock lsof and ps commands
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof') && command.includes(`-i :${port}`)) {
            callback?.(null, '1234', '');
          } else if (command.includes('ps -p 1234')) {
            callback?.(null, '1234 testuser node npm run start:dev', '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getProcessInfoForPort(port);

      expect(result).toBeDefined();
      expect(result?.pid).toBe(1234);
      expect(result?.name).toBe('node');
      expect(result?.command).toBe('npm run start:dev');
      expect(result?.user).toBe('testuser');
      expect(result?.isDevelopmentServer).toBe(true);
    });

    it('should return undefined when no process found', async () => {
      const port = 3000;

      // Mock lsof returning empty result
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof')) {
            callback?.(null, { stdout: '', stderr: '' } as any, '');
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getProcessInfoForPort(port);

      expect(result).toBeUndefined();
    });

    it('should handle command execution errors gracefully', async () => {
      const port = 3000;

      // Mock command error
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          callback?.(new Error('Command failed'), null as any, '');
          return { pid: 1234 } as any;
        },
      );

      const result = await service.getProcessInfoForPort(port);

      expect(result).toBeUndefined();
    });
  });

  describe('getConfig', () => {
    it('should return port management configuration', () => {
      const config = service.getConfig();

      expect(config).toEqual({
        defaultPort: mockAppConfig.port,
        portRange: {
          min: 3000,
          max: 3100,
        },
        maxPortAttempts: 20,
        checkTimeoutMs: 5000,
      });
    });
  });

  describe('development server detection', () => {
    it('should detect NestJS development server', async () => {
      const port = 3000;

      // Mock process with NestJS command
      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof')) {
            callback?.(null, { stdout: '5678', stderr: '' } as any, '');
          } else if (command.includes('ps -p 5678')) {
            callback?.(
              null,
              {
                stdout: '5678 user nest nest start --watch',
                stderr: '',
              } as any,
              '',
            );
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.checkPortAvailability(port);

      expect(result.processInfo?.isDevelopmentServer).toBe(true);
    });

    it('should detect npm development scripts', async () => {
      const port = 3001;

      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof')) {
            callback?.(null, { stdout: '9876', stderr: '' } as any, '');
          } else if (command.includes('ps -p 9876')) {
            callback?.(
              null,
              {
                stdout: '9876 user npm npm run dev',
                stderr: '',
              } as any,
              '',
            );
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.checkPortAvailability(port);

      expect(result.processInfo?.isDevelopmentServer).toBe(true);
    });

    it('should not detect non-development processes', async () => {
      const port = 3002;

      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (command.includes('lsof')) {
            callback?.(null, { stdout: '4321', stderr: '' } as any, '');
          } else if (command.includes('ps -p 4321')) {
            callback?.(
              null,
              {
                stdout: '4321 user nginx nginx -g daemon',
                stderr: '',
              } as any,
              '',
            );
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.checkPortAvailability(port);

      expect(result.processInfo?.isDevelopmentServer).toBe(false);
    });
  });

  describe('cross-platform compatibility', () => {
    it('should handle Windows platform', async () => {
      const port = 3000;

      // Mock platform as Windows
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });

      mockServer.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          setTimeout(() => callback(new Error('EADDRINUSE')), 0);
        }
        return mockServer;
      });

      // Mock Windows netstat command
      mockExec.mockImplementation(
        (command: string, options: any, callback?: any) => {
          if (typeof options === 'function') {
            callback = options;
            options = {};
          }
          if (
            command.includes('netstat') &&
            command.includes(`findstr :${port}`)
          ) {
            callback?.(
              null,
              {
                stdout: `  TCP    0.0.0.0:${port}          0.0.0.0:0              LISTENING       1234`,
                stderr: '',
              } as any,
              '',
            );
          }
          return { pid: 1234 } as any;
        },
      );

      const result = await service.checkPortAvailability(port);

      expect(result.available).toBe(false);
      expect(result.processInfo?.pid).toBe(1234);
    });
  });
});
