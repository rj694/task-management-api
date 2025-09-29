import {
  Controller,
  Post,
  Get,
  HttpCode,
  HttpStatus,
  UseGuards,
  Query,
  ParseBoolPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@modules/auth/guards';
import {
  CacheWarmingService,
  CacheWarmingStats,
} from './cache-warming.service';

/**
 * DTO for cache warming statistics response
 */
export class CacheWarmingStatsResponseDto {
  strategy!: string;
  startTime!: Date;
  endTime!: Date;
  duration!: number;
  itemsWarmed!: number;
  errors!: number;
  success!: boolean;
}

/**
 * DTO for cache warming summary response
 */
export class CacheWarmingSummaryDto {
  totalStrategies!: number;
  activeStrategies!: number;
  lastWarming!: Date | null;
  totalItemsWarmed!: number;
  totalErrors!: number;
  averageDuration!: number;
  recentStats!: CacheWarmingStatsResponseDto[];
}

/**
 * Controller for cache warming management
 *
 * Provides endpoints for monitoring and manually triggering
 * cache warming operations. Requires authentication.
 */
@ApiTags('Cache Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('cache')
export class CacheWarmingController {
  constructor(private readonly cacheWarmingService: CacheWarmingService) {}

  /**
   * Manually trigger cache warming for all strategies
   */
  @Post('warm')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Trigger cache warming',
    description: 'Manually trigger cache warming for all enabled strategies',
  })
  @ApiResponse({
    status: 202,
    description: 'Cache warming triggered successfully',
    type: [CacheWarmingStatsResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorised',
  })
  @ApiResponse({
    status: 500,
    description: 'Internal server error',
  })
  async triggerCacheWarming(): Promise<CacheWarmingStatsResponseDto[]> {
    const stats = await this.cacheWarmingService.warmAllCaches();
    return stats.map(stat => this.mapStatsToResponse(stat));
  }

  /**
   * Trigger cache warming for projects only
   */
  @Post('warm/projects')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Warm project caches',
    description: 'Manually trigger cache warming for project data',
  })
  @ApiResponse({
    status: 202,
    description: 'Project cache warming triggered',
  })
  async warmProjectCaches(): Promise<{ message: string }> {
    await this.cacheWarmingService.warmProjectCaches();
    return { message: 'Project cache warming triggered' };
  }

  /**
   * Trigger cache warming for recent tasks only
   */
  @Post('warm/tasks')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Warm task caches',
    description: 'Manually trigger cache warming for recent task data',
  })
  @ApiResponse({
    status: 202,
    description: 'Task cache warming triggered',
  })
  async warmTaskCaches(): Promise<{ message: string }> {
    await this.cacheWarmingService.warmRecentTaskCaches();
    return { message: 'Task cache warming triggered' };
  }

  /**
   * Trigger cache warming for active users only
   */
  @Post('warm/users')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Warm user caches',
    description: 'Manually trigger cache warming for active user data',
  })
  @ApiResponse({
    status: 202,
    description: 'User cache warming triggered',
  })
  async warmUserCaches(): Promise<{ message: string }> {
    await this.cacheWarmingService.warmActiveUserCaches();
    return { message: 'User cache warming triggered' };
  }

  /**
   * Trigger cache warming for popular tags only
   */
  @Post('warm/tags')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Warm tag caches',
    description: 'Manually trigger cache warming for popular tag data',
  })
  @ApiResponse({
    status: 202,
    description: 'Tag cache warming triggered',
  })
  async warmTagCaches(): Promise<{ message: string }> {
    await this.cacheWarmingService.warmPopularTagCaches();
    return { message: 'Tag cache warming triggered' };
  }

  /**
   * Get cache warming statistics
   */
  @Get('stats')
  @ApiOperation({
    summary: 'Get cache warming statistics',
    description: 'Retrieve statistics and history of cache warming operations',
  })
  @ApiQuery({
    name: 'includeHistory',
    required: false,
    description: 'Include historical statistics for all strategies',
    type: Boolean,
  })
  @ApiResponse({
    status: 200,
    description: 'Cache warming statistics retrieved successfully',
    type: CacheWarmingSummaryDto,
  })
  async getCacheWarmingStats(
    @Query('includeHistory', new DefaultValuePipe(false), ParseBoolPipe)
    includeHistory: boolean,
  ): Promise<CacheWarmingSummaryDto> {
    const allStats = this.cacheWarmingService.getWarmingStats();

    const strategies = [
      'projects',
      'recentTasks',
      'activeUsers',
      'popularTags',
    ];
    const recentStats: CacheWarmingStatsResponseDto[] = [];
    let totalItemsWarmed = 0;
    let totalErrors = 0;
    let totalDuration = 0;
    let lastWarming: Date | null = null;
    let activeStrategies = 0;

    for (const strategy of strategies) {
      const strategyStats = allStats.get(strategy) || [];
      if (strategyStats.length > 0) {
        activeStrategies++;

        const recent = includeHistory
          ? strategyStats.slice(-10) // Last 10 entries if history requested
          : [strategyStats[strategyStats.length - 1]]; // Just the most recent

        recentStats.push(
          ...recent
            .filter((stats): stats is CacheWarmingStats => stats !== undefined)
            .map(stats => this.mapStatsToResponse(stats)),
        );

        // Calculate totals from recent stats
        for (const stat of recent) {
          if (stat) {
            totalItemsWarmed += stat.itemsWarmed;
            totalErrors += stat.errors;
            totalDuration += stat.duration;

            if (!lastWarming || stat.endTime > lastWarming) {
              lastWarming = stat.endTime;
            }
          }
        }
      }
    }

    const averageDuration =
      recentStats.length > 0
        ? Math.round(totalDuration / recentStats.length)
        : 0;

    return {
      totalStrategies: strategies.length,
      activeStrategies,
      lastWarming,
      totalItemsWarmed,
      totalErrors,
      averageDuration,
      recentStats,
    };
  }

  /**
   * Get statistics for a specific cache warming strategy
   */
  @Get('stats/:strategy')
  @ApiOperation({
    summary: 'Get strategy statistics',
    description: 'Get cache warming statistics for a specific strategy',
  })
  @ApiResponse({
    status: 200,
    description: 'Strategy statistics retrieved successfully',
    type: [CacheWarmingStatsResponseDto],
  })
  @ApiResponse({
    status: 404,
    description: 'Strategy not found',
  })
  async getStrategyStats(
    @Query('strategy') strategy: string,
  ): Promise<CacheWarmingStatsResponseDto[]> {
    const stats =
      this.cacheWarmingService.getWarmingStats().get(strategy) || [];
    return stats.map(stat => this.mapStatsToResponse(stat));
  }

  /**
   * Clean up old cache warming statistics
   */
  @Post('cleanup')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Clean up old statistics',
    description: 'Remove old cache warming statistics to free memory',
  })
  @ApiResponse({
    status: 204,
    description: 'Statistics cleaned up successfully',
  })
  async cleanupStats(): Promise<void> {
    this.cacheWarmingService.cleanupOldStats();
  }

  /**
   * Get cache warming health status
   */
  @Get('health')
  @ApiOperation({
    summary: 'Cache warming health check',
    description: 'Check the health status of cache warming operations',
  })
  @ApiResponse({
    status: 200,
    description: 'Cache warming health status',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['healthy', 'degraded', 'unhealthy'] },
        lastSuccessfulWarming: { type: 'string', format: 'date-time' },
        failedStrategies: { type: 'array', items: { type: 'string' } },
        message: { type: 'string' },
      },
    },
  })
  async getCacheWarmingHealth(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    lastSuccessfulWarming: Date | null;
    failedStrategies: string[];
    message: string;
  }> {
    const allStats = this.cacheWarmingService.getWarmingStats();
    const strategies = [
      'projects',
      'recentTasks',
      'activeUsers',
      'popularTags',
    ];

    let lastSuccessfulWarming: Date | null = null;
    const failedStrategies: string[] = [];
    let healthyStrategies = 0;

    for (const strategy of strategies) {
      const recentStat = this.cacheWarmingService.getRecentStats(strategy);

      if (recentStat) {
        if (recentStat.success) {
          healthyStrategies++;
          if (
            !lastSuccessfulWarming ||
            recentStat.endTime > lastSuccessfulWarming
          ) {
            lastSuccessfulWarming = recentStat.endTime;
          }
        } else {
          failedStrategies.push(strategy);
        }
      }
    }

    let status: 'healthy' | 'degraded' | 'unhealthy';
    let message: string;

    if (healthyStrategies === strategies.length) {
      status = 'healthy';
      message = 'All cache warming strategies are operating normally';
    } else if (healthyStrategies > 0) {
      status = 'degraded';
      message = `${failedStrategies.length} of ${strategies.length} strategies have failures`;
    } else {
      status = 'unhealthy';
      message = 'All cache warming strategies are experiencing issues';
    }

    return {
      status,
      lastSuccessfulWarming,
      failedStrategies,
      message,
    };
  }

  /**
   * Map internal stats to response DTO
   */
  private mapStatsToResponse(
    stats: CacheWarmingStats,
  ): CacheWarmingStatsResponseDto {
    return {
      strategy: stats.strategy,
      startTime: stats.startTime,
      endTime: stats.endTime,
      duration: stats.duration,
      itemsWarmed: stats.itemsWarmed,
      errors: stats.errors,
      success: stats.success,
    };
  }
}
