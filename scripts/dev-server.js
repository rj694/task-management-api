#!/usr/bin/env node

/**
 * Development Server Management Script
 *
 * This script provides enhanced development server management with:
 * - Automatic port conflict detection and resolution
 * - Instance cleanup and management
 * - Better developer experience for handling multiple server instances
 *
 * Usage:
 *   node scripts/dev-server.js [options]
 *   npm run dev:server [-- options]
 *
 * Options:
 *   --port <number>     Specify port (default: 3000)
 *   --force             Force start even with conflicts
 *   --cleanup           Clean up stale instances before starting
 *   --kill-conflicts    Automatically kill conflicting processes
 *   --help              Show this help message
 */

const { spawn, exec } = require('child_process');
const net = require('net');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');

// Configuration
const DEFAULT_PORT = 3000;
const PID_DIRECTORY = path.join(os.tmpdir(), 'task-management-api');
const PID_FILE = path.join(PID_DIRECTORY, 'server.pid');

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    port: DEFAULT_PORT,
    force: false,
    cleanup: false,
    killConflicts: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--port':
        options.port = parseInt(args[++i], 10);
        if (isNaN(options.port)) {
          console.error('❌ Invalid port number');
          process.exit(1);
        }
        break;
      case '--force':
        options.force = true;
        break;
      case '--cleanup':
        options.cleanup = true;
        break;
      case '--kill-conflicts':
        options.killConflicts = true;
        break;
      case '--help':
        options.help = true;
        break;
      default:
        console.error(`❌ Unknown option: ${args[i]}`);
        process.exit(1);
    }
  }

  return options;
}

/**
 * Display help information
 */
function showHelp() {
  console.log(`
🚀 Development Server Management Tool

Usage:
  node scripts/dev-server.js [options]
  npm run dev:server [-- options]

Options:
  --port <number>     Specify port (default: 3000)
  --force             Force start even with conflicts
  --cleanup           Clean up stale instances before starting
  --kill-conflicts    Automatically kill conflicting processes
  --help              Show this help message

Examples:
  npm run dev:server                           # Start on default port
  npm run dev:server -- --port 3001           # Start on port 3001
  npm run dev:server -- --cleanup             # Clean up before starting
  npm run dev:server -- --kill-conflicts      # Kill conflicts automatically

Instance Management:
  The server uses PID files for instance tracking in development.
  PID files are stored in: ${PID_DIRECTORY}

Environment Variables:
  PORT                    Server port (default: 3000)
  DATABASE_URL           PostgreSQL connection string (required)
  JWT_SECRET             JWT access token secret (required)
  JWT_REFRESH_SECRET     JWT refresh token secret (required)
  REDIS_URL              Redis connection string (required)
`);
}

/**
 * Check if a port is available
 */
async function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    let resolved = false;

    const timeout = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      server.close();
      resolve(false);
    }, 3000);

    server.listen(port, () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeout);
      server.close(() => resolve(true));
    });

    server.on('error', () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeout);
      resolve(false);
    });
  });
}

/**
 * Find process using a port
 */
async function findProcessOnPort(port) {
  return new Promise((resolve) => {
    const command = process.platform === 'win32'
      ? `netstat -ano | findstr :${port}`
      : `lsof -i :${port} -t | head -1`;

    exec(command, (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(null);
        return;
      }

      if (process.platform === 'win32') {
        const lines = stdout.trim().split('\n');
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 5 && parts[1].includes(`:${port}`)) {
            const pid = parseInt(parts[4], 10);
            if (!isNaN(pid)) {
              resolve({ pid, platform: 'win32' });
              return;
            }
          }
        }
        resolve(null);
      } else {
        const pid = parseInt(stdout.trim(), 10);
        if (!isNaN(pid)) {
          resolve({ pid, platform: 'unix' });
        } else {
          resolve(null);
        }
      }
    });
  });
}

/**
 * Kill a process by PID
 */
async function killProcess(pid) {
  return new Promise((resolve) => {
    const command = process.platform === 'win32'
      ? `taskkill /F /PID ${pid}`
      : `kill -TERM ${pid}`;

    exec(command, (error) => {
      resolve(!error);
    });
  });
}

/**
 * Clean up stale PID files
 */
async function cleanupStaleInstances() {
  try {
    console.log('🧹 Cleaning up stale instances...');

    const pidFileExists = await fs.access(PID_FILE).then(() => true).catch(() => false);
    if (!pidFileExists) {
      console.log('   No PID file found');
      return;
    }

    const pidData = await fs.readFile(PID_FILE, 'utf-8');
    const instance = JSON.parse(pidData);

    // Check if process is still running
    const isRunning = await new Promise((resolve) => {
      if (process.platform === 'win32') {
        exec(`tasklist /FI "PID eq ${instance.pid}"`, (error, stdout) => {
          resolve(!error && stdout.includes(instance.pid.toString()));
        });
      } else {
        exec(`kill -0 ${instance.pid}`, (error) => {
          resolve(!error);
        });
      }
    });

    if (!isRunning) {
      await fs.unlink(PID_FILE);
      console.log(`   ✅ Removed stale PID file (PID ${instance.pid})`);
    } else {
      console.log(`   ⚠️  Process ${instance.pid} is still running`);
    }
  } catch (error) {
    console.log(`   ⚠️  Cleanup failed: ${error.message}`);
  }
}

/**
 * Handle port conflicts
 */
async function handlePortConflict(port, options) {
  console.log(`⚠️  Port ${port} is in use`);

  const process_info = await findProcessOnPort(port);
  if (process_info) {
    console.log(`   Process PID: ${process_info.pid}`);

    if (options.killConflicts) {
      console.log(`   🔪 Attempting to kill process ${process_info.pid}...`);
      const killed = await killProcess(process_info.pid);
      if (killed) {
        console.log(`   ✅ Process ${process_info.pid} terminated`);
        // Wait a moment for the port to be released
        await new Promise(resolve => setTimeout(resolve, 1000));
        return true;
      } else {
        console.log(`   ❌ Failed to kill process ${process_info.pid}`);
      }
    } else {
      console.log(`   💡 Use --kill-conflicts to automatically terminate conflicting processes`);
    }
  }

  if (!options.force) {
    console.log(`   💡 Use --force to start anyway, or choose a different port with --port`);
    return false;
  }

  console.log(`   ⚡ Force starting despite conflicts...`);
  return true;
}

/**
 * Find an available port
 */
async function findAvailablePort(startPort, maxAttempts = 20) {
  let port = startPort;
  let attempts = 0;

  while (attempts < maxAttempts) {
    if (await isPortAvailable(port)) {
      return port;
    }
    port++;
    attempts++;
  }

  throw new Error(`No available port found after ${maxAttempts} attempts`);
}

/**
 * Start the development server
 */
async function startServer(port, options) {
  console.log(`🚀 Starting development server on port ${port}...`);

  // Prepare environment
  const env = {
    ...process.env,
    PORT: port.toString(),
    NODE_ENV: 'development',
  };

  // Ensure required environment variables
  const required = ['DATABASE_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'REDIS_URL'];
  const missing = required.filter(key => !env[key]);

  if (missing.length > 0) {
    console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
    console.error('   Please check your .env file');
    process.exit(1);
  }

  // Start the server
  const serverProcess = spawn('npm', ['run', 'start:dev'], {
    env,
    stdio: 'inherit',
    shell: true,
  });

  // Handle server process events
  serverProcess.on('error', (error) => {
    console.error(`❌ Server failed to start: ${error.message}`);
    process.exit(1);
  });

  serverProcess.on('exit', (code) => {
    if (code !== 0) {
      console.error(`❌ Server exited with code ${code}`);
      process.exit(code);
    }
  });

  // Handle graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n🛑 Shutting down development server...');
    serverProcess.kill('SIGINT');
  });

  process.on('SIGTERM', () => {
    console.log('\n🛑 Shutting down development server...');
    serverProcess.kill('SIGTERM');
  });
}

/**
 * Main function
 */
async function main() {
  const options = parseArgs();

  if (options.help) {
    showHelp();
    return;
  }

  console.log('🔧 Task Management API - Development Server');
  console.log('');

  try {
    // Ensure PID directory exists
    await fs.mkdir(PID_DIRECTORY, { recursive: true });

    // Clean up if requested
    if (options.cleanup) {
      await cleanupStaleInstances();
    }

    // Check port availability
    let targetPort = options.port;
    const isAvailable = await isPortAvailable(targetPort);

    if (!isAvailable) {
      const canProceed = await handlePortConflict(targetPort, options);
      if (!canProceed) {
        // Try to find an alternative port
        console.log('🔍 Searching for available port...');
        try {
          targetPort = await findAvailablePort(targetPort + 1);
          console.log(`✅ Found available port: ${targetPort}`);
        } catch (error) {
          console.error(`❌ ${error.message}`);
          process.exit(1);
        }
      }
    } else {
      console.log(`✅ Port ${targetPort} is available`);
    }

    // Start the server
    await startServer(targetPort, options);

  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    process.exit(1);
  }
}

// Handle unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Run the script
if (require.main === module) {
  main();
}

module.exports = {
  isPortAvailable,
  findProcessOnPort,
  killProcess,
  cleanupStaleInstances,
  findAvailablePort,
};