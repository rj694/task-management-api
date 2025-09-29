import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

/**
 * Domain event interface for type safety
 */
export interface DomainEvent {
  readonly name: string;
  readonly occurredOn: Date;
  readonly aggregateId: string;
  readonly version: number;
  readonly data: Record<string, unknown>;
}

/**
 * Base implementation of domain events
 */
export class BaseDomainEvent implements DomainEvent {
  readonly occurredOn: Date;
  readonly version: number = 1;

  constructor(
    readonly name: string,
    readonly aggregateId: string,
    readonly data: Record<string, unknown> = {},
  ) {
    this.occurredOn = new Date();
  }
}

/**
 * Domain events service for decoupled communication between modules
 *
 * This service provides a clean interface for publishing and subscribing
 * to domain events, helping to eliminate direct service dependencies.
 */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger(DomainEventsService.name);

  constructor(private readonly eventEmitter: EventEmitter2) {}

  /**
   * Publish a domain event
   *
   * @param event - The domain event to publish
   */
  publish(event: DomainEvent): void {
    try {
      this.logger.debug(`Publishing event: ${event.name}`, {
        eventName: event.name,
        aggregateId: event.aggregateId,
        occurredOn: event.occurredOn,
      });

      this.eventEmitter.emit(event.name, event);
    } catch (error) {
      this.logger.error(`Failed to publish event: ${event.name}`, error);
      throw error;
    }
  }

  /**
   * Publish multiple domain events in sequence
   *
   * @param events - Array of domain events to publish
   */
  publishMany(events: DomainEvent[]): void {
    for (const event of events) {
      this.publish(event);
    }
  }

  /**
   * Create and publish a simple domain event
   *
   * @param name - Event name
   * @param aggregateId - ID of the aggregate that generated the event
   * @param data - Event payload data
   */
  emit(
    name: string,
    aggregateId: string,
    data: Record<string, unknown> = {},
  ): void {
    const event = new BaseDomainEvent(name, aggregateId, data);
    this.publish(event);
  }

  /**
   * Subscribe to a domain event (convenience method)
   * Note: For production use, prefer decorators like @OnEvent() in services
   *
   * @param eventName - Name of the event to listen for
   * @param listener - Function to handle the event
   */
  on(eventName: string, listener: (event: DomainEvent) => void): void {
    this.eventEmitter.on(eventName, listener);
  }

  /**
   * Unsubscribe from a domain event
   *
   * @param eventName - Name of the event
   * @param listener - Listener function to remove
   */
  off(eventName: string, listener: (event: DomainEvent) => void): void {
    this.eventEmitter.off(eventName, listener);
  }
}
