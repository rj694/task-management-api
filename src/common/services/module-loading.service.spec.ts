import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';

import { ModuleLoadingService } from './module-loading.service';
import { StartupHealthService } from './startup-health.service';
import {
  ModuleLoadingStatus,
  HealthStatus,
  type StartupCorrelationId,
  type ModuleConfiguration,
  type StartupOptions,
} from '@modules/health/interfaces';

// Mock module classes for testing
class MockSuccessModule {
  static getHealthIndicator() {
    return Promise.resolve({
      status: HealthStatus.UP,
      message: 'Module is healthy',
    });
  }
}

class MockFailureModule {
  static getHealthIndicator() {
    return Promise.resolve({
      status: HealthStatus.DOWN,
      message: 'Module is unhealthy',
    });
  }
}

class MockTimeoutModule {
  static getHealthIndicator() {
    return new Promise(resolve => {
      setTimeout(() => {
        resolve({
          status: HealthStatus.UP,
          message: 'Module loaded after delay',
        });
      }, 2000); // 2 second delay
    });
  }
}

describe('ModuleLoadingService', () => {
  let service: ModuleLoadingService;
  let configService: jest.Mocked<ConfigService>;
  let startupHealthService: jest.Mocked<StartupHealthService>;

  const mockCorrelationId = 'startup-test123-abc' as StartupCorrelationId;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ModuleLoadingService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(),
          },
        },
        {
          provide: StartupHealthService,
          useValue: {
            generateCorrelationId: jest.fn(),
            createStartupError: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ModuleLoadingService>(ModuleLoadingService);
    configService = module.get(ConfigService);
    startupHealthService = module.get(StartupHealthService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    service.resetModuleLoadingState();
  });

  describe('registerModule', () => {
    it('should register a module with default configuration', () => {
      service.registerModule('TestModule', 'Test Module', MockSuccessModule);

      const status = service.getModuleLoadingStatus();
      expect(status.total).toBe(1);
      expect(status.modules['TestModule']).toBe(ModuleLoadingStatus.PENDING);
    });

    it('should register a module with custom configuration', () => {
      const config: Partial<ModuleConfiguration> = {
        loadOrder: 10,
        timeout: 5000,
        criticalForStartup: false,
        dependencies: [
          { name: 'CoreModule', type: 'internal', required: true },
        ],
      };

      service.registerModule(
        'TestModule',
        'Test Module',
        MockSuccessModule,
        config,
      );

      const status = service.getModuleLoadingStatus();
      expect(status.total).toBe(1);
      expect(status.modules['TestModule']).toBe(ModuleLoadingStatus.PENDING);
    });

    it('should register multiple modules', () => {
      service.registerModule('Module1', 'Module One', MockSuccessModule);
      service.registerModule('Module2', 'Module Two', MockSuccessModule);
      service.registerModule('Module3', 'Module Three', MockSuccessModule);

      const status = service.getModuleLoadingStatus();
      expect(status.total).toBe(3);
      expect(status.pending).toBe(3);
    });
  });

  describe('loadModulesProgressively', () => {
    it('should load a single module successfully', async () => {
      service.registerModule('TestModule', 'Test Module', MockSuccessModule);

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        moduleName: 'TestModule',
        status: HealthStatus.UP,
        loadingStatus: ModuleLoadingStatus.LOADED,
      });

      const status = service.getModuleLoadingStatus();
      expect(status.loaded).toBe(1);
      expect(status.failed).toBe(0);
    });

    it('should load multiple modules in order', async () => {
      service.registerModule('Module1', 'Module One', MockSuccessModule, {
        loadOrder: 1,
      });
      service.registerModule('Module2', 'Module Two', MockSuccessModule, {
        loadOrder: 2,
      });
      service.registerModule('Module3', 'Module Three', MockSuccessModule, {
        loadOrder: 3,
      });

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(3);
      expect(results[0]!.moduleName).toBe('Module1');
      expect(results[1]!.moduleName).toBe('Module2');
      expect(results[2]!.moduleName).toBe('Module3');

      const status = service.getModuleLoadingStatus();
      expect(status.loaded).toBe(3);
    });

    it('should handle module loading failure', async () => {
      service.registerModule(
        'SuccessModule',
        'Success Module',
        MockSuccessModule,
      );
      service.registerModule(
        'FailureModule',
        'Failure Module',
        MockFailureModule,
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(2);
      expect(results[0]!.status).toBe(HealthStatus.UP);
      expect(results[1]!.status).toBe(HealthStatus.DOWN);
      expect(results[1]!.error).toBeDefined();

      const status = service.getModuleLoadingStatus();
      expect(status.loaded).toBe(1);
      expect(status.failed).toBe(1);
    });

    it('should handle module timeout', async () => {
      service.registerModule(
        'TimeoutModule',
        'Timeout Module',
        MockTimeoutModule,
        {
          timeout: 1000, // 1 second timeout
        },
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(1);
      expect(results[0]!.status).toBe(HealthStatus.DOWN);
      expect(results[0]!.error?.message).toContain('timeout');

      const status = service.getModuleLoadingStatus();
      expect(status.failed).toBe(1);
    });

    it('should retry failed modules', async () => {
      const options: Partial<StartupOptions> = {
        retryAttempts: 2,
      };

      service.registerModule(
        'FailureModule',
        'Failure Module',
        MockFailureModule,
      );

      const results = await service.loadModulesProgressively(
        mockCorrelationId,
        options,
      );

      expect(results).toHaveLength(1);
      expect(results[0]!.status).toBe(HealthStatus.DOWN);
      expect(results[0]!.error?.context?.attempts).toBe(3); // Initial attempt + 2 retries
    });

    it('should handle global timeout', async () => {
      const options: Partial<StartupOptions> = {
        timeoutMs: 500, // 500ms global timeout
      };

      service.registerModule('Module1', 'Module One', MockTimeoutModule);
      service.registerModule('Module2', 'Module Two', MockTimeoutModule);

      const results = await service.loadModulesProgressively(
        mockCorrelationId,
        options,
      );

      // Should not load all modules due to global timeout
      expect(results.length).toBeLessThan(2);
    });

    it('should continue loading non-critical modules after failure', async () => {
      const options: Partial<StartupOptions> = {
        failOnNonCriticalModules: false,
      };

      service.registerModule(
        'CriticalModule',
        'Critical Module',
        MockFailureModule,
        {
          criticalForStartup: true,
        },
      );

      const results = await service.loadModulesProgressively(
        mockCorrelationId,
        options,
      );

      expect(results).toHaveLength(1);
      expect(results[0]!.status).toBe(HealthStatus.DOWN);
      // Should stop because critical module failed
    });
  });

  describe('dependency management', () => {
    it('should load modules in dependency order', async () => {
      service.registerModule('CoreModule', 'Core Module', MockSuccessModule, {
        loadOrder: 1,
        dependencies: [],
      });

      service.registerModule(
        'DependentModule',
        'Dependent Module',
        MockSuccessModule,
        {
          loadOrder: 2,
          dependencies: [
            { name: 'CoreModule', type: 'internal', required: true },
          ],
        },
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(2);
      expect(results[0]!.moduleName).toBe('CoreModule');
      expect(results[1]!.moduleName).toBe('DependentModule');
    });

    it('should detect circular dependencies', async () => {
      service.registerModule('ModuleA', 'Module A', MockSuccessModule, {
        dependencies: [{ name: 'ModuleB', type: 'internal', required: true }],
      });

      service.registerModule('ModuleB', 'Module B', MockSuccessModule, {
        dependencies: [{ name: 'ModuleA', type: 'internal', required: true }],
      });

      await expect(
        service.loadModulesProgressively(mockCorrelationId),
      ).rejects.toThrow('Circular dependency detected');
    });

    it('should fail module with unmet dependencies', async () => {
      service.registerModule(
        'DependentModule',
        'Dependent Module',
        MockSuccessModule,
        {
          dependencies: [
            { name: 'MissingModule', type: 'internal', required: true },
          ],
        },
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results).toHaveLength(1);
      expect(results[0]!.status).toBe(HealthStatus.DOWN);
      expect(results[0]!.error?.message).toContain('Unmet dependencies');
    });
  });

  describe('getModuleLoadingStatus', () => {
    it('should return correct status for no modules', () => {
      const status = service.getModuleLoadingStatus();

      expect(status).toEqual({
        total: 0,
        loaded: 0,
        failed: 0,
        pending: 0,
        modules: {},
      });
    });

    it('should return correct status during loading', async () => {
      service.registerModule('Module1', 'Module One', MockSuccessModule);
      service.registerModule('Module2', 'Module Two', MockFailureModule);

      await service.loadModulesProgressively(mockCorrelationId);

      const status = service.getModuleLoadingStatus();
      expect(status.total).toBe(2);
      expect(status.loaded).toBe(1);
      expect(status.failed).toBe(1);
      expect(status.pending).toBe(0);
    });
  });

  describe('getRecoveryStrategies', () => {
    it('should generate recovery strategies for failed modules', async () => {
      service.registerModule(
        'FailureModule',
        'Failure Module',
        MockFailureModule,
      );

      await service.loadModulesProgressively(mockCorrelationId);

      const strategies = service.getRecoveryStrategies(mockCorrelationId);

      expect(strategies).toHaveLength(1);
      expect(strategies[0]).toMatchObject({
        moduleName: 'Failure Module',
        strategy: expect.any(String),
        recoverySuggestions: expect.any(Array),
      });
    });

    it('should recommend retry for timeout errors', async () => {
      service.registerModule(
        'TimeoutModule',
        'Timeout Module',
        MockTimeoutModule,
        {
          timeout: 100,
        },
      );

      await service.loadModulesProgressively(mockCorrelationId);

      const strategies = service.getRecoveryStrategies(mockCorrelationId);

      expect(strategies[0]!.strategy).toBe('retry');
      expect(strategies[0]!.recoverySuggestions).toContain(
        expect.stringMatching(/timeout/i),
      );
    });

    it('should recommend skip for non-critical modules', async () => {
      service.registerModule(
        'NonCriticalModule',
        'Non Critical Module',
        MockFailureModule,
        {
          criticalForStartup: false,
        },
      );

      await service.loadModulesProgressively(mockCorrelationId);

      const strategies = service.getRecoveryStrategies(mockCorrelationId);

      expect(strategies[0]!.strategy).toBe('skip');
    });
  });

  describe('resetModuleLoadingState', () => {
    it('should reset module loading state', async () => {
      service.registerModule('TestModule', 'Test Module', MockSuccessModule);

      await service.loadModulesProgressively(mockCorrelationId);

      let status = service.getModuleLoadingStatus();
      expect(status.loaded).toBe(1);

      service.resetModuleLoadingState();

      status = service.getModuleLoadingStatus();
      expect(status.loaded).toBe(0);
      expect(status.failed).toBe(0);
      expect(status.pending).toBe(1);
    });
  });

  describe('error classification', () => {
    it('should classify timeout errors correctly', async () => {
      service.registerModule(
        'TimeoutModule',
        'Timeout Module',
        MockTimeoutModule,
        {
          timeout: 100,
        },
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results[0]!.error?.code).toBe('MODULE_LOAD_TIMEOUT');
    });

    it('should classify dependency errors correctly', async () => {
      service.registerModule(
        'DependentModule',
        'Dependent Module',
        MockSuccessModule,
        {
          dependencies: [
            { name: 'MissingModule', type: 'internal', required: true },
          ],
        },
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results[0]!.error?.code).toBe('MODULE_DEPENDENCY_ERROR');
    });

    it('should classify health check errors correctly', async () => {
      service.registerModule(
        'FailureModule',
        'Failure Module',
        MockFailureModule,
      );

      const results = await service.loadModulesProgressively(mockCorrelationId);

      expect(results[0]!.error?.code).toBe('MODULE_HEALTH_CHECK_FAILED');
    });
  });
});
