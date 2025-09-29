import { Injectable, Logger, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Configuration } from '@config';
import {
  type StartupCorrelationId,
  type ModuleHealthIndicator,
  type ModuleConfiguration,
  type StartupOptions,
  type StartupError,
  type ModuleRecoveryStrategy,
  ModuleLoadingStatus,
  StartupPhase,
  HealthStatus,
} from '@modules/health/interfaces';
import { StartupHealthService } from './startup-health.service';

/**
 * Module loading metadata for tracking
 */
interface ModuleLoadingContext {
  name: string;
  displayName: string;
  module: Type<any>;
  loadOrder: number;
  startTime?: number;
  endTime?: number;
  status: ModuleLoadingStatus;
  error?: Error;
  retryCount: number;
  dependencies: string[];
  timeout: number;
  criticalForStartup: boolean;
}

/**
 * Service for progressive module loading with error boundaries and timeout management
 *
 * Provides controlled loading of NestJS modules with detailed error tracking,
 * timeout handling, and recovery strategies to identify startup issues.
 */
@Injectable()
export class ModuleLoadingService {
  private readonly logger = new Logger(ModuleLoadingService.name);
  private readonly moduleContexts = new Map<string, ModuleLoadingContext>();
  private readonly loadedModules = new Set<string>();
  private readonly failedModules = new Set<string>();

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly startupHealthService: StartupHealthService,
  ) {}

  /**
   * Register a module for progressive loading
   *
   * @param name - Module name for tracking
   * @param displayName - Human-readable module name
   * @param module - NestJS module class
   * @param configuration - Module configuration options
   */
  registerModule(
    name: string,
    displayName: string,
    module: Type<any>,
    configuration: Partial<ModuleConfiguration> = {},
  ): void {
    const defaultConfig: ModuleConfiguration = {
      name,
      displayName,
      dependencies: [],
      loadOrder: 100,
      timeout: 30000, // 30 seconds default timeout
      retryCount: 3,
      criticalForStartup: true,
    };

    const finalConfig = { ...defaultConfig, ...configuration };

    this.moduleContexts.set(name, {
      name,
      displayName,
      module,
      loadOrder: finalConfig.loadOrder,
      status: ModuleLoadingStatus.PENDING,
      retryCount: 0,
      dependencies: finalConfig.dependencies.map(dep => dep.name),
      timeout: finalConfig.timeout,
      criticalForStartup: finalConfig.criticalForStartup,
    });

    this.logger.debug(
      `📦 Registered module: ${displayName} (order: ${finalConfig.loadOrder}, timeout: ${finalConfig.timeout}ms)`,
    );
  }

  /**
   * Load all registered modules in dependency order with error boundaries
   *
   * @param correlationId - Startup correlation ID for tracking
   * @param options - Startup options for configuration
   * @returns Array of module health indicators
   */
  async loadModulesProgressively(
    correlationId: StartupCorrelationId,
    options: Partial<StartupOptions> = {},
  ): Promise<ModuleHealthIndicator[]> {
    const startTime = Date.now();
    const defaultOptions: StartupOptions = {
      timeoutMs: 60000, // 1 minute total timeout
      retryAttempts: 3,
      progressiveLoading: true,
      failOnNonCriticalModules: false,
      enableDetailedLogging: true,
      healthCheckInterval: 5000,
      moduleConfigurations: [],
    };

    const finalOptions = { ...defaultOptions, ...options };
    const moduleResults: ModuleHealthIndicator[] = [];

    this.logger.log(
      `🔄 [${correlationId}] Starting progressive module loading (${this.moduleContexts.size} modules)`,
    );

    try {
      // Sort modules by load order and dependencies
      const sortedModules = this.sortModulesByDependencies();

      // Load modules sequentially with error boundaries
      for (const moduleContext of sortedModules) {
        const moduleResult = await this.loadSingleModule(
          moduleContext,
          correlationId,
          finalOptions,
        );

        moduleResults.push(moduleResult);

        // Check if we should continue based on the result
        if (moduleResult.status === HealthStatus.DOWN) {
          if (
            moduleContext.criticalForStartup ||
            finalOptions.failOnNonCriticalModules
          ) {
            this.logger.error(
              `💥 [${correlationId}] Critical module ${moduleContext.displayName} failed to load - stopping startup`,
            );
            break;
          } else {
            this.logger.warn(
              `⚠️ [${correlationId}] Non-critical module ${moduleContext.displayName} failed - continuing startup`,
            );
          }
        }

        // Check global timeout
        const elapsed = Date.now() - startTime;
        if (elapsed > finalOptions.timeoutMs) {
          this.logger.error(
            `⏰ [${correlationId}] Global startup timeout reached (${elapsed}ms) - stopping module loading`,
          );
          break;
        }
      }

      const totalDuration = Date.now() - startTime;
      const successCount = moduleResults.filter(
        r => r.status === HealthStatus.UP,
      ).length;
      const failureCount = moduleResults.filter(
        r => r.status === HealthStatus.DOWN,
      ).length;

      this.logger.log(
        `✅ [${correlationId}] Progressive module loading completed in ${totalDuration}ms (${successCount} success, ${failureCount} failed)`,
      );

      return moduleResults;
    } catch (error) {
      const totalDuration = Date.now() - startTime;
      this.logger.error(
        `💥 [${correlationId}] Progressive module loading failed after ${totalDuration}ms`,
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }

  /**
   * Load a single module with timeout and error boundary
   */
  private async loadSingleModule(
    moduleContext: ModuleLoadingContext,
    correlationId: StartupCorrelationId,
    options: StartupOptions,
  ): Promise<ModuleHealthIndicator> {
    const startTime = Date.now();
    moduleContext.startTime = startTime;
    moduleContext.status = ModuleLoadingStatus.LOADING;

    this.logger.log(
      `📦 [${correlationId}] Loading module: ${moduleContext.displayName}`,
    );

    let attempt = 0;
    let lastError: Error | undefined = undefined;

    while (attempt <= options.retryAttempts) {
      try {
        // Check if dependencies are loaded
        const unmetDependencies = this.checkDependencies(moduleContext);
        if (unmetDependencies.length > 0) {
          throw new Error(
            `Unmet dependencies: ${unmetDependencies.join(', ')}`,
          );
        }

        // Create timeout promise
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(
              new Error(
                `Module loading timeout after ${moduleContext.timeout}ms`,
              ),
            );
          }, moduleContext.timeout);
        });

        // Create module loading promise
        const loadingPromise = this.loadModuleWithHealthCheck(
          moduleContext,
          correlationId,
        );

        // Race between loading and timeout
        await Promise.race([loadingPromise, timeoutPromise]);

        // Success path
        moduleContext.status = ModuleLoadingStatus.LOADED;
        moduleContext.endTime = Date.now();
        this.loadedModules.add(moduleContext.name);

        const loadTime = moduleContext.endTime - startTime;
        this.logger.log(
          `✅ [${correlationId}] Module loaded successfully: ${moduleContext.displayName} (${loadTime}ms)`,
        );

        return {
          name: moduleContext.displayName,
          moduleName: moduleContext.name,
          status: HealthStatus.UP,
          loadingStatus: ModuleLoadingStatus.LOADED,
          dependencies: moduleContext.dependencies,
          loadTimeMs: loadTime,
          message: `Module loaded successfully`,
          responseTime: loadTime,
        };
      } catch (error) {
        attempt++;
        lastError = error instanceof Error ? error : new Error(String(error));
        moduleContext.retryCount = attempt;

        this.logger.warn(
          `⚠️ [${correlationId}] Module loading attempt ${attempt}/${options.retryAttempts + 1} failed for ${moduleContext.displayName}: ${lastError.message}`,
        );

        if (attempt <= options.retryAttempts) {
          // Calculate exponential backoff delay
          const retryDelay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
          this.logger.debug(
            `🔄 [${correlationId}] Retrying ${moduleContext.displayName} in ${retryDelay}ms`,
          );
          await this.delay(retryDelay);
        }
      }
    }

    // All attempts failed
    moduleContext.status = ModuleLoadingStatus.FAILED;
    moduleContext.endTime = Date.now();
    moduleContext.error = lastError;
    this.failedModules.add(moduleContext.name);

    const loadTime = moduleContext.endTime - startTime;
    this.logger.error(
      `❌ [${correlationId}] Module failed to load after ${attempt} attempts: ${moduleContext.displayName} (${loadTime}ms)`,
    );

    return {
      name: moduleContext.displayName,
      moduleName: moduleContext.name,
      status: HealthStatus.DOWN,
      loadingStatus: ModuleLoadingStatus.FAILED,
      dependencies: moduleContext.dependencies,
      loadTimeMs: loadTime,
      message: `Module failed to load after ${attempt} attempts`,
      responseTime: loadTime,
      error: {
        code: this.classifyModuleError(lastError?.message || 'Unknown error'),
        message: lastError?.message || 'Unknown error',
        stack: lastError?.stack,
        context: {
          attempts: attempt,
          timeout: moduleContext.timeout,
          dependencies: moduleContext.dependencies,
        },
      },
    };
  }

  /**
   * Simulate module loading with health check
   * In a real implementation, this would use NestJS module instantiation
   */
  private async loadModuleWithHealthCheck(
    moduleContext: ModuleLoadingContext,
    correlationId: StartupCorrelationId,
  ): Promise<void> {
    // Simulate module loading delay
    await this.delay(100 + Math.random() * 200);

    // Check if module provides health check
    if (this.isHealthCheckProvider(moduleContext.module)) {
      try {
        const healthIndicator =
          await moduleContext.module.prototype.getHealthIndicator();
        if (healthIndicator.status !== HealthStatus.UP) {
          throw new Error(
            `Module health check failed: ${healthIndicator.message}`,
          );
        }
      } catch (error) {
        throw new Error(
          `Module health check error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    this.logger.debug(
      `🏥 [${correlationId}] Module ${moduleContext.displayName} passed health check`,
    );
  }

  /**
   * Check if module implements StartupHealthCheckProvider
   */
  private isHealthCheckProvider(module: Type<any>): boolean {
    // In a real implementation, this would check if the module implements the interface
    return typeof module.prototype?.getHealthIndicator === 'function';
  }

  /**
   * Check if module dependencies are satisfied
   */
  private checkDependencies(moduleContext: ModuleLoadingContext): string[] {
    return moduleContext.dependencies.filter(
      dep => !this.loadedModules.has(dep),
    );
  }

  /**
   * Sort modules by dependencies and load order
   */
  private sortModulesByDependencies(): ModuleLoadingContext[] {
    const modules = Array.from(this.moduleContexts.values());
    const sorted: ModuleLoadingContext[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (module: ModuleLoadingContext): void => {
      if (visiting.has(module.name)) {
        throw new Error(
          `Circular dependency detected involving module: ${module.name}`,
        );
      }
      if (visited.has(module.name)) {
        return;
      }

      visiting.add(module.name);

      // Visit dependencies first
      for (const depName of module.dependencies) {
        const depModule = this.moduleContexts.get(depName);
        if (depModule) {
          visit(depModule);
        }
      }

      visiting.delete(module.name);
      visited.add(module.name);
      sorted.push(module);
    };

    // Sort by load order first, then apply dependency sorting
    const sortedByOrder = modules.sort((a, b) => a.loadOrder - b.loadOrder);

    for (const module of sortedByOrder) {
      if (!visited.has(module.name)) {
        visit(module);
      }
    }

    return sorted;
  }

  /**
   * Classify module loading error
   */
  private classifyModuleError(errorMessage: string): string {
    if (errorMessage.includes('timeout')) return 'MODULE_LOAD_TIMEOUT';
    if (errorMessage.includes('dependency')) return 'MODULE_DEPENDENCY_ERROR';
    if (errorMessage.includes('circular')) return 'MODULE_CIRCULAR_DEPENDENCY';
    if (errorMessage.includes('health check'))
      return 'MODULE_HEALTH_CHECK_FAILED';
    if (
      errorMessage.includes('not found') ||
      errorMessage.includes('cannot resolve')
    )
      return 'MODULE_NOT_FOUND';
    return 'MODULE_UNKNOWN_ERROR';
  }

  /**
   * Get current module loading status
   */
  getModuleLoadingStatus(): {
    total: number;
    loaded: number;
    failed: number;
    pending: number;
    modules: Record<string, ModuleLoadingStatus>;
  } {
    const modules: Record<string, ModuleLoadingStatus> = {};
    let pending = 0;

    for (const [name, context] of this.moduleContexts.entries()) {
      modules[name] = context.status;
      if (context.status === ModuleLoadingStatus.PENDING) {
        pending++;
      }
    }

    return {
      total: this.moduleContexts.size,
      loaded: this.loadedModules.size,
      failed: this.failedModules.size,
      pending,
      modules,
    };
  }

  /**
   * Get recovery strategies for failed modules
   */
  getRecoveryStrategies(
    correlationId: StartupCorrelationId,
  ): ModuleRecoveryStrategy[] {
    const strategies: ModuleRecoveryStrategy[] = [];

    for (const moduleName of this.failedModules) {
      const context = this.moduleContexts.get(moduleName);
      if (!context || !context.error) continue;

      const strategy: ModuleRecoveryStrategy = {
        moduleName: context.displayName,
        strategy: this.determineRecoveryStrategy(context),
        maxRetries: 3,
        retryDelay: 2000,
        recoverySuggestions: this.generateModuleRecoverySuggestions(context),
      };

      strategies.push(strategy);
    }

    return strategies;
  }

  /**
   * Determine appropriate recovery strategy for a failed module
   */
  private determineRecoveryStrategy(
    context: ModuleLoadingContext,
  ): 'retry' | 'skip' | 'fallback' | 'manual' {
    if (!context.error) return 'manual';

    const errorMessage = context.error.message.toLowerCase();

    if (
      errorMessage.includes('timeout') ||
      errorMessage.includes('connection')
    ) {
      return 'retry';
    }

    if (!context.criticalForStartup) {
      return 'skip';
    }

    if (errorMessage.includes('dependency')) {
      return 'manual';
    }

    return 'retry';
  }

  /**
   * Generate recovery suggestions for a failed module
   */
  private generateModuleRecoverySuggestions(
    context: ModuleLoadingContext,
  ): string[] {
    const suggestions: string[] = [];

    if (context.error?.message.includes('timeout')) {
      suggestions.push(`Increase timeout for ${context.displayName} module`);
      suggestions.push(
        'Check for blocking operations in module initialisation',
      );
    }

    if (context.error?.message.includes('dependency')) {
      suggestions.push(
        `Verify dependencies are correctly configured: ${context.dependencies.join(', ')}`,
      );
      suggestions.push('Check module import order and circular dependencies');
    }

    if (context.error?.message.includes('health check')) {
      suggestions.push(
        `Check ${context.displayName} module health check implementation`,
      );
      suggestions.push('Verify external dependencies are available');
    }

    suggestions.push(
      `Check ${context.displayName} module configuration and dependencies`,
    );
    suggestions.push('Review module logs for detailed error information');

    return suggestions;
  }

  /**
   * Reset module loading state for retry scenarios
   */
  resetModuleLoadingState(): void {
    this.loadedModules.clear();
    this.failedModules.clear();

    for (const context of this.moduleContexts.values()) {
      context.status = ModuleLoadingStatus.PENDING;
      context.retryCount = 0;
      context.startTime = undefined;
      context.endTime = undefined;
      context.error = undefined;
    }

    this.logger.debug('🔄 Module loading state reset for retry');
  }

  /**
   * Utility method for introducing delays
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
