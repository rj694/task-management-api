import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import {
  TasksController,
  RecurringTasksController,
  TaskTemplatesController,
  BatchTasksController,
} from './controllers';
import {
  TasksService,
  TaskQueryBuilderService,
  RecurringTasksService,
  TaskTemplatesService,
  TaskAttachmentsService,
  TaskDependenciesService,
  ResponseTransformationService,
} from './services';
import { DatabaseModule } from '@database';
import { SharedModule } from '../../common/shared';
import { EventsModule } from '../../common/events';
import { NotificationsModule } from '../notifications';
import { ProjectsModule } from '../projects';
import { QueuesModule } from '../queues';
import { QUEUE_NAMES } from '../queues/constants/queue.constants';

@Module({
  imports: [
    DatabaseModule,
    SharedModule, // Use SharedModule instead of CommonModule
    EventsModule, // For event-driven communication
    NotificationsModule, // For IWebSocketTaskEmitter interface - no circular dependency with interface pattern
    ProjectsModule,
    forwardRef(() => QueuesModule), // For background job services (QueueService) - using forwardRef to resolve circular dependency
    // Register the specific queue needed by TasksController
    BullModule.registerQueue({
      name: QUEUE_NAMES.EXPORT,
    }),
  ],
  controllers: [
    TasksController,
    RecurringTasksController,
    TaskTemplatesController,
    BatchTasksController,
  ],
  providers: [
    TasksService,
    TaskQueryBuilderService,
    RecurringTasksService,
    // Provide interface binding for RecurringTasksService
    {
      provide: 'IRecurringTaskService',
      useExisting: RecurringTasksService,
    },
    TaskTemplatesService,
    TaskAttachmentsService,
    TaskDependenciesService,
    ResponseTransformationService,
  ],
  exports: [
    TasksService,
    RecurringTasksService,
    // Export interface binding for use in other modules
    'IRecurringTaskService',
    TaskTemplatesService,
    TaskAttachmentsService,
    TaskDependenciesService,
  ],
})
export class TasksModule {}
