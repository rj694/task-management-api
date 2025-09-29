/**
 * WebSocket Integration Testing Helper
 *
 * Provides comprehensive WebSocket testing utilities for real-time functionality.
 * Integrates with the existing API testing infrastructure for seamless testing.
 */

import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import type { AuthManager } from '@common/api-testing';
import type { IntegrationTestSetup } from './integration-test-setup';

/**
 * WebSocket test client configuration
 */
export interface WebSocketTestConfig {
  readonly baseUrl?: string;
  readonly timeout?: number;
  readonly debug?: boolean;
}

/**
 * WebSocket event expectations for testing
 */
export interface WebSocketEventExpectation<T = any> {
  readonly event: string;
  readonly timeout?: number;
  readonly validator?: (data: T) => boolean;
}

/**
 * WebSocket test context for integration tests
 */
export interface WebSocketTestContext {
  readonly socket: Socket;
  readonly userId: string;
  readonly authToken: string;
  disconnect: () => Promise<void>;
  expectEvent: <T = any>(
    event: string,
    timeout?: number,
    validator?: (data: T) => boolean,
  ) => Promise<T>;
  emitAndExpect: <T = any>(
    emitEvent: string,
    emitData: any,
    expectEvent: string,
    timeout?: number,
    validator?: (data: T) => boolean,
  ) => Promise<T>;
  waitForEvents: (expectations: WebSocketEventExpectation[]) => Promise<any[]>;
}

/**
 * Default configuration for WebSocket testing
 */
const DEFAULT_CONFIG: Required<WebSocketTestConfig> = {
  baseUrl: 'http://localhost:3001',
  timeout: 10000,
  debug: false,
};

/**
 * Enhanced WebSocket integration testing helper
 *
 * Provides utilities for testing real-time WebSocket functionality
 * with proper authentication and event validation.
 */
export class WebSocketIntegrationHelper {
  constructor(
    private readonly app: INestApplication,
    private readonly testSetup: IntegrationTestSetup,
    private readonly authManager: AuthManager,
    private readonly config: Required<WebSocketTestConfig> = DEFAULT_CONFIG,
  ) {}

  /**
   * Create authenticated WebSocket connection
   */
  async createAuthenticatedSocket(
    userEmail: string,
    password: string,
  ): Promise<WebSocketTestContext> {
    // Get authentication token via login
    const user = await this.authManager.login({
      email: userEmail,
      password,
    });
    const token = await this.authManager.getValidToken();

    // Create WebSocket connection
    const socket = io(this.config.baseUrl, {
      auth: {
        token,
      },
      transports: ['websocket', 'polling'],
      forceNew: true,
    });

    // Wait for connection
    await this.waitForConnection(socket);

    if (this.config.debug) {
      this.setupDebugLogging(socket, user.id);
    }

    return this.createWebSocketTestContext(socket, user.id, token);
  }

  /**
   * Create WebSocket connection with existing auth token
   */
  async createSocketWithToken(
    authToken: string,
    userId: string,
  ): Promise<WebSocketTestContext> {
    const socket = io(this.config.baseUrl, {
      auth: {
        token: authToken,
      },
      transports: ['websocket', 'polling'],
      forceNew: true,
    });

    await this.waitForConnection(socket);

    if (this.config.debug) {
      this.setupDebugLogging(socket, userId);
    }

    return this.createWebSocketTestContext(socket, userId, authToken);
  }

  /**
   * Create multiple authenticated WebSocket connections for multi-user testing
   */
  async createMultipleAuthenticatedSockets(
    users: Array<{ email: string; password: string }>,
  ): Promise<WebSocketTestContext[]> {
    const sockets: WebSocketTestContext[] = [];

    for (const user of users) {
      const socket = await this.createAuthenticatedSocket(
        user.email,
        user.password,
      );
      sockets.push(socket);
    }

    return sockets;
  }

  /**
   * Test WebSocket event broadcasting between multiple clients
   */
  async testEventBroadcasting<T>(
    sender: WebSocketTestContext,
    receivers: WebSocketTestContext[],
    emitEvent: string,
    emitData: any,
    expectEvent: string,
    validator?: (data: T) => boolean,
    timeout = 5000,
  ): Promise<T[]> {
    // Set up event listeners on all receivers
    const eventPromises = receivers.map(receiver =>
      receiver.expectEvent(expectEvent, timeout, validator),
    );

    // Emit event from sender
    sender.socket.emit(emitEvent, emitData);

    // Wait for all receivers to get the event
    return Promise.all(eventPromises);
  }

  /**
   * Wait for WebSocket connection to establish
   */
  private async waitForConnection(socket: Socket): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('WebSocket connection timeout'));
      }, this.config.timeout);

      socket.on('connect', () => {
        clearTimeout(timeout);
        resolve();
      });

      socket.on('connect_error', error => {
        clearTimeout(timeout);
        reject(new Error(`WebSocket connection error: ${error.message}`));
      });

      socket.on('error', error => {
        clearTimeout(timeout);
        reject(new Error(`WebSocket error: ${error.message || error}`));
      });
    });
  }

  /**
   * Set up debug logging for WebSocket events
   */
  private setupDebugLogging(socket: Socket, userId: string): void {
    const debugPrefix = `[WS:${userId.slice(0, 8)}]`;

    socket.onAny((event, ...args) => {
      console.log(`${debugPrefix} Received: ${event}`, args);
    });

    const originalEmit = socket.emit.bind(socket);
    socket.emit = ((event: string, ...args: any[]) => {
      console.log(`${debugPrefix} Sending: ${event}`, args);
      return originalEmit(event, ...args);
    }) as any;
  }

  /**
   * Create WebSocket test context with helper methods
   */
  private createWebSocketTestContext(
    socket: Socket,
    userId: string,
    authToken: string,
  ): WebSocketTestContext {
    return {
      socket,
      userId,
      authToken,

      disconnect: async (): Promise<void> => {
        return new Promise(resolve => {
          socket.on('disconnect', () => resolve());
          socket.disconnect();
        });
      },

      expectEvent: async <T = any>(
        event: string,
        timeout = 5000,
        validator?: (data: T) => boolean,
      ): Promise<T> => {
        return new Promise((resolve, reject) => {
          const timeoutId = setTimeout(() => {
            socket.off(event, eventHandler);
            reject(new Error(`Timeout waiting for event: ${event}`));
          }, timeout);

          const eventHandler = (data: T) => {
            clearTimeout(timeoutId);
            socket.off(event, eventHandler);

            if (validator && !validator(data)) {
              reject(new Error(`Event validation failed for: ${event}`));
              return;
            }

            resolve(data);
          };

          socket.on(event, eventHandler);
        });
      },

      emitAndExpect: async <T = any>(
        emitEvent: string,
        emitData: any,
        expectEvent: string,
        timeout = 5000,
        validator?: (data: T) => boolean,
      ): Promise<T> => {
        const eventPromise = new Promise<T>((resolve, reject) => {
          const timeoutId = setTimeout(() => {
            socket.off(expectEvent, eventHandler);
            reject(new Error(`Timeout waiting for event: ${expectEvent}`));
          }, timeout);

          const eventHandler = (data: T) => {
            clearTimeout(timeoutId);
            socket.off(expectEvent, eventHandler);

            if (validator && !validator(data)) {
              reject(new Error(`Event validation failed for: ${expectEvent}`));
              return;
            }

            resolve(data);
          };

          socket.on(expectEvent, eventHandler);
        });

        socket.emit(emitEvent, emitData);
        return eventPromise;
      },

      waitForEvents: async (
        expectations: WebSocketEventExpectation[],
      ): Promise<any[]> => {
        const promises = expectations.map(
          exp =>
            new Promise((resolve, reject) => {
              const timeout = exp.timeout || 5000;
              const timeoutId = setTimeout(() => {
                socket.off(exp.event, eventHandler);
                reject(new Error(`Timeout waiting for event: ${exp.event}`));
              }, timeout);

              const eventHandler = (data: any) => {
                clearTimeout(timeoutId);
                socket.off(exp.event, eventHandler);

                if (exp.validator && !exp.validator(data)) {
                  reject(
                    new Error(`Event validation failed for: ${exp.event}`),
                  );
                  return;
                }

                resolve(data);
              };

              socket.on(exp.event, eventHandler);
            }),
        );

        return Promise.all(promises);
      },
    };
  }
}

/**
 * Create WebSocket integration helper for testing
 */
export const createWebSocketIntegrationHelper = (
  app: INestApplication,
  testSetup: IntegrationTestSetup,
  authManager: AuthManager,
  config?: WebSocketTestConfig,
): WebSocketIntegrationHelper => {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };
  return new WebSocketIntegrationHelper(
    app,
    testSetup,
    authManager,
    finalConfig,
  );
};
