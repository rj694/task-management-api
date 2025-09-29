import { Module, Global } from '@nestjs/common';
import { SharedModule } from './shared';
import { CacheInterceptor } from './interceptors/cache.interceptor';
import { ChangeTrackingInterceptor } from './interceptors/change-tracking.interceptor';

/**
 * Common module providing interceptors and utilities
 *
 * This module is marked as @Global to make its exports available
 * throughout the application without explicit imports. Core services
 * are now provided by SharedModule to avoid circular dependencies.
 */
@Global()
@Module({
  imports: [
    SharedModule, // Import core services without circular dependencies
  ],
  providers: [
    // Only include interceptors that don't create circular dependencies
    CacheInterceptor,
    ChangeTrackingInterceptor,
  ],
  exports: [
    // Re-export SharedModule services for backwards compatibility
    SharedModule,
    // Export interceptors
    CacheInterceptor,
    ChangeTrackingInterceptor,
  ],
})
export class CommonModule {}
