#!/usr/bin/env ts-node

/**
 * Automated Test Report Generator
 *
 * Runs all test suites and generates a comprehensive markdown report
 * with test results, coverage statistics, and timestamp.
 */

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export interface TestResult {
  suite: string;
  passed: number;
  failed: number;
  skipped: number;
  duration: string;
  coverage?: {
    statements: number;
    branches: number;
    functions: number;
    lines: number;
  };
}

export class TestReportGenerator {
  private readonly results: TestResult[] = [];
  private readonly timestamp: string;
  private readonly outputDir: string;

  constructor() {
    this.timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, -5);
    this.outputDir = path.join(__dirname, '..', 'docs', 'api', 'test-results');

    // Ensure output directory exists
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Run a test suite and capture results
   */
  private runTestSuite(name: string, command: string): TestResult {
    console.log(`\n📝 Running ${name}...`);

    const result: TestResult = {
      suite: name,
      passed: 0,
      failed: 0,
      skipped: 0,
      duration: '0s',
    };

    try {
      const output = execSync(command, {
        encoding: 'utf-8',
        env: { ...process.env, CI: 'true' },
      });

      // Parse Jest output
      const passMatch = output.match(/Tests:\s+(\d+)\s+passed/);
      const failMatch = output.match(/Tests:\s+(\d+)\s+failed/);
      const skipMatch = output.match(/Tests:\s+(\d+)\s+skipped/);
      const timeMatch = output.match(/Time:\s+([\d.]+\s*s)/);

      if (passMatch?.[1]) result.passed = parseInt(passMatch[1]);
      if (failMatch?.[1]) result.failed = parseInt(failMatch[1]);
      if (skipMatch?.[1]) result.skipped = parseInt(skipMatch[1]);
      if (timeMatch?.[1]) result.duration = timeMatch[1];

      // Parse coverage if available
      const coverageMatch = output.match(
        /Statements\s+:\s+([\d.]+)%[\s\S]*?Branches\s+:\s+([\d.]+)%[\s\S]*?Functions\s+:\s+([\d.]+)%[\s\S]*?Lines\s+:\s+([\d.]+)%/,
      );
      if (coverageMatch) {
        result.coverage = {
          statements: parseFloat(coverageMatch[1] ?? '0'),
          branches: parseFloat(coverageMatch[2] ?? '0'),
          functions: parseFloat(coverageMatch[3] ?? '0'),
          lines: parseFloat(coverageMatch[4] ?? '0'),
        };
      }

      console.log(
        `✅ ${name} completed: ${result.passed} passed, ${result.failed} failed`,
      );
    } catch (error: unknown) {
      // Even if tests fail, try to parse the output
      const errorWithOutput = error as {
        stdout?: Buffer | string;
        stderr?: Buffer | string;
      };
      const output = errorWithOutput.stdout?.toString() || '';

      const passMatch = output.match(/Tests:\s+(\d+)\s+passed/);
      const failMatch = output.match(/Tests:\s+(\d+)\s+failed/);
      const skipMatch = output.match(/Tests:\s+(\d+)\s+skipped/);
      const timeMatch = output.match(/Time:\s+([\d.]+\s*s)/);

      if (passMatch?.[1]) result.passed = parseInt(passMatch[1]);
      if (failMatch?.[1]) result.failed = parseInt(failMatch[1]);
      if (skipMatch?.[1]) result.skipped = parseInt(skipMatch[1]);
      if (timeMatch?.[1]) result.duration = timeMatch[1];

      console.log(
        `⚠️ ${name} completed with failures: ${result.failed} failed`,
      );
    }

    return result;
  }

  /**
   * Generate markdown report from results
   */
  private generateMarkdown(): string {
    const date = new Date().toISOString().split('T')[0];
    const time = new Date().toLocaleTimeString();

    const totalPassed = this.results.reduce((sum, r) => sum + r.passed, 0);
    const totalFailed = this.results.reduce((sum, r) => sum + r.failed, 0);
    const totalSkipped = this.results.reduce((sum, r) => sum + r.skipped, 0);
    const passRate = (totalPassed / (totalPassed + totalFailed)) * 100;

    let markdown = `# Automated Test Report

## Execution Details
- **Date**: ${date}
- **Time**: ${time}
- **Environment**: ${process.env.NODE_ENV || 'development'}

## Summary Statistics
- **Total Tests**: ${totalPassed + totalFailed + totalSkipped}
- **Passed**: ${totalPassed} ✅
- **Failed**: ${totalFailed} ${totalFailed > 0 ? '❌' : ''}
- **Skipped**: ${totalSkipped} ⏭️
- **Pass Rate**: ${passRate.toFixed(1)}%

## Test Suite Results

| Suite | Passed | Failed | Skipped | Duration | Status |
|-------|--------|--------|---------|----------|--------|
`;

    for (const result of this.results) {
      const status = result.failed === 0 ? '✅ Pass' : '❌ Fail';
      markdown += `| ${result.suite} | ${result.passed} | ${result.failed} | ${result.skipped} | ${result.duration} | ${status} |\n`;
    }

    // Add coverage section if available
    const coverageResults = this.results.filter(r => r.coverage);
    if (coverageResults.length > 0) {
      markdown += `
## Code Coverage

| Suite | Statements | Branches | Functions | Lines |
|-------|------------|----------|-----------|-------|
`;

      for (const result of coverageResults) {
        if (result.coverage) {
          markdown += `| ${result.suite} | ${result.coverage.statements}% | ${result.coverage.branches}% | ${result.coverage.functions}% | ${result.coverage.lines}% |\n`;
        }
      }
    }

    // Add recommendations
    markdown += `
## Recommendations
`;

    if (totalFailed > 0) {
      markdown += `
⚠️ **Action Required**: ${totalFailed} test(s) are failing. Please review and fix before deployment.
`;
    }

    if (passRate < 100) {
      markdown += `
📊 **Test Coverage**: Current pass rate is ${passRate.toFixed(1)}%. Target is 100%.
`;
    } else {
      markdown += `
✅ **All tests passing!** The codebase is ready for deployment.
`;
    }

    markdown += `
## Test Command Reference

\`\`\`bash
# Run all tests with coverage
npm run test:cov

# Run unit tests only
npm run test:unit

# Run integration tests
npm run test:integration

# Run e2e tests
npm run test:e2e

# Generate this report
npm run test:report
\`\`\`

---
*Report generated automatically on ${date} at ${time}*
`;

    return markdown;
  }

  /**
   * Main execution method
   */
  run(): void {
    console.log('🚀 Starting Test Report Generation...\n');

    // Run different test suites
    // Note: Adjust commands based on actual npm scripts
    const testSuites = [
      { name: 'Unit Tests', command: 'npm run test:unit --silent' },
      // { name: 'Integration Tests', command: 'npm run test:integration --silent' },
      // { name: 'E2E Tests', command: 'npm run test:e2e --silent' },
    ];

    for (const suite of testSuites) {
      try {
        const result = this.runTestSuite(suite.name, suite.command);
        this.results.push(result);
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        console.error(`❌ Error running ${suite.name}:`, errorMessage);
        // Continue with other suites
      }
    }

    // Generate report
    const markdown = this.generateMarkdown();

    // Save report
    const filename = `${this.timestamp}-test-report.md`;
    const filepath = path.join(this.outputDir, filename);

    fs.writeFileSync(filepath, markdown);

    console.log(`
✨ Test report generated successfully!
📄 Report saved to: ${filepath}
    `);

    // Also save as latest.md for easy access
    const latestPath = path.join(this.outputDir, 'latest-test-report.md');
    fs.writeFileSync(latestPath, markdown);

    // Exit with error code if tests failed
    const totalFailed = this.results.reduce((sum, r) => sum + r.failed, 0);
    if (totalFailed > 0) {
      console.error(
        `\n⚠️ ${totalFailed} tests failed. Check the report for details.`,
      );
      process.exit(1);
    }
  }
}

// Execute if run directly
if (require.main === module) {
  const generator = new TestReportGenerator();
  try {
    generator.run();
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('Fatal error:', errorMessage);
    process.exit(1);
  }
}
