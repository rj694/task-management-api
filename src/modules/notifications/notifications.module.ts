import { Module, forwardRef } from '@nestjs/common';

import { DatabaseModule } from '@database';
import { SharedModule } from '../../common/shared';
import { EventsModule } from '../../common/events';
import { AuthModule } from '../auth';
import { WEBSOCKET_TASK_EMITTER } from '@common/interfaces/websocket-events.interface';

import { NotificationsGateway } from './gateways';
import {
  WebSocketEventService,
  TypedWebSocketEmitterService,
  TransactionalWebSocketEmitterService,
} from './services';
import { PresenceService } from './services/presence.service';
import { WebSocketJwtGuard } from './guards';

/**
 * Notifications Module
 *
 * Provides real-time WebSocket functionality for task management collaboration.
 * Includes WebSocket gateway, event services, presence management, and authentication guards.
 *
 * Features:
 * - WebSocket gateway with Socket.io
 * - JWT-based WebSocket authentication
 * - Room-based event broadcasting
 * - Type-safe event emission
 * - Project and user activity tracking
 * - Real-time task and project updates
 * - User presence management (online/offline status)
 * - Typing indicators for collaborative editing
 * - Task viewing indicators
 * - Heartbeat-based presence timeout handling
 * - Redis-based presence data storage
 */
@Module({
  imports: [
    DatabaseModule, // For Prisma client access
    SharedModule, // For shared services without circular dependencies
    EventsModule, // For event-driven communication
    forwardRef(() => AuthModule), // For JWT authentication services (JwtService) - using forwardRef to resolve circular dependency
  ],
  providers: [
    // Gateway
    NotificationsGateway,

    // Services
    WebSocketEventService,
    TypedWebSocketEmitterService,
    TransactionalWebSocketEmitterService,
    PresenceService,

    // Interface binding for dependency injection
    {
      provide: WEBSOCKET_TASK_EMITTER,
      useExisting: TypedWebSocketEmitterService,
    },

    // Guards
    WebSocketJwtGuard,
  ],
  exports: [
    // Export services for use in other modules
    WebSocketEventService,
    TypedWebSocketEmitterService,
    TransactionalWebSocketEmitterService,
    PresenceService,

    // Export interface binding for dependency injection
    WEBSOCKET_TASK_EMITTER,

    // Export guard for potential reuse
    WebSocketJwtGuard,
  ],
})
export class NotificationsModule {}
