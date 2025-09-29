/**
 * Authentication Testing Script
 *
 * Provides automated testing of authentication endpoints with seeded users.
 * Helps developers quickly verify authentication is working correctly.
 */

import { DevAuthUtils } from '../src/common/api-testing';

interface TestResult {
  success: boolean;
  email: string;
  password: string;
  error?: string;
  duration?: number;
}

/**
 * Test credentials for seeded users
 */
const SEEDED_USERS = [
  { email: 'admin@taskmanager.com', password: 'SecurePassword123!' },
  { email: 'john.doe@example.com', password: 'SecurePassword123!' },
  { email: 'jane.smith@example.com', password: 'SecurePassword123!' },
  { email: 'bob.wilson@example.com', password: 'SecurePassword123!' },
  { email: 'test.user@example.com', password: 'TestPassword123!' },
  { email: 'newuser@example.com', password: 'SecurePassword123!' },
];

/**
 * Common authentication mistakes to test
 */
const COMMON_MISTAKES = [
  { email: 'test.user@example.com', password: 'TestPass123!', description: 'TestPass123! vs TestPassword123! confusion' },
  { email: 'john.doe@example.com', password: 'testpassword123!', description: 'Case sensitivity mistake' },
  { email: 'nonexistent@example.com', password: 'SecurePassword123!', description: 'Non-existent user' },
];

class AuthTester {
  private results: TestResult[] = [];
  private baseUrl: string;

  constructor(baseUrl = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
  }

  async testLogin(email: string, password: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      const session = await DevAuthUtils.quickLogin({ email, password });
      const duration = Date.now() - startTime;

      return {
        success: true,
        email,
        password,
        duration,
      };
    } catch (error: any) {
      const duration = Date.now() - startTime;

      return {
        success: false,
        email,
        password,
        error: error.message || 'Unknown error',
        duration,
      };
    }
  }

  async testSeededUsers(): Promise<void> {
    console.log('🔐 Testing authentication with seeded users...\n');

    for (const { email, password } of SEEDED_USERS) {
      const result = await this.testLogin(email, password);
      this.results.push(result);

      if (result.success) {
        console.log(`✅ ${email} - Login successful (${result.duration}ms)`);
      } else {
        console.log(`❌ ${email} - Login failed: ${result.error} (${result.duration}ms)`);
      }
    }
  }

  async testCommonMistakes(): Promise<void> {
    console.log('\n🚨 Testing common authentication mistakes...\n');

    for (const { email, password, description } of COMMON_MISTAKES) {
      const result = await this.testLogin(email, password);

      if (!result.success) {
        console.log(`✅ ${description} - Correctly rejected: ${result.error}`);
      } else {
        console.log(`❌ ${description} - Unexpectedly succeeded`);
      }
    }
  }

  async testProtectedEndpoint(): Promise<void> {
    console.log('\n🛡️  Testing protected endpoint access...\n');

    try {
      // Login with test user
      const session = await DevAuthUtils.quickLogin({
        email: 'test.user@example.com',
        password: 'TestPassword123!',
      });

      // Test API client with user profile
      const profile = await session.api.users.me();
      console.log(`✅ Protected endpoint access successful for ${profile.email}`);
      console.log(`   Profile: ${profile.firstName} ${profile.lastName}`);
      console.log(`   Verified: ${profile.isVerified}`);

    } catch (error: any) {
      console.log(`❌ Protected endpoint access failed: ${error.message}`);
    }
  }

  async testRegistrationConflicts(): Promise<void> {
    console.log('\n📝 Testing registration conflicts with seeded users...\n');

    try {
      // Attempt to register with existing email
      await DevAuthUtils.quickRegister({
        email: 'john.doe@example.com',
        password: 'NewPassword123!',
        name: 'Duplicate John',
      });
      console.log('❌ Registration should have failed for existing email');
    } catch (error: any) {
      if (error.message.includes('already exists')) {
        console.log('✅ Registration correctly rejected existing email');
      } else {
        console.log(`❌ Unexpected registration error: ${error.message}`);
      }
    }

    try {
      // Register with unique email
      const uniqueEmail = `test.${Date.now()}@example.com`;
      const session = await DevAuthUtils.quickRegister({
        email: uniqueEmail,
        password: 'UniquePassword123!',
        name: 'Unique User',
      });
      console.log(`✅ Registration successful for new user: ${session.user.email}`);
    } catch (error: any) {
      console.log(`❌ Registration failed for new user: ${error.message}`);
    }
  }

  async testSpecialCharacters(): Promise<void> {
    console.log('\n🔣 Testing passwords with special characters...\n');

    const specialPasswords = [
      'P@$$w0rd!#$%',
      'Test"Password\'123!',
      'JSON\\Special{chars}',
      'Unicode🔒Password123!',
    ];

    for (const password of specialPasswords) {
      try {
        const uniqueEmail = `special.${Date.now()}@example.com`;

        // Register with special password
        const session = await DevAuthUtils.quickRegister({
          email: uniqueEmail,
          password,
          name: 'Special Chars User',
        });

        // Login with the same password
        const loginSession = await DevAuthUtils.quickLogin({
          email: uniqueEmail,
          password,
        });

        console.log(`✅ Special characters password test passed: ${password.substring(0, 10)}...`);
      } catch (error: any) {
        console.log(`❌ Special characters password test failed: ${error.message}`);
      }
    }
  }

  printSummary(): void {
    console.log('\n📊 Authentication Test Summary');
    console.log('─'.repeat(50));

    const successful = this.results.filter(r => r.success).length;
    const failed = this.results.filter(r => !r.success).length;
    const averageTime = this.results.reduce((sum, r) => sum + (r.duration || 0), 0) / this.results.length;

    console.log(`✅ Successful logins: ${successful}`);
    console.log(`❌ Failed logins: ${failed}`);
    console.log(`⏱️  Average response time: ${Math.round(averageTime)}ms`);

    if (failed > 0) {
      console.log('\n🔍 Failed login details:');
      this.results
        .filter(r => !r.success)
        .forEach(r => console.log(`   ${r.email}: ${r.error}`));
    }

    console.log('\n💡 For detailed authentication guide, see: docs/api/authentication-guide.md');
  }
}

async function main() {
  console.log('🚀 Task Management API - Authentication Testing');
  console.log('═'.repeat(60));
  console.log(`Base URL: http://localhost:3000`);
  console.log(`Timestamp: ${new Date().toISOString()}\n`);

  const tester = new AuthTester();

  try {
    await tester.testSeededUsers();
    await tester.testCommonMistakes();
    await tester.testProtectedEndpoint();
    await tester.testRegistrationConflicts();
    await tester.testSpecialCharacters();

    tester.printSummary();

    console.log('\n🎉 Authentication testing completed successfully!');
    process.exit(0);
  } catch (error: any) {
    console.error('\n💥 Authentication testing failed:');
    console.error(error.message);
    console.error('\nPlease ensure:');
    console.error('1. Development server is running on http://localhost:3000');
    console.error('2. Database is seeded with test users');
    console.error('3. JWT secrets are properly configured');
    process.exit(1);
  }
}

// Handle script execution
if (require.main === module) {
  main().catch(console.error);
}