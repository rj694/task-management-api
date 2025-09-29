import { ExecutionContext } from '@nestjs/common';
import {
  HttpArgumentsHost,
  RpcArgumentsHost,
  WsArgumentsHost,
} from '@nestjs/common/interfaces';

/**
 * Configuration options for creating mock ExecutionContext
 */
export interface MockExecutionContextOptions {
  /** The handler function to return from getHandler() */
  handler?: (...args: any[]) => any;
  /** The controller class to return from getClass() */
  controllerClass?: any;
  /** The context type (http, rpc, ws) */
  contextType?: 'http' | 'rpc' | 'ws';
  /** Mock request object for HTTP context */
  request?: any;
  /** Mock response object for HTTP context */
  response?: any;
  /** Arguments to return from getArgs() */
  args?: any[];
}

/**
 * Creates a comprehensive mock ExecutionContext for testing
 *
 * Implements all required ExecutionContext methods with proper Jest mocks
 * to ensure TypeScript compatibility and type safety.
 */
export function createMockExecutionContext(
  options: MockExecutionContextOptions = {},
): ExecutionContext {
  const {
    handler = jest.fn(),
    controllerClass = class MockController {},
    contextType = 'http',
    request = {},
    response = {},
    args = [request, response],
  } = options;

  // Create mock HTTP arguments host
  const mockHttpArgumentsHost: jest.Mocked<HttpArgumentsHost> = {
    getRequest: jest.fn().mockReturnValue(request),
    getResponse: jest.fn().mockReturnValue(response),
    getNext: jest.fn().mockReturnValue(jest.fn()),
  };

  // Create mock RPC arguments host
  const mockRpcArgumentsHost: jest.Mocked<RpcArgumentsHost> = {
    getData: jest.fn().mockReturnValue({}),
    getContext: jest.fn().mockReturnValue({}),
  };

  // Create mock WebSocket arguments host
  const mockWsArgumentsHost: jest.Mocked<WsArgumentsHost> = {
    getClient: jest.fn().mockReturnValue({}),
    getData: jest.fn().mockReturnValue({}),
    getPattern: jest.fn().mockReturnValue(''),
  };

  // Create the mock ExecutionContext
  const mockExecutionContext: jest.Mocked<ExecutionContext> = {
    getHandler: jest.fn().mockReturnValue(handler),
    getClass: jest.fn().mockReturnValue(controllerClass),
    getArgs: jest.fn().mockReturnValue(args),
    getArgByIndex: jest.fn().mockImplementation((index: number) => args[index]),
    getType: jest.fn().mockReturnValue(contextType),
    switchToHttp: jest.fn().mockReturnValue(mockHttpArgumentsHost),
    switchToRpc: jest.fn().mockReturnValue(mockRpcArgumentsHost),
    switchToWs: jest.fn().mockReturnValue(mockWsArgumentsHost),
  };

  return mockExecutionContext;
}

/**
 * Creates a mock ExecutionContext specifically for HTTP requests
 *
 * Pre-configured for HTTP context with request/response objects.
 * Commonly used in controller and guard tests.
 */
export function createMockHttpExecutionContext(
  handler: (...args: any[]) => any,
  controllerClass: any,
  request: any = {},
  response: any = {},
): ExecutionContext {
  return createMockExecutionContext({
    handler,
    controllerClass,
    contextType: 'http',
    request,
    response,
    args: [request, response],
  });
}

/**
 * Creates a mock ExecutionContext for decorator testing
 *
 * Simplified version focused on handler and class metadata
 * which is what decorators typically need to access.
 */
export function createMockDecoratorExecutionContext(
  handler: (...args: any[]) => any,
  controllerClass: any,
): ExecutionContext {
  return createMockExecutionContext({
    handler,
    controllerClass,
    contextType: 'http',
  });
}

/**
 * Type-safe helper for creating ExecutionContext mocks with user context
 *
 * Commonly used in authentication and authorisation tests where
 * request.user is expected to be present.
 */
export interface MockUserRequest {
  user?: {
    id: string;
    email: string;
    [key: string]: any;
  };
  params?: Record<string, string>;
  body?: Record<string, any>;
  query?: Record<string, any>;
}

export function createMockUserExecutionContext(
  handler: (...args: any[]) => any,
  controllerClass: any,
  userRequest: MockUserRequest = {},
): ExecutionContext {
  const request = {
    user: null,
    params: {},
    body: {},
    query: {},
    ...userRequest,
  };

  return createMockExecutionContext({
    handler,
    controllerClass,
    contextType: 'http',
    request,
    args: [request, {}],
  });
}
