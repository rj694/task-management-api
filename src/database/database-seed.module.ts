import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.module';
import { DatabaseSeedService } from '../common/services/database-seed.service';

/**
 * Dedicated module for database seeding operations
 *
 * This module isolates the DatabaseSeedService and its dependencies
 * to break the circular dependency issue with SharedModule.
 *
 * Dependency Chain:
 * - DatabaseSeedModule imports DatabaseModule
 * - DatabaseModule provides PrismaService
 * - DatabaseSeedService depends on PrismaService
 * - No circular dependency as DatabaseSeedModule is independent of SharedModule
 *
 * Usage:
 * - Import this module in main.ts for bootstrap seeding operations
 * - Import in feature modules that need seeding capabilities
 * - Keeps seeding logic separate from core shared services
 */
@Module({
  imports: [DatabaseModule],
  providers: [DatabaseSeedService],
  exports: [DatabaseSeedService],
})
export class DatabaseSeedModule {}
