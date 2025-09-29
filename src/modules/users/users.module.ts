import { Module } from '@nestjs/common';

import { DatabaseModule } from '@database';
import { CommonModule } from '@common';
import { ActivityLoggingService } from '@common/services';

import { UsersService, AvatarService } from './services';
import { UsersController } from './controllers';

/**
 * Users module providing comprehensive user profile management functionality
 *
 * Features:
 * - User profile retrieval and management
 * - Profile updates with validation and conflict prevention
 * - Secure password change with current password verification
 * - User search with cursor-based pagination
 * - Soft account deletion to preserve data integrity
 * - Activity logging integration for audit trails
 * - RESTful API endpoints with comprehensive Swagger documentation
 */
@Module({
  imports: [
    DatabaseModule, // For Prisma client access
    CommonModule, // For file upload services
  ],
  controllers: [UsersController],
  providers: [UsersService, AvatarService, ActivityLoggingService],
  exports: [
    UsersService, // Export service for potential use in other modules
  ],
})
export class UsersModule {}
