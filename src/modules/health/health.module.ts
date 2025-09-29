import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { DatabaseModule } from '@database';
import { SharedModule } from '../../common/shared';
import { QUEUE_NAMES } from '../queues/constants/queue.constants';

import { HealthController } from './controllers/health.controller';
import { HealthService, MetricsService } from './services';

/**
 * Health module providing monitoring and health check functionality
 *
 * Features:
 * - Basic and detailed health checks
 * - Kubernetes liveness/readiness probes
 * - Component status monitoring (Database, Redis, Queues)
 * - Resource usage tracking (Memory, CPU)
 * - Performance metrics collection and analysis
 * - Response time tracking and percentiles
 * - Historical metrics storage and trending
 * - Protected diagnostic endpoints
 */
@Module({
  imports: [
    DatabaseModule,
    SharedModule, // Direct import without circular dependency
    // Register all queues for health monitoring and metrics collection
    BullModule.registerQueue(
      { name: QUEUE_NAMES.NOTIFICATIONS },
      { name: QUEUE_NAMES.RECURRING_TASKS },
      { name: QUEUE_NAMES.ACTIVITY_CLEANUP },
      { name: QUEUE_NAMES.PROJECT_STATISTICS },
    ),
  ],
  controllers: [HealthController],
  providers: [HealthService, MetricsService],
  exports: [HealthService, MetricsService],
})
export class HealthModule {}
