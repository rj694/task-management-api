/**
 * Global test setup for integration tests
 *
 * This setup file handles global test configuration while allowing
 * individual integration tests to manage their own database resources
 * and application instances for better test isolation.
 */

beforeAll(() => {
  // Set test environment for all integration tests
  process.env.NODE_ENV = 'test';

  // Ensure we're using the test database URL
  if (!process.env.DATABASE_URL_TEST && !process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL_TEST or DATABASE_URL must be set for integration tests',
    );
  }
});

// Note: Database management is handled individually by each integration test
// to ensure proper test isolation and avoid resource conflicts between tests.
