/**
 * Unit tests for Test Report Generator
 *
 * Tests the core functionality of the automated test report generation,
 * including Jest output parsing, coverage parsing, and markdown generation.
 */

import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { TestReportGenerator, TestResult } from './generate-test-report';

// Mock child_process
jest.mock('child_process');

describe('TestReportGenerator', () => {
  const mockTestSuiteOutput = `
Tests:       15 passed, 2 failed, 1 skipped, 18 total
Snapshots:   0 total
Time:        5.25s
Ran all test suites.

Statements   : 85.5% ( 171/200 )
Branches     : 78.2% ( 89/114 )
Functions    : 92.1% ( 35/38 )
Lines        : 85.5% ( 171/200 )
`;

  const mockFailedTestOutput = `
Tests:       10 passed, 5 failed, 0 skipped, 15 total
Time:        3.1s
`;

  let tempOutputDir: string;

  beforeEach(() => {
    // Create a temporary directory for test output
    tempOutputDir = fs.mkdtempSync(path.join(__dirname, 'test-output-'));

    // Mock filesystem operations
    jest.spyOn(fs, 'mkdirSync').mockImplementation(() => '');
    jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
  });

  afterEach(() => {
    // Clean up temporary directory
    if (fs.existsSync(tempOutputDir)) {
      fs.rmSync(tempOutputDir, { recursive: true, force: true });
    }

    // Restore all mocks
    jest.restoreAllMocks();
  });

  describe('Jest output parsing', () => {
    it('should correctly parse successful test results with coverage', () => {
      // Mock execSync to return our test output
      jest.mocked(execSync).mockReturnValue(mockTestSuiteOutput as any);

      const generator = new TestReportGenerator();

      // Access the private method for testing
      const result = (generator as any).runTestSuite('Unit Tests', 'npm test');

      expect(result).toEqual({
        suite: 'Unit Tests',
        passed: 15,
        failed: 2,
        skipped: 1,
        duration: '5.25s',
        coverage: {
          statements: 85.5,
          branches: 78.2,
          functions: 92.1,
          lines: 85.5,
        },
      });
    });

    it('should correctly parse failed test results without coverage', () => {
      jest.mocked(execSync).mockReturnValue(mockFailedTestOutput as any);

      const generator = new TestReportGenerator();

      const result = (generator as any).runTestSuite('Integration Tests', 'npm run test:integration');

      expect(result).toEqual({
        suite: 'Integration Tests',
        passed: 10,
        failed: 5,
        skipped: 0,
        duration: '3.1s',
      });
    });

    it('should handle missing regex matches gracefully', () => {
      jest.mocked(execSync).mockReturnValue('Invalid output with no test results' as any);

      const generator = new TestReportGenerator();

      const result = (generator as any).runTestSuite('E2E Tests', 'npm run test:e2e');

      expect(result).toEqual({
        suite: 'E2E Tests',
        passed: 0,
        failed: 0,
        skipped: 0,
        duration: '0s',
      });
    });

    it('should handle execSync errors and parse stdout', () => {
      const error = new Error('Command failed') as any;
      error.stdout = Buffer.from(mockFailedTestOutput);

      jest.mocked(execSync).mockImplementation(() => {
        throw error;
      });

      const generator = new TestReportGenerator();

      const result = (generator as any).runTestSuite('Failing Tests', 'npm test');

      expect(result).toEqual({
        suite: 'Failing Tests',
        passed: 10,
        failed: 5,
        skipped: 0,
        duration: '3.1s',
      });
    });
  });

  describe('Markdown generation', () => {
    it('should generate correct markdown for successful tests', () => {
      const generator = new TestReportGenerator();

      // Set up test results
      (generator as any).results = [
        {
          suite: 'Unit Tests',
          passed: 15,
          failed: 0,
          skipped: 1,
          duration: '5.25s',
          coverage: {
            statements: 85.5,
            branches: 78.2,
            functions: 92.1,
            lines: 85.5,
          },
        },
        {
          suite: 'Integration Tests',
          passed: 8,
          failed: 0,
          skipped: 0,
          duration: '3.1s',
        },
      ];

      const markdown = (generator as any).generateMarkdown();

      // Verify key sections are present
      expect(markdown).toContain('# Automated Test Report');
      expect(markdown).toContain('## Summary Statistics');
      expect(markdown).toContain('- **Total Tests**: 24');
      expect(markdown).toContain('- **Passed**: 23 ✅');
      expect(markdown).toContain('- **Failed**: 0');
      expect(markdown).toContain('- **Skipped**: 1 ⏭️');
      expect(markdown).toContain('- **Pass Rate**: 100.0%');

      // Verify test suite table
      expect(markdown).toContain('| Suite | Passed | Failed | Skipped | Duration | Status |');
      expect(markdown).toContain('| Unit Tests | 15 | 0 | 1 | 5.25s | ✅ Pass |');
      expect(markdown).toContain('| Integration Tests | 8 | 0 | 0 | 3.1s | ✅ Pass |');

      // Verify coverage table
      expect(markdown).toContain('## Code Coverage');
      expect(markdown).toContain('| Unit Tests | 85.5% | 78.2% | 92.1% | 85.5% |');

      // Verify success message
      expect(markdown).toContain('✅ **All tests passing!** The codebase is ready for deployment.');
    });

    it('should generate correct markdown for failed tests', () => {
      const generator = new TestReportGenerator();

      (generator as any).results = [
        {
          suite: 'Unit Tests',
          passed: 15,
          failed: 2,
          skipped: 1,
          duration: '5.25s',
        },
      ];

      const markdown = (generator as any).generateMarkdown();

      expect(markdown).toContain('- **Failed**: 2 ❌');
      expect(markdown).toContain('- **Pass Rate**: 88.2%');
      expect(markdown).toContain('| Unit Tests | 15 | 2 | 1 | 5.25s | ❌ Fail |');
      expect(markdown).toContain('⚠️ **Action Required**: 2 test(s) are failing. Please review and fix before deployment.');
      expect(markdown).toContain('📊 **Test Coverage**: Current pass rate is 88.2%. Target is 100%.');
    });

    it('should not include coverage section when no coverage data is available', () => {
      const generator = new TestReportGenerator();

      (generator as any).results = [
        {
          suite: 'Unit Tests',
          passed: 15,
          failed: 0,
          skipped: 1,
          duration: '5.25s',
          // No coverage property
        },
      ];

      const markdown = (generator as any).generateMarkdown();

      expect(markdown).not.toContain('## Code Coverage');
    });
  });

  describe('File operations', () => {
    it('should create output directory if it does not exist', () => {
      jest.spyOn(fs, 'existsSync').mockReturnValue(false);
      const mkdirSyncSpy = jest.spyOn(fs, 'mkdirSync');

      new TestReportGenerator();

      expect(mkdirSyncSpy).toHaveBeenCalledWith(
        expect.stringContaining('docs/api/test-results'),
        { recursive: true }
      );
    });

    it('should write both timestamped and latest report files', () => {
      const writeFileSyncSpy = jest.spyOn(fs, 'writeFileSync');

      const generator = new TestReportGenerator();

      // Mock the test suite execution
      (generator as any).runTestSuite = jest.fn().mockReturnValue({
        suite: 'Unit Tests',
        passed: 10,
        failed: 0,
        skipped: 0,
        duration: '2s',
      });

      generator.run();

      // Should write both files
      expect(writeFileSyncSpy).toHaveBeenCalledTimes(2);

      // Check that it writes a timestamped file
      const firstCall = writeFileSyncSpy.mock.calls[0];
      expect(firstCall[0]).toMatch(/.*test-report\.md$/);

      // Check that it writes latest-test-report.md
      const secondCall = writeFileSyncSpy.mock.calls[1];
      expect(secondCall[0]).toContain('latest-test-report.md');
    });
  });

  describe('Error handling', () => {
    it('should handle unknown error types safely', () => {
      const generator = new TestReportGenerator();

      // Mock execSync to throw a non-Error object
      jest.mocked(execSync).mockImplementation(() => {
        throw 'String error';
      });

      // Should not throw and should handle gracefully
      expect(() => {
        (generator as any).runTestSuite('Test Suite', 'npm test');
      }).not.toThrow();
    });

    it('should exit with error code when tests fail', () => {
      const processExitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      const generator = new TestReportGenerator();

      (generator as any).runTestSuite = jest.fn().mockReturnValue({
        suite: 'Failing Tests',
        passed: 5,
        failed: 3,
        skipped: 0,
        duration: '2s',
      });

      try {
        generator.run();
      } catch (error) {
        // Expected to throw due to process.exit mock
      }

      expect(processExitSpy).toHaveBeenCalledWith(1);
    });
  });

  describe('Coverage parsing edge cases', () => {
    it('should handle malformed coverage data gracefully', () => {
      const malformedOutput = `
Tests:       10 passed, 0 failed, 0 skipped, 10 total
Time:        2s

Statements   : invalid% ( /200 )
Branches     : % ( 89/114 )
Functions    : NaN% ( 35/38 )
Lines        : % ( /200 )
`;

      jest.mocked(execSync).mockReturnValue(malformedOutput as any);

      const generator = new TestReportGenerator();

      const result = (generator as any).runTestSuite('Edge Case Tests', 'npm test');

      // Should still parse the basic test results
      expect(result.passed).toBe(10);
      expect(result.failed).toBe(0);

      // Coverage should either be undefined or have sensible defaults
      if (result.coverage) {
        expect(result.coverage.statements).toBeNaN();
        expect(result.coverage.branches).toBeNaN();
        expect(result.coverage.functions).toBeNaN();
        expect(result.coverage.lines).toBeNaN();
      }
    });
  });
});