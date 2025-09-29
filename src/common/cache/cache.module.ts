import { Module, Global } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CacheWarmingService } from './cache-warming.service';
import { CacheWarmingController } from './cache-warming.controller';
import { SharedModule } from '@common/shared/shared.module';

/**
 * Global cache management module
 *
 * Provides cache warming services and scheduled jobs
 * for optimising application performance.
 */
@Global()
@Module({
  imports: [
    ScheduleModule.forRoot(), // Enable scheduled jobs
    SharedModule, // For PrismaService and ConfigService
  ],
  providers: [CacheWarmingService],
  controllers: [CacheWarmingController],
  exports: [CacheWarmingService],
})
export class CacheModule {}
