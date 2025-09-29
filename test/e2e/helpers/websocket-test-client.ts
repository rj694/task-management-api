import { io, type Socket as SocketIOClient } from 'socket.io-client';
import type { E2ETestUser } from './e2e-test-setup';
import type {
  WebSocketEventType,
  WebSocketEventMap,
  UserTypingStartEvent,
  UserTypingStopEvent,
  UUID,
  TypingLocation,
} from '../../../src/modules/notifications/interfaces/events.interface';
import { createUUID } from '../../../src/modules/notifications/interfaces/events.interface';
import {
  createEventValidator,
  safeExtractEventType,
} from '../../utils/type-guards.util';

/**
 * Response interface for WebSocket room operations
 */
interface WebSocketResponse {
  readonly success: boolean;
  readonly error?: string;
}

/**
 * Enhanced event data structure for received WebSocket events with type safety
 */
interface ReceivedEvent<T extends WebSocketEventType = WebSocketEventType> {
  readonly event: T;
  readonly data: WebSocketEventMap[T];
  readonly timestamp: number;
  readonly validated: boolean;
}

/**
 * Untyped received event for backward compatibility
 */
interface UntypedReceivedEvent {
  readonly event: string;
  readonly data: unknown;
  readonly timestamp: number;
  readonly validated: false;
}

/**
 * Enhanced WebSocket test client utilities for E2E testing
 *
 * Provides a managed WebSocket client with authentication,
 * type-safe event handling, and cleanup for testing real-time features.
 * Enhanced with branded types and comprehensive event validation.
 */
export class WebSocketTestClient {
  private client: SocketIOClient | null = null;
  private readonly baseUrl: string;
  private readonly user: E2ETestUser;
  private readonly receivedEvents: (ReceivedEvent | UntypedReceivedEvent)[] =
    [];
  private readonly eventListeners: Map<string, (data: unknown) => void> =
    new Map();
  private readonly eventValidators: Map<
    WebSocketEventType,
    (payload: unknown) => any
  > = new Map();
  private currentProjectId: UUID | null = null;

  constructor(baseUrl: string, user: E2ETestUser) {
    this.baseUrl = baseUrl;
    this.user = user;
    this.initializeEventValidators();
  }

  /**
   * Initialise event validators for type-safe event handling
   */
  private initializeEventValidators(): void {
    const eventTypes: WebSocketEventType[] = [
      'task.created',
      'task.updated',
      'task.deleted',
      'task.assigned',
      'task.status.changed',
      'task.attachment.added',
      'task.attachment.deleted',
      'project.created',
      'project.updated',
      'project.member.added',
      'project.member.removed',
      'project.member.role.updated',
      'user.activity',
      'presence.status.changed',
      'presence.typing.start',
      'presence.typing.stop',
      'presence.viewing.task.start',
      'presence.viewing.task.stop',
      'recurring.pattern.created',
      'recurring.pattern.updated',
      'recurring.pattern.deleted',
      'recurring.pattern.state.changed',
      'recurring.tasks.generated',
    ];

    eventTypes.forEach(eventType => {
      this.eventValidators.set(eventType, createEventValidator(eventType));
    });
  }

  /**
   * Connect to the WebSocket server with authentication
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.client = io(this.baseUrl, {
        auth: {
          token: this.user.accessToken,
        },
        transports: ['websocket'],
        forceNew: true,
      });

      // Set up connection event handlers
      this.client.on('connect', () => {
        resolve();
      });

      this.client.on('connect_error', error => {
        reject(new Error(`WebSocket connection failed: ${error.message}`));
      });

      // Enhanced event tracking with type validation
      this.client.onAny((event: string, data: unknown) => {
        const timestamp = Date.now();

        // Try to extract and validate the event type
        const eventType = safeExtractEventType(data);

        if (eventType && this.eventValidators.has(eventType)) {
          try {
            const validator = this.eventValidators.get(eventType)!;
            const validatedData = validator(data);

            this.receivedEvents.push({
              event: eventType,
              data: validatedData,
              timestamp,
              validated: true,
            } as ReceivedEvent);
          } catch (validationError) {
            // Validation failed, store as untyped event
            this.receivedEvents.push({
              event,
              data,
              timestamp,
              validated: false,
            } as UntypedReceivedEvent);

            console.warn(
              `Event validation failed for ${event}:`,
              validationError instanceof Error
                ? validationError.message
                : validationError,
            );
          }
        } else {
          // Unknown or untyped event
          this.receivedEvents.push({
            event,
            data,
            timestamp,
            validated: false,
          } as UntypedReceivedEvent);
        }
      });

      // Give it a reasonable timeout
      setTimeout(() => {
        if (!this.client?.connected) {
          reject(new Error('WebSocket connection timeout'));
        }
      }, 5000);
    });
  }

  /**
   * Enhanced type-safe helper to wait for typed WebSocket events with validation
   *
   * This method ensures the received event payload matches the expected type
   * and provides compile-time type safety with comprehensive runtime validation.
   */
  async waitForTypedEvent<T extends WebSocketEventType>(
    eventName: T,
    timeout = 5000,
    predicate?: (data: WebSocketEventMap[T]) => boolean,
  ): Promise<WebSocketEventMap[T]> {
    return new Promise((resolve, reject) => {
      if (!this.client) {
        reject(new Error('WebSocket client not connected'));
        return;
      }

      const timeoutId = setTimeout(() => {
        this.off(eventName);
        reject(new Error(`Timeout waiting for typed event: ${eventName}`));
      }, timeout);

      const eventHandler = (data: unknown) => {
        try {
          // Validate the event using our enhanced type guards
          const validator = this.eventValidators.get(eventName);
          if (!validator) {
            throw new Error(`No validator found for event type: ${eventName}`);
          }

          const validatedData = validator(data) as WebSocketEventMap[T];

          // Check if predicate is provided and data matches
          if (!predicate || predicate(validatedData)) {
            clearTimeout(timeoutId);
            this.off(eventName);
            resolve(validatedData);
          }
          // If predicate doesn't match, keep waiting
        } catch (validationError) {
          clearTimeout(timeoutId);
          this.off(eventName);
          reject(
            new Error(
              `Event validation failed for ${eventName}: ${
                validationError instanceof Error
                  ? validationError.message
                  : 'Unknown error'
              }`,
            ),
          );
        }
      };

      this.on(eventName, eventHandler);
    });
  }

  /**
   * Enhanced helper to wait for typing start events with type safety
   */
  async waitForTypingStart(
    timeout = 5000,
    predicate?: (data: UserTypingStartEvent) => boolean,
  ): Promise<UserTypingStartEvent> {
    return this.waitForTypedEvent('presence.typing.start', timeout, predicate);
  }

  /**
   * Enhanced helper to wait for typing stop events with type safety
   */
  async waitForTypingStop(
    timeout = 5000,
    predicate?: (data: UserTypingStopEvent) => boolean,
  ): Promise<UserTypingStopEvent> {
    return this.waitForTypedEvent('presence.typing.stop', timeout, predicate);
  }

  /**
   * Enhanced validation that an event payload matches expected type
   */
  validateEventPayload<T extends WebSocketEventType>(
    eventType: T,
    payload: unknown,
  ): WebSocketEventMap[T] {
    const validator = this.eventValidators.get(eventType);
    if (!validator) {
      throw new Error(`No validator found for event type: ${eventType}`);
    }

    try {
      return validator(payload) as WebSocketEventMap[T];
    } catch (error) {
      throw new Error(
        `Invalid event payload for ${eventType}: ${
          error instanceof Error ? error.message : 'Unknown validation error'
        }`,
      );
    }
  }

  /**
   * Wait for multiple typed events with validation
   */
  async waitForMultipleTypedEvents<T extends WebSocketEventType>(
    eventTypes: T[],
    timeout = 10000,
  ): Promise<Record<T, WebSocketEventMap[T]>> {
    const results = {} as Record<T, WebSocketEventMap[T]>;
    const promises = eventTypes.map(async eventType => {
      const data = await this.waitForTypedEvent(eventType, timeout);
      results[eventType] = data;
    });

    await Promise.all(promises);
    return results;
  }

  /**
   * Disconnect from the WebSocket server
   */
  disconnect(): void {
    if (this.client) {
      this.client.disconnect();
      this.client = null;
    }
    this.receivedEvents.length = 0;
    this.eventListeners.clear();
  }

  /**
   * Check if the client is connected
   */
  get isConnected(): boolean {
    return this.client?.connected || false;
  }

  /**
   * Join a project room for receiving project-specific updates
   */
  async joinProjectRoom(projectId: string): Promise<void> {
    if (!this.client) {
      throw new Error('WebSocket client not connected');
    }

    const projectUUID = createUUID(projectId);

    return new Promise((resolve, reject) => {
      this.client!.emit(
        'join.project',
        { projectId: projectUUID },
        (response?: WebSocketResponse) => {
          if (response?.success) {
            this.currentProjectId = projectUUID;
            resolve();
          } else {
            reject(
              new Error(
                `Failed to join project room: ${response?.error || 'Unknown error'}`,
              ),
            );
          }
        },
      );

      // Timeout for join operation
      setTimeout(() => {
        reject(new Error('Join project room timeout'));
      }, 3000);
    });
  }

  /**
   * Leave a project room
   */
  async leaveProjectRoom(projectId: string): Promise<void> {
    if (!this.client) {
      throw new Error('WebSocket client not connected');
    }

    const projectUUID = createUUID(projectId);

    return new Promise((resolve, reject) => {
      this.client!.emit(
        'leave.project',
        { projectId: projectUUID },
        (response?: WebSocketResponse) => {
          if (response?.success) {
            if (this.currentProjectId === projectUUID) {
              this.currentProjectId = null;
            }
            resolve();
          } else {
            reject(
              new Error(
                `Failed to leave project room: ${response?.error || 'Unknown error'}`,
              ),
            );
          }
        },
      );

      // Timeout for leave operation
      setTimeout(() => {
        reject(new Error('Leave project room timeout'));
      }, 3000);
    });
  }

  /**
   * Send a typing indicator for a specific task with enhanced type safety
   */
  emitTyping(
    taskId: string,
    location: 'title' | 'description' | 'comment',
  ): void {
    if (!this.client) {
      throw new Error('WebSocket client not connected');
    }

    if (!this.currentProjectId) {
      throw new Error('Not currently joined to any project room');
    }

    // Map client location names to server location names
    const locationMap: Record<string, TypingLocation> = {
      title: 'task_description',
      description: 'task_description',
      comment: 'task_comment',
    };

    const taskUUID = createUUID(taskId);
    const typingLocation = locationMap[location];

    this.client.emit('presence.typing.start', {
      projectId: this.currentProjectId,
      taskId: taskUUID,
      location: typingLocation,
    });
  }

  /**
   * Stop typing indicator for a specific task with enhanced type safety
   */
  emitStopTyping(
    taskId: string,
    location: 'title' | 'description' | 'comment',
  ): void {
    if (!this.client) {
      throw new Error('WebSocket client not connected');
    }

    if (!this.currentProjectId) {
      throw new Error('Not currently joined to any project room');
    }

    // Map client location names to server location names
    const locationMap: Record<string, TypingLocation> = {
      title: 'task_description',
      description: 'task_description',
      comment: 'task_comment',
    };

    const taskUUID = createUUID(taskId);
    const typingLocation = locationMap[location];

    this.client.emit('presence.typing.stop', {
      projectId: this.currentProjectId,
      taskId: taskUUID,
      location: typingLocation,
    });
  }

  /**
   * Listen for specific events with a callback
   */
  on(event: string, callback: (data: unknown) => void): void {
    if (!this.client) {
      throw new Error('WebSocket client not connected');
    }

    this.client.on(event, callback);
    this.eventListeners.set(event, callback);
  }

  /**
   * Remove event listener
   */
  off(event: string): void {
    if (!this.client) {
      return;
    }

    const callback = this.eventListeners.get(event);
    if (callback) {
      this.client.off(event, callback);
      this.eventListeners.delete(event);
    }
  }

  /**
   * Wait for a specific typed event to be received (prefer waitForTypedEvent)
   */
  async waitForEvent<T extends WebSocketEventType>(
    eventName: T,
    timeout?: number,
    predicate?: (data: WebSocketEventMap[T]) => boolean,
  ): Promise<WebSocketEventMap[T]>;

  /**
   * Wait for a generic event to be received (fallback for custom events)
   */
  async waitForEvent(
    eventName: string,
    timeout?: number,
    predicate?: (data: unknown) => boolean,
  ): Promise<unknown>;

  /**
   * Implementation for waiting for events (with limited type safety)
   *
   * Note: This method provides basic event waiting without validation.
   * For type-safe WebSocket events, use waitForTypedEvent instead.
   */
  async waitForEvent(
    eventName: string,
    timeout = 5000,
    predicate?: (data: any) => boolean,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.client) {
        reject(new Error('WebSocket client not connected'));
        return;
      }

      const timeoutId = setTimeout(() => {
        this.off(eventName);
        reject(new Error(`Timeout waiting for event: ${eventName}`));
      }, timeout);

      const eventHandler = (data: any) => {
        // Check if predicate is provided and data matches
        if (!predicate || predicate(data)) {
          clearTimeout(timeoutId);
          this.off(eventName);
          resolve(data);
        }
        // If predicate doesn't match, keep waiting
      };

      this.on(eventName, eventHandler);
    });
  }

  /**
   * Wait for multiple events to be received in any order
   */
  async waitForEvents(
    eventNames: string[],
    timeout = 10000,
  ): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};
    const promises = eventNames.map(eventName =>
      this.waitForEvent(eventName, timeout).then((data: unknown) => {
        results[eventName] = data;
      }),
    );

    await Promise.all(promises);
    return results;
  }

  /**
   * Get all received events (useful for debugging)
   */
  getReceivedEvents(): (ReceivedEvent | UntypedReceivedEvent)[] {
    return [...this.receivedEvents];
  }

  /**
   * Get only validated typed events
   */
  getValidatedEvents(): ReceivedEvent[] {
    return this.receivedEvents.filter(
      (event): event is ReceivedEvent => event.validated,
    );
  }

  /**
   * Get events of a specific type (both validated and unvalidated)
   */
  getEventsOfType(eventName: string): unknown[] {
    return this.receivedEvents
      .filter(event => event.event === eventName)
      .map(event => event.data);
  }

  /**
   * Get typed events of a specific WebSocket event type with validation
   */
  getTypedEventsOfType<T extends WebSocketEventType>(
    eventName: T,
  ): WebSocketEventMap[T][] {
    return this.receivedEvents
      .filter(
        (event): event is ReceivedEvent<T> =>
          event.validated && event.event === eventName,
      )
      .map(event => event.data);
  }

  /**
   * Get the latest event of a specific type
   */
  getLatestEventOfType<T extends WebSocketEventType>(
    eventName: T,
  ): WebSocketEventMap[T] | null {
    const events = this.getTypedEventsOfType(eventName);
    return events.length > 0 ? events[events.length - 1]! : null;
  }

  /**
   * Check if a specific event type has been received
   */
  hasReceivedEventType<T extends WebSocketEventType>(eventName: T): boolean {
    return this.receivedEvents.some(
      event => event.validated && event.event === eventName,
    );
  }

  /**
   * Clear the received events log
   */
  clearReceivedEvents(): void {
    this.receivedEvents.length = 0;
  }

  /**
   * Get the user associated with this client
   */
  getUser(): E2ETestUser {
    return this.user;
  }
}

/**
 * Utility class for managing multiple WebSocket clients in tests
 */
export class WebSocketClientManager {
  private readonly clients: Map<string, WebSocketTestClient> = new Map();

  /**
   * Create and connect a new WebSocket client
   */
  async createClient(
    clientKey: string,
    baseUrl: string,
    user: E2ETestUser,
  ): Promise<WebSocketTestClient> {
    const client = new WebSocketTestClient(baseUrl, user);
    await client.connect();
    this.clients.set(clientKey, client);
    return client;
  }

  /**
   * Get an existing client
   */
  getClient(clientKey: string): WebSocketTestClient {
    const client = this.clients.get(clientKey);
    if (!client) {
      throw new Error(`WebSocket client '${clientKey}' not found`);
    }
    return client;
  }

  /**
   * Disconnect and remove a client
   */
  disconnectClient(clientKey: string): void {
    const client = this.clients.get(clientKey);
    if (client) {
      client.disconnect();
      this.clients.delete(clientKey);
    }
  }

  /**
   * Disconnect all clients
   */
  disconnectAll(): void {
    for (const [, client] of this.clients.entries()) {
      client.disconnect();
    }
    this.clients.clear();
  }

  /**
   * Get all connected clients
   */
  getAllClients(): WebSocketTestClient[] {
    return Array.from(this.clients.values());
  }

  /**
   * Wait for all clients to receive a specific event
   */
  async waitForEventOnAllClients(
    eventName: string,
    timeout = 5000,
  ): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};
    const promises: Promise<void>[] = [];

    for (const [key, client] of this.clients.entries()) {
      promises.push(
        client.waitForEvent(eventName, timeout).then((data: unknown) => {
          results[key] = data;
        }),
      );
    }

    await Promise.all(promises);
    return results;
  }
}

/**
 * Helper function to create a WebSocket test client
 */
export async function createWebSocketTestClient(
  baseUrl: string,
  user: E2ETestUser,
): Promise<WebSocketTestClient> {
  const client = new WebSocketTestClient(baseUrl, user);
  await client.connect();
  return client;
}
