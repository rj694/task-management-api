import { Module, Global } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { DomainEventsService } from './services/domain-events.service';

/**
 * Events module providing decoupled communication between modules
 *
 * This module uses the event-driven architecture pattern to allow
 * modules to communicate without direct dependencies, helping to
 * resolve circular dependency issues.
 */
@Global()
@Module({
  imports: [
    EventEmitterModule.forRoot({
      // Set this to `true` to use wildcards
      wildcard: false,
      // The delimiter used to segment namespaces
      delimiter: '.',
      // Set this to `true` if you want to emit the newListener event
      newListener: false,
      // Set this to `true` if you want to emit the removeListener event
      removeListener: false,
      // The maximum amount of listeners that can be assigned to an event
      maxListeners: 10,
      // Show event name in memory leak message when more than maximum amount of listeners are assigned
      verboseMemoryLeak: false,
      // Disable throwing uncaughtException if an error event is emitted and it has no listeners
      ignoreErrors: false,
    }),
  ],
  providers: [DomainEventsService],
  exports: [DomainEventsService, EventEmitterModule],
})
export class EventsModule {}
