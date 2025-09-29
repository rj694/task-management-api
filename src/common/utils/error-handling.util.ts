/**
 * Type-safe error handling utilities
 *
 * These utilities help handle errors in a type-safe manner while following
 * TypeScript best practices for unknown error types.
 */

/**
 * Type guard to check if an error is an Error instance
 */
export function isError(error: unknown): error is Error {
  return error instanceof Error;
}

/**
 * Type guard to check if an error has a message property
 */
export function hasErrorMessage(error: unknown): error is { message: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  );
}

/**
 * Safely extract error message from unknown error
 */
export function getErrorMessage(error: unknown): string {
  if (isError(error)) {
    return error.message;
  }
  if (hasErrorMessage(error)) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown error occurred';
}

/**
 * Safely extract error stack from unknown error
 */
export function getErrorStack(error: unknown): string | undefined {
  if (isError(error)) {
    return error.stack;
  }
  return undefined;
}

/**
 * Create a standardised error object from unknown error
 */
export function normalizeError(error: unknown): {
  message: string;
  stack?: string;
  originalError: unknown;
} {
  return {
    message: getErrorMessage(error),
    stack: getErrorStack(error),
    originalError: error,
  };
}

/**
 * Assert that an error is an Error instance, throwing if not
 */
export function assertIsError(error: unknown): asserts error is Error {
  if (!isError(error)) {
    throw new Error(
      `Expected Error instance, got ${typeof error}: ${String(error)}`,
    );
  }
}

/**
 * Utility for testing error scenarios with proper typing
 */
export function expectErrorToMatch(
  error: unknown,
  expectedMessage?: string | RegExp,
): Error {
  if (!isError(error)) {
    throw new Error(`Expected Error instance, got ${typeof error}`);
  }

  if (expectedMessage) {
    if (typeof expectedMessage === 'string') {
      if (error.message !== expectedMessage) {
        throw new Error(
          `Expected error message "${expectedMessage}", got "${error.message}"`,
        );
      }
    } else {
      if (!expectedMessage.test(error.message)) {
        throw new Error(
          `Expected error message to match ${expectedMessage}, got "${error.message}"`,
        );
      }
    }
  }

  return error;
}
