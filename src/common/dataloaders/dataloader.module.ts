import { Module, Global } from '@nestjs/common';
import { DatabaseModule } from '@database';
import {
  UserDataLoader,
  ProjectDataLoader,
  TaskDataLoader,
  ProjectMembershipDataLoader,
} from './index';

/**
 * DataLoader Module
 *
 * Provides request-scoped DataLoader services for optimised batch loading.
 * All DataLoaders are request-scoped to ensure proper isolation between requests.
 *
 * This module is marked as @Global to make DataLoaders available throughout
 * the application without explicit imports.
 *
 * Features:
 * - Automatic batching of database queries
 * - Per-request caching
 * - N+1 query prevention
 * - Performance optimisation for list operations
 */
@Global()
@Module({
  imports: [DatabaseModule],
  providers: [
    UserDataLoader,
    ProjectDataLoader,
    TaskDataLoader,
    ProjectMembershipDataLoader,
  ],
  exports: [
    UserDataLoader,
    ProjectDataLoader,
    TaskDataLoader,
    ProjectMembershipDataLoader,
  ],
})
export class DataLoaderModule {}
