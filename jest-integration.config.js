/** @type {import('jest').Config} */
module.exports = {
  displayName: 'Integration Tests',
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.integration\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  moduleNameMapper: {
    '^@modules/(.*)$': '<rootDir>/modules/$1',
    '^@common$': '<rootDir>/common/index',
    '^@common/(.*)$': '<rootDir>/common/$1',
    '^@config/(.*)$': '<rootDir>/config/$1',
    '^@database$': '<rootDir>/database/index',
    '^@database/(.*)$': '<rootDir>/database/$1',
    '^@test/(.*)$': '<rootDir>/test/$1',
  },
  testEnvironment: 'node',
  testTimeout: 60000, // Longer timeout for integration tests (60s per test)
  maxWorkers: 1, // Run integration tests sequentially to avoid database conflicts
  forceExit: true, // Ensure clean exit after all tests complete
  detectOpenHandles: true, // Help identify hanging operations
  setupFilesAfterEnv: ['<rootDir>/../test/setup.ts'],
  // Coverage not collected for integration tests as they're focused on behaviour, not coverage
  collectCoverage: false,
  // Verbose output to help with debugging if needed
  verbose: false,
};