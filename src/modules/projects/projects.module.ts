import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

import { DatabaseModule } from '@database';
import { SharedModule } from '../../common/shared';
import { EventsModule } from '../../common/events';
import { NotificationsModule } from '../notifications';
import { QueuesModule } from '../queues';
import { QUEUE_NAMES } from '../queues/constants/queue.constants';

import { ProjectsService } from './services';
import { ProjectsController } from './controllers';
import {
  ProjectOwnershipGuard,
  ProjectMembershipGuard,
  ProjectRoleGuard,
} from './guards';

/**
 * Projects module providing comprehensive project management functionality
 *
 * Features:
 * - Complete CRUD operations for projects
 * - Role-based authorization (owner, member, admin)
 * - Project membership management foundation
 * - Activity logging integration
 * - Soft delete (archive/unarchive) support
 * - RESTful API endpoints with Swagger documentation
 */
@Module({
  imports: [
    DatabaseModule, // For Prisma client access
    SharedModule, // For shared services without circular dependencies
    EventsModule, // For event-driven communication
    NotificationsModule, // For WebSocket event emission
    forwardRef(() => QueuesModule), // For background job services (QueueService) - using forwardRef to resolve circular dependency
    // Register the specific queue needed by ProjectsController
    BullModule.registerQueue({
      name: QUEUE_NAMES.EXPORT,
    }),
  ],
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    // Provide interface binding for dependency inversion
    {
      provide: 'IProjectAccessService',
      useExisting: ProjectsService,
    },
    ProjectOwnershipGuard,
    ProjectMembershipGuard,
    ProjectRoleGuard,
  ],
  exports: [
    ProjectsService,
    // Export interface binding for use in other modules
    'IProjectAccessService',
    ProjectOwnershipGuard,
    ProjectMembershipGuard,
    ProjectRoleGuard,
  ],
})
export class ProjectsModule {}
