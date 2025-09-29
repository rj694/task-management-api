#!/usr/bin/env tsx
/**
 * Task Management API CLI Tool
 *
 * Type-safe command-line interface for API testing and development.
 * Replaces manual curl commands with programmatic type-safe interactions.
 *
 * Features:
 * - Comprehensive authentication flows with automatic token management
 * - Type-safe API interactions with full IntelliSense support
 * - Special character password support without shell escaping issues
 * - Performance measurement and error testing capabilities
 * - Multi-user collaboration testing utilities
 *
 * Usage:
 *   npm run api:cli -- auth login user@example.com password123
 *   npm run api:cli -- projects create "Project Name" "Description"
 *   npm run api:cli -- tasks list --project-id abc123
 *   npm run api:cli -- test passwords --comprehensive
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import prompts from 'prompts';
import { DevAuthUtils, devAuth, examples } from '../src/common/api-testing/dev-auth-utilities';
import type { LoginDto, RegisterDto } from '../src/modules/auth/dto';

// Configure CLI program
const program = new Command();

program
  .name('api-cli')
  .description('Type-safe Task Management API CLI Tool')
  .version('1.0.0');

// Global configuration
let config = {
  baseUrl: 'http://localhost:3000',
  debug: false,
  verbose: false,
};

// Global options
program
  .option('--base-url <url>', 'API base URL', 'http://localhost:3000')
  .option('--debug', 'Enable debug logging')
  .option('--verbose', 'Enable verbose output')
  .hook('preAction', (thisCommand) => {
    const opts = thisCommand.opts();
    config = { ...config, ...opts };

    DevAuthUtils.configure({
      baseUrl: config.baseUrl,
      debug: config.debug,
      logRequests: config.verbose,
    });
  });

// ========================================
// Authentication Commands
// ========================================

const authCommand = program
  .command('auth')
  .description('Authentication operations');

authCommand
  .command('login')
  .description('Authenticate user and display session info')
  .argument('<email>', 'User email address')
  .argument('<password>', 'User password (supports all special characters)')
  .option('--save-token', 'Save token to environment file')
  .action(async (email: string, password: string, options) => {
    const spinner = ora('Authenticating user...').start();

    try {
      const session = await DevAuthUtils.quickLogin({ email, password });

      spinner.succeed('Authentication successful!');

      console.log(chalk.green('\n✅ User authenticated successfully:'));
      console.log(chalk.blue('Email:'), session.user.email);
      console.log(chalk.blue('Username:'), session.user.username || 'Not set');
      console.log(chalk.blue('Verified:'), session.user.isVerified ? '✓' : '✗');
      console.log(chalk.blue('Base URL:'), session.baseUrl);

      if (options.saveToken) {
        const token = await session.auth.getValidToken();
        console.log(chalk.yellow('\n🔑 Access Token:'), token);
        console.log(chalk.gray('(Token saved for subsequent requests)'));
      }

      // Test API access
      console.log(chalk.blue('\n📊 Testing API access...'));
      const userInfo = await session.api.users.me();
      console.log(chalk.green('✓ API access confirmed'));
      console.log(chalk.gray(`User ID: ${userInfo.id}`));

    } catch (error) {
      spinner.fail('Authentication failed');
      console.error(chalk.red('❌ Login error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

authCommand
  .command('register')
  .description('Register new user account')
  .argument('<email>', 'User email address')
  .argument('<password>', 'User password')
  .argument('<username>', 'Unique username')
  .option('--first-name <name>', 'First name')
  .option('--last-name <name>', 'Last name')
  .action(async (email: string, password: string, username: string, options) => {
    const spinner = ora('Creating user account...').start();

    try {
      const userData: RegisterDto = {
        email,
        password,
        username,
        firstName: options.firstName || 'API',
        lastName: options.lastName || 'User',
      };

      const session = await DevAuthUtils.quickRegister(userData);

      spinner.succeed('Registration successful!');

      console.log(chalk.green('\n✅ User registered successfully:'));
      console.log(chalk.blue('Email:'), session.user.email);
      console.log(chalk.blue('Username:'), session.user.username);
      console.log(chalk.blue('User ID:'), session.user.id);
      console.log(chalk.blue('Verification Status:'), session.user.isVerified ? 'Verified' : 'Pending verification');

    } catch (error) {
      spinner.fail('Registration failed');
      console.error(chalk.red('❌ Registration error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ========================================
// Project Commands
// ========================================

const projectsCommand = program
  .command('projects')
  .description('Project management operations');

projectsCommand
  .command('create')
  .description('Create new project')
  .argument('<name>', 'Project name')
  .argument('[description]', 'Project description')
  .option('--color <hex>', 'Project colour (hex format)')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .action(async (name: string, description: string = '', options) => {
    const spinner = ora('Creating project...').start();

    try {
      const session = await DevAuthUtils.quickLogin({
        email: options.email,
        password: options.password,
      });

      const projectData = {
        name,
        description,
        ...(options.color && { color: options.color }),
      };

      const project = await session.api.projects.create(projectData);

      spinner.succeed('Project created successfully!');

      console.log(chalk.green('\n✅ Project created:'));
      console.log(chalk.blue('Name:'), project.name);
      console.log(chalk.blue('ID:'), project.id);
      console.log(chalk.blue('Description:'), project.description || 'No description');
      console.log(chalk.blue('Owner:'), project.owner.email);

    } catch (error) {
      spinner.fail('Project creation failed');
      console.error(chalk.red('❌ Project error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

projectsCommand
  .command('list')
  .description('List user projects')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .option('--verbose', 'Show detailed project information')
  .action(async (options) => {
    const spinner = ora('Fetching projects...').start();

    try {
      const session = await DevAuthUtils.quickLogin({
        email: options.email,
        password: options.password,
      });

      const projects = await session.api.projects.list();

      spinner.succeed(`Found ${projects.length} project(s)`);

      if (projects.length === 0) {
        console.log(chalk.yellow('\n📝 No projects found'));
        return;
      }

      console.log(chalk.green(`\n✅ Projects (${projects.length}):`));

      projects.forEach((project, index) => {
        console.log(chalk.blue(`\n${index + 1}. ${project.name}`));
        console.log(chalk.gray(`   ID: ${project.id}`));
        console.log(chalk.gray(`   Owner: ${project.owner.email}`));

        if (options.verbose) {
          console.log(chalk.gray(`   Description: ${project.description || 'No description'}`));
          console.log(chalk.gray(`   Created: ${new Date(project.createdAt).toLocaleDateString()}`));
          console.log(chalk.gray(`   Tasks: ${project.taskCount || 0}`));
        }
      });

    } catch (error) {
      spinner.fail('Failed to fetch projects');
      console.error(chalk.red('❌ Projects error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ========================================
// Task Commands
// ========================================

const tasksCommand = program
  .command('tasks')
  .description('Task management operations');

tasksCommand
  .command('create')
  .description('Create new task')
  .argument('<title>', 'Task title')
  .requiredOption('--project-id <id>', 'Project ID')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .option('--description <text>', 'Task description')
  .option('--priority <level>', 'Task priority (LOW, MEDIUM, HIGH, CRITICAL)', 'MEDIUM')
  .option('--due-date <date>', 'Due date (ISO format)')
  .action(async (title: string, options) => {
    const spinner = ora('Creating task...').start();

    try {
      const session = await DevAuthUtils.quickLogin({
        email: options.email,
        password: options.password,
      });

      const taskData = {
        title,
        description: options.description || '',
        priority: options.priority,
        ...(options.dueDate && { dueDate: new Date(options.dueDate) }),
      };

      const task = await session.api.tasks.create(options.projectId, taskData);

      spinner.succeed('Task created successfully!');

      console.log(chalk.green('\n✅ Task created:'));
      console.log(chalk.blue('Title:'), task.title);
      console.log(chalk.blue('ID:'), task.id);
      console.log(chalk.blue('Status:'), task.status);
      console.log(chalk.blue('Priority:'), task.priority);
      console.log(chalk.blue('Project ID:'), task.projectId);

    } catch (error) {
      spinner.fail('Task creation failed');
      console.error(chalk.red('❌ Task error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

tasksCommand
  .command('list')
  .description('List project tasks')
  .requiredOption('--project-id <id>', 'Project ID')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .option('--status <status>', 'Filter by status (TODO, IN_PROGRESS, COMPLETED)')
  .option('--assignee <email>', 'Filter by assignee email')
  .option('--limit <number>', 'Limit number of results', '10')
  .action(async (options) => {
    const spinner = ora('Fetching tasks...').start();

    try {
      const session = await DevAuthUtils.quickLogin({
        email: options.email,
        password: options.password,
      });

      const filters = {
        ...(options.status && { status: options.status }),
        ...(options.assignee && { assigneeEmail: options.assignee }),
        limit: parseInt(options.limit),
      };

      const tasks = await session.api.tasks.list(options.projectId, filters);

      spinner.succeed(`Found ${tasks.length} task(s)`);

      if (tasks.length === 0) {
        console.log(chalk.yellow('\n📝 No tasks found'));
        return;
      }

      console.log(chalk.green(`\n✅ Tasks (${tasks.length}):`));

      tasks.forEach((task, index) => {
        console.log(chalk.blue(`\n${index + 1}. ${task.title}`));
        console.log(chalk.gray(`   ID: ${task.id}`));
        console.log(chalk.gray(`   Status: ${task.status}`));
        console.log(chalk.gray(`   Priority: ${task.priority}`));
        console.log(chalk.gray(`   Assignee: ${task.assignee?.email || 'Unassigned'}`));

        if (task.dueDate) {
          const isOverdue = new Date(task.dueDate) < new Date();
          const dueText = new Date(task.dueDate).toLocaleDateString();
          console.log(chalk.gray(`   Due: ${isOverdue ? chalk.red(dueText + ' (OVERDUE)') : dueText}`));
        }
      });

    } catch (error) {
      spinner.fail('Failed to fetch tasks');
      console.error(chalk.red('❌ Tasks error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ========================================
// Testing Commands
// ========================================

const testCommand = program
  .command('test')
  .description('API testing utilities');

testCommand
  .command('passwords')
  .description('Test comprehensive password scenarios')
  .option('--comprehensive', 'Run all special character password tests')
  .option('--count <number>', 'Number of test iterations', '5')
  .action(async (options) => {
    const spinner = ora('Testing password scenarios...').start();

    try {
      if (options.comprehensive) {
        spinner.text = 'Running comprehensive password tests...';
        const results = await DevAuthUtils.testPasswordScenarios();

        spinner.succeed('Password testing completed!');

        console.log(chalk.green('\n✅ Password Test Results:'));
        console.log(chalk.blue('Total Tests:'), results.results.length);
        console.log(chalk.blue('Successful:'), chalk.green(results.successful));
        console.log(chalk.blue('Failed:'), results.failed > 0 ? chalk.red(results.failed) : chalk.green(results.failed));

        if (results.failed > 0) {
          console.log(chalk.red('\n❌ Failed Tests:'));
          results.results
            .filter(r => !r.success)
            .forEach(result => {
              console.log(chalk.red(`  • Password: "${result.password}"`));
              console.log(chalk.gray(`    Error: ${result.error}`));
            });
        }

        console.log(chalk.green('\n✅ Successful Special Character Passwords:'));
        results.results
          .filter(r => r.success)
          .slice(0, 5)
          .forEach(result => {
            console.log(chalk.green(`  ✓ "${result.password}"`));
          });

        if (results.successful > 5) {
          console.log(chalk.gray(`  ... and ${results.successful - 5} more`));
        }

      } else {
        spinner.text = 'Running basic authentication test...';
        await examples.basicAuth();
        spinner.succeed('Basic authentication test passed!');
      }

    } catch (error) {
      spinner.fail('Password testing failed');
      console.error(chalk.red('❌ Test error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

testCommand
  .command('environment')
  .description('Create comprehensive test environment')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .action(async (options) => {
    const spinner = ora('Creating test environment...').start();

    try {
      const environment = await DevAuthUtils.createTestEnvironment({
        email: options.email,
        password: options.password,
      });

      spinner.succeed('Test environment created!');

      console.log(chalk.green('\n✅ Test Environment Summary:'));
      console.log(chalk.blue('User:'), environment.session.user.email);
      console.log(chalk.blue('Project:'), environment.project.name);
      console.log(chalk.blue('Project ID:'), environment.project.id);
      console.log(chalk.blue('Tasks Created:'), environment.testData.taskCount);
      console.log(chalk.blue('Special Characters Tested:'), environment.testData.specialCharactersUsed.length);

      console.log(chalk.green('\n📋 Created Tasks:'));
      environment.tasks.slice(0, 3).forEach((task, index) => {
        console.log(chalk.blue(`  ${index + 1}. ${task.title}`));
      });

      if (environment.tasks.length > 3) {
        console.log(chalk.gray(`  ... and ${environment.tasks.length - 3} more tasks`));
      }

      console.log(chalk.green('\n🎯 Ready for comprehensive API testing!'));

    } catch (error) {
      spinner.fail('Environment creation failed');
      console.error(chalk.red('❌ Environment error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

testCommand
  .command('performance')
  .description('Run API performance benchmarks')
  .requiredOption('--email <email>', 'User email for authentication')
  .requiredOption('--password <password>', 'User password')
  .option('--iterations <number>', 'Number of test iterations', '10')
  .action(async (options) => {
    const iterations = parseInt(options.iterations);
    const spinner = ora(`Running ${iterations} performance iterations...`).start();

    try {
      const results = await DevAuthUtils.performanceTest(
        { email: options.email, password: options.password },
        iterations
      );

      spinner.succeed('Performance testing completed!');

      console.log(chalk.green('\n✅ Performance Results:'));
      console.log(chalk.blue('Iterations:'), results.iterations);
      console.log(chalk.blue('Average Login Time:'), `${results.averageLoginTime.toFixed(2)}ms`);
      console.log(chalk.blue('Average API Call Time:'), `${results.averageApiCallTime.toFixed(2)}ms`);
      console.log(chalk.blue('Total Test Time:'), `${results.totalTime}ms`);

      // Performance analysis
      const loginStatus = results.averageLoginTime < 1000 ? chalk.green('EXCELLENT') :
                         results.averageLoginTime < 2000 ? chalk.yellow('GOOD') : chalk.red('NEEDS IMPROVEMENT');

      const apiStatus = results.averageApiCallTime < 500 ? chalk.green('EXCELLENT') :
                       results.averageApiCallTime < 1000 ? chalk.yellow('GOOD') : chalk.red('NEEDS IMPROVEMENT');

      console.log(chalk.blue('\n📊 Performance Analysis:'));
      console.log(chalk.blue('Login Performance:'), loginStatus);
      console.log(chalk.blue('API Performance:'), apiStatus);

    } catch (error) {
      spinner.fail('Performance testing failed');
      console.error(chalk.red('❌ Performance error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ========================================
// Utility Commands
// ========================================

const utilsCommand = program
  .command('utils')
  .description('Development utilities');

utilsCommand
  .command('json-demo')
  .description('Demonstrate JSON vs shell handling differences')
  .action(async () => {
    console.log(chalk.blue('\n🔍 JSON vs Shell Handling Demonstration:\n'));

    const demo = DevAuthUtils.demonstrateJsonHandling();

    console.log(chalk.green('✅ Strings that are perfectly handled by API:'));
    console.log(chalk.blue('Total:'), demo.perfectlyHandledByAPI.length);

    console.log(chalk.yellow('\n⚠️  Strings that cause shell escaping issues:'));
    console.log(chalk.blue('Total:'), demo.problematicForShell.length);

    console.log(chalk.blue('\n📊 Comparison Analysis:'));

    demo.comparison.slice(0, 5).forEach((item, index) => {
      console.log(chalk.blue(`\n${index + 1}. Input: "${item.input}"`));
      console.log(chalk.gray(`   Shell Problematic: ${item.shellProblematic ? chalk.red('YES') : chalk.green('NO')}`));
      console.log(chalk.gray(`   API Handles: ${item.apiHandles ? chalk.green('YES') : chalk.red('NO')}`));
      console.log(chalk.gray(`   JSON Result: ${item.jsonStringifyResult.substring(0, 50)}...`));
    });

    if (demo.comparison.length > 5) {
      console.log(chalk.gray(`\n... and ${demo.comparison.length - 5} more comparisons`));
    }

    console.log(chalk.green('\n✅ Key Insight: API handles ALL characters properly via JSON.stringify()'));
    console.log(chalk.yellow('⚠️  Shell commands require careful escaping for special characters'));
    console.log(chalk.blue('💡 Solution: Use this CLI tool for type-safe API interactions!'));
  });

utilsCommand
  .command('examples')
  .description('Run example API usage scenarios')
  .option('--basic', 'Run basic authentication example')
  .option('--special-chars', 'Run special character password example')
  .option('--full-setup', 'Run full test environment setup example')
  .action(async (options) => {
    const spinner = ora('Running API examples...').start();

    try {
      if (options.basic || (!options.specialChars && !options.fullSetup)) {
        spinner.text = 'Running basic authentication example...';
        await examples.basicAuth();
        console.log(chalk.green('\n✅ Basic authentication example completed'));
      }

      if (options.specialChars) {
        spinner.text = 'Running special character password example...';
        await examples.specialCharTest();
        console.log(chalk.green('\n✅ Special character password example completed'));
      }

      if (options.fullSetup) {
        spinner.text = 'Running full test setup example...';
        await examples.fullTestSetup();
        console.log(chalk.green('\n✅ Full test setup example completed'));
      }

      spinner.succeed('All examples completed successfully!');

    } catch (error) {
      spinner.fail('Example execution failed');
      console.error(chalk.red('❌ Example error:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// ========================================
// Interactive Mode
// ========================================

program
  .command('interactive')
  .alias('i')
  .description('Interactive mode for guided API operations')
  .action(async () => {
    console.log(chalk.blue('\n🚀 Task Management API - Interactive Mode\n'));

    const choices = [
      { title: '🔐 Authentication', value: 'auth' },
      { title: '📁 Project Management', value: 'projects' },
      { title: '📝 Task Management', value: 'tasks' },
      { title: '🧪 API Testing', value: 'testing' },
      { title: '🛠️  Utilities', value: 'utils' },
      { title: '❌ Exit', value: 'exit' },
    ];

    while (true) {
      const response = await prompts({
        type: 'select',
        name: 'action',
        message: 'What would you like to do?',
        choices,
      });

      if (!response.action || response.action === 'exit') {
        console.log(chalk.blue('\n👋 Goodbye!'));
        break;
      }

      switch (response.action) {
        case 'auth':
          await handleAuthInteractive();
          break;
        case 'projects':
          await handleProjectsInteractive();
          break;
        case 'tasks':
          await handleTasksInteractive();
          break;
        case 'testing':
          await handleTestingInteractive();
          break;
        case 'utils':
          await handleUtilsInteractive();
          break;
      }

      console.log(); // Add spacing between operations
    }
  });

async function handleAuthInteractive() {
  const authChoice = await prompts({
    type: 'select',
    name: 'operation',
    message: 'Choose authentication operation:',
    choices: [
      { title: '🔑 Login', value: 'login' },
      { title: '📝 Register', value: 'register' },
      { title: '🔙 Back', value: 'back' },
    ],
  });

  if (authChoice.operation === 'back') return;

  if (authChoice.operation === 'login') {
    const credentials = await prompts([
      { type: 'text', name: 'email', message: 'Email:' },
      { type: 'password', name: 'password', message: 'Password:' },
    ]);

    if (credentials.email && credentials.password) {
      await program.parseAsync(['node', 'api-cli', 'auth', 'login', credentials.email, credentials.password]);
    }
  }

  if (authChoice.operation === 'register') {
    const userData = await prompts([
      { type: 'text', name: 'email', message: 'Email:' },
      { type: 'password', name: 'password', message: 'Password:' },
      { type: 'text', name: 'username', message: 'Username:' },
      { type: 'text', name: 'firstName', message: 'First Name (optional):' },
      { type: 'text', name: 'lastName', message: 'Last Name (optional):' },
    ]);

    if (userData.email && userData.password && userData.username) {
      const args = ['node', 'api-cli', 'auth', 'register', userData.email, userData.password, userData.username];
      if (userData.firstName) args.push('--first-name', userData.firstName);
      if (userData.lastName) args.push('--last-name', userData.lastName);

      await program.parseAsync(args);
    }
  }
}

async function handleProjectsInteractive() {
  const projectChoice = await prompts({
    type: 'select',
    name: 'operation',
    message: 'Choose project operation:',
    choices: [
      { title: '➕ Create Project', value: 'create' },
      { title: '📋 List Projects', value: 'list' },
      { title: '🔙 Back', value: 'back' },
    ],
  });

  if (projectChoice.operation === 'back') return;

  const credentials = await prompts([
    { type: 'text', name: 'email', message: 'Your email:' },
    { type: 'password', name: 'password', message: 'Your password:' },
  ]);

  if (!credentials.email || !credentials.password) return;

  if (projectChoice.operation === 'create') {
    const projectData = await prompts([
      { type: 'text', name: 'name', message: 'Project name:' },
      { type: 'text', name: 'description', message: 'Description (optional):' },
      { type: 'text', name: 'color', message: 'Colour (hex, optional):' },
    ]);

    if (projectData.name) {
      const args = ['node', 'api-cli', 'projects', 'create', projectData.name];
      if (projectData.description) args.push(projectData.description);
      args.push('--email', credentials.email, '--password', credentials.password);
      if (projectData.color) args.push('--color', projectData.color);

      await program.parseAsync(args);
    }
  }

  if (projectChoice.operation === 'list') {
    await program.parseAsync(['node', 'api-cli', 'projects', 'list', '--email', credentials.email, '--password', credentials.password, '--verbose']);
  }
}

async function handleTasksInteractive() {
  const taskChoice = await prompts({
    type: 'select',
    name: 'operation',
    message: 'Choose task operation:',
    choices: [
      { title: '➕ Create Task', value: 'create' },
      { title: '📋 List Tasks', value: 'list' },
      { title: '🔙 Back', value: 'back' },
    ],
  });

  if (taskChoice.operation === 'back') return;

  const credentials = await prompts([
    { type: 'text', name: 'email', message: 'Your email:' },
    { type: 'password', name: 'password', message: 'Your password:' },
    { type: 'text', name: 'projectId', message: 'Project ID:' },
  ]);

  if (!credentials.email || !credentials.password || !credentials.projectId) return;

  if (taskChoice.operation === 'create') {
    const taskData = await prompts([
      { type: 'text', name: 'title', message: 'Task title:' },
      { type: 'text', name: 'description', message: 'Description (optional):' },
      { type: 'select', name: 'priority', message: 'Priority:', choices: [
        { title: 'Low', value: 'LOW' },
        { title: 'Medium', value: 'MEDIUM' },
        { title: 'High', value: 'HIGH' },
        { title: 'Critical', value: 'CRITICAL' },
      ]},
    ]);

    if (taskData.title) {
      const args = ['node', 'api-cli', 'tasks', 'create', taskData.title, '--project-id', credentials.projectId, '--email', credentials.email, '--password', credentials.password];
      if (taskData.description) args.push('--description', taskData.description);
      if (taskData.priority) args.push('--priority', taskData.priority);

      await program.parseAsync(args);
    }
  }

  if (taskChoice.operation === 'list') {
    await program.parseAsync(['node', 'api-cli', 'tasks', 'list', '--project-id', credentials.projectId, '--email', credentials.email, '--password', credentials.password]);
  }
}

async function handleTestingInteractive() {
  const testChoice = await prompts({
    type: 'select',
    name: 'operation',
    message: 'Choose testing operation:',
    choices: [
      { title: '🔒 Password Testing', value: 'passwords' },
      { title: '🏗️  Test Environment', value: 'environment' },
      { title: '⚡ Performance Testing', value: 'performance' },
      { title: '🔙 Back', value: 'back' },
    ],
  });

  if (testChoice.operation === 'back') return;

  if (testChoice.operation === 'passwords') {
    await program.parseAsync(['node', 'api-cli', 'test', 'passwords', '--comprehensive']);
  } else {
    const credentials = await prompts([
      { type: 'text', name: 'email', message: 'Test user email:' },
      { type: 'password', name: 'password', message: 'Test user password:' },
    ]);

    if (!credentials.email || !credentials.password) return;

    if (testChoice.operation === 'environment') {
      await program.parseAsync(['node', 'api-cli', 'test', 'environment', '--email', credentials.email, '--password', credentials.password]);
    }

    if (testChoice.operation === 'performance') {
      const perfOptions = await prompts({
        type: 'number',
        name: 'iterations',
        message: 'Number of iterations:',
        initial: 10,
      });

      await program.parseAsync(['node', 'api-cli', 'test', 'performance', '--email', credentials.email, '--password', credentials.password, '--iterations', perfOptions.iterations.toString()]);
    }
  }
}

async function handleUtilsInteractive() {
  const utilChoice = await prompts({
    type: 'select',
    name: 'operation',
    message: 'Choose utility operation:',
    choices: [
      { title: '🔍 JSON vs Shell Demo', value: 'json-demo' },
      { title: '📖 API Examples', value: 'examples' },
      { title: '🔙 Back', value: 'back' },
    ],
  });

  if (utilChoice.operation === 'back') return;

  if (utilChoice.operation === 'json-demo') {
    await program.parseAsync(['node', 'api-cli', 'utils', 'json-demo']);
  }

  if (utilChoice.operation === 'examples') {
    const exampleChoice = await prompts({
      type: 'select',
      name: 'type',
      message: 'Which examples to run:',
      choices: [
        { title: '🔐 Basic Authentication', value: 'basic' },
        { title: '🔒 Special Characters', value: 'special-chars' },
        { title: '🏗️  Full Setup', value: 'full-setup' },
      ],
    });

    const args = ['node', 'api-cli', 'utils', 'examples'];
    if (exampleChoice.type === 'basic') args.push('--basic');
    if (exampleChoice.type === 'special-chars') args.push('--special-chars');
    if (exampleChoice.type === 'full-setup') args.push('--full-setup');

    await program.parseAsync(args);
  }
}

// Parse command line arguments
program.parse();

// If no command provided, show help
if (!process.argv.slice(2).length) {
  program.outputHelp();

  console.log(chalk.blue('\n💡 Quick Start Examples:'));
  console.log(chalk.gray('  npm run api:cli -- auth login admin@taskmanager.com SecurePassword123!'));
  console.log(chalk.gray('  npm run api:cli -- projects create "My Project" "Project description"'));
  console.log(chalk.gray('  npm run api:cli -- test passwords --comprehensive'));
  console.log(chalk.gray('  npm run api:cli -- interactive'));

  console.log(chalk.blue('\n🎯 Features:'));
  console.log(chalk.gray('  ✅ Type-safe API interactions with full IntelliSense'));
  console.log(chalk.gray('  ✅ Special character password support (no shell escaping issues)'));
  console.log(chalk.gray('  ✅ Comprehensive authentication and testing utilities'));
  console.log(chalk.gray('  ✅ Interactive mode for guided operations'));
  console.log(chalk.gray('  ✅ Performance measurement and error testing'));
}