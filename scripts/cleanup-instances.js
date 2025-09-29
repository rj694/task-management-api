#!/usr/bin/env node

/**
 * Instance Cleanup Management Script
 *
 * This script helps developers manage and clean up server instances:
 * - Kill all running development server instances
 * - Clean up stale PID files
 * - Display current instance status
 * - Force kill processes by port
 *
 * Usage:
 *   node scripts/cleanup-instances.js [options]
 *   npm run dev:cleanup [-- options]
 *
 * Options:
 *   --list              List all current instances
 *   --kill-all          Kill all detected instances
 *   --port <number>     Kill process on specific port
 *   --clean-pids        Clean up stale PID files only
 *   --force             Force kill without confirmation
 *   --help              Show this help message
 */

const { exec } = require('child_process');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');
const readline = require('readline');

// Configuration
const PID_DIRECTORY = path.join(os.tmpdir(), 'task-management-api');
const PID_FILE = path.join(PID_DIRECTORY, 'server.pid');
const COMMON_PORTS = [3000, 3001, 3002, 3003, 3004, 3005];

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    list: false,
    killAll: false,
    port: null,
    cleanPids: false,
    force: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--list':
        options.list = true;
        break;
      case '--kill-all':
        options.killAll = true;
        break;
      case '--port':
        options.port = parseInt(args[++i], 10);
        if (isNaN(options.port)) {
          console.error('❌ Invalid port number');
          process.exit(1);
        }
        break;
      case '--clean-pids':
        options.cleanPids = true;
        break;
      case '--force':
        options.force = true;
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
🧹 Instance Cleanup Management Tool

Usage:
  node scripts/cleanup-instances.js [options]
  npm run dev:cleanup [-- options]

Options:
  --list              List all current instances
  --kill-all          Kill all detected instances
  --port <number>     Kill process on specific port
  --clean-pids        Clean up stale PID files only
  --force             Force kill without confirmation
  --help              Show this help message

Examples:
  npm run dev:cleanup -- --list                   # Show running instances
  npm run dev:cleanup -- --kill-all               # Kill all with confirmation
  npm run dev:cleanup -- --kill-all --force       # Kill all without confirmation
  npm run dev:cleanup -- --port 3001              # Kill process on port 3001
  npm run dev:cleanup -- --clean-pids             # Clean stale PID files only

Common Use Cases:
  1. Check what's running:         npm run dev:cleanup -- --list
  2. Clean everything:             npm run dev:cleanup -- --kill-all
  3. Kill specific port:           npm run dev:cleanup -- --port 3001
  4. Quick force cleanup:          npm run dev:cleanup -- --kill-all --force

Instance Management:
  PID files location: ${PID_DIRECTORY}
  Scanned ports: ${COMMON_PORTS.join(', ')}
`);
}

/**
 * Ask for user confirmation
 */
async function askConfirmation(message) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(`${message} (y/N): `, (answer) => {
      rl.close();
      resolve(answer.toLowerCase().startsWith('y'));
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
      : `lsof -i :${port} -t -n 2>/dev/null | head -1`;

    exec(command, (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(null);
        return;
      }

      if (process.platform === 'win32') {
        const lines = stdout.trim().split('\n');
        for (const line of lines) {
          const parts = line.trim().split(/\\s+/);
          if (parts.length >= 5 && parts[1].includes(`:${port}`)) {
            const pid = parseInt(parts[4], 10);
            if (!isNaN(pid)) {
              resolve({ pid, port, platform: 'win32' });
              return;
            }
          }
        }
        resolve(null);
      } else {
        const pid = parseInt(stdout.trim(), 10);
        if (!isNaN(pid)) {
          resolve({ pid, port, platform: 'unix' });
        } else {
          resolve(null);
        }
      }
    });
  });
}

/**
 * Get detailed process information
 */
async function getProcessInfo(pid) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      exec(`tasklist /FI "PID eq ${pid}" /FO CSV`, (error, stdout) => {
        if (error) {
          resolve({ pid, name: 'Unknown', command: 'Unknown' });
          return;
        }

        const lines = stdout.trim().split('\n');
        if (lines.length > 1) {
          const data = lines[1].split(',').map(s => s.replace(/"/g, ''));
          resolve({
            pid,
            name: data[0] || 'Unknown',
            command: data[0] || 'Unknown',
          });
        } else {
          resolve({ pid, name: 'Unknown', command: 'Unknown' });
        }
      });
    } else {
      exec(`ps -p ${pid} -o comm= -o args=`, (error, stdout) => {
        if (error) {
          resolve({ pid, name: 'Unknown', command: 'Unknown' });
          return;
        }

        const line = stdout.trim();
        const parts = line.split(/\\s+/);
        resolve({
          pid,
          name: parts[0] || 'Unknown',
          command: line || 'Unknown',
        });
      });
    }
  });
}

/**
 * Check if process is a development server
 */
function isDevelopmentServer(processInfo) {
  const { name, command } = processInfo;
  const patterns = [
    /nest.*start/i,
    /npm.*run.*start/i,
    /npm.*run.*dev/i,
    /node.*--watch/i,
    /nodemon/i,
    /ts-node.*--watch/i,
    /task-management-api/i,
  ];

  return patterns.some(pattern =>
    pattern.test(name) || pattern.test(command)
  );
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
      if (!error) {
        resolve(true);
        return;
      }

      // Try force kill if normal kill failed
      const forceCommand = process.platform === 'win32'
        ? `taskkill /F /PID ${pid}`
        : `kill -KILL ${pid}`;

      exec(forceCommand, (forceError) => {
        resolve(!forceError);
      });
    });
  });
}

/**
 * Scan for running instances on common ports
 */
async function scanRunningInstances() {
  console.log('🔍 Scanning for running instances...');
  const instances = [];

  for (const port of COMMON_PORTS) {
    const process_info = await findProcessOnPort(port);
    if (process_info) {
      const detailedInfo = await getProcessInfo(process_info.pid);
      const isDevServer = isDevelopmentServer(detailedInfo);

      instances.push({
        ...process_info,
        ...detailedInfo,
        isDevelopmentServer: isDevServer,
      });
    }
  }

  return instances;
}

/**
 * Load PID file information
 */
async function loadPidFileInfo() {
  try {
    const pidFileExists = await fs.access(PID_FILE).then(() => true).catch(() => false);
    if (!pidFileExists) {
      return null;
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

    return {
      ...instance,
      isStale: !isRunning,
      pidFile: PID_FILE,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Clean up stale PID files
 */
async function cleanupStalePidFiles() {
  console.log('🧹 Cleaning up stale PID files...');
  let cleanedCount = 0;

  try {
    const pidInfo = await loadPidFileInfo();
    if (pidInfo && pidInfo.isStale) {
      await fs.unlink(PID_FILE);
      console.log(`   ✅ Removed stale PID file (PID ${pidInfo.pid})`);
      cleanedCount++;
    } else if (pidInfo && !pidInfo.isStale) {
      console.log(`   ℹ️  PID file exists for running process (PID ${pidInfo.pid})`);
    } else {
      console.log('   ℹ️  No PID files found');
    }
  } catch (error) {
    console.log(`   ⚠️  Error cleaning PID files: ${error.message}`);
  }

  console.log(`✅ Cleaned up ${cleanedCount} stale PID files`);
  return cleanedCount;
}

/**
 * Display instance information
 */
function displayInstances(instances, pidInfo) {
  console.log('\\n📊 Current Instance Status:');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  if (instances.length === 0) {
    console.log('✅ No running instances detected on common ports');
  } else {
    console.log(`Found ${instances.length} running instances:\\n`);

    instances.forEach((instance, index) => {
      const status = instance.isDevelopmentServer ? '🚀 DEV SERVER' : '⚡ OTHER PROCESS';
      console.log(`${index + 1}. ${status}`);
      console.log(`   Port:     ${instance.port}`);
      console.log(`   PID:      ${instance.pid}`);
      console.log(`   Process:  ${instance.name}`);
      console.log(`   Command:  ${instance.command}`);
      console.log('');
    });
  }

  if (pidInfo) {
    console.log('📁 PID File Information:');
    console.log(`   File:     ${pidInfo.pidFile}`);
    console.log(`   PID:      ${pidInfo.pid}`);
    console.log(`   Port:     ${pidInfo.port}`);
    console.log(`   Started:  ${new Date(pidInfo.startedAt).toLocaleString()}`);
    console.log(`   Status:   ${pidInfo.isStale ? '💀 STALE' : '✅ ACTIVE'}`);
    console.log('');
  }

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

/**
 * Kill all detected instances
 */
async function killAllInstances(instances, options) {
  if (instances.length === 0) {
    console.log('✅ No instances to kill');
    return 0;
  }

  console.log(`\\n⚠️  Found ${instances.length} running instances:`);
  instances.forEach((instance, index) => {
    const type = instance.isDevelopmentServer ? 'DEV SERVER' : 'OTHER PROCESS';
    console.log(`   ${index + 1}. ${type} on port ${instance.port} (PID ${instance.pid})`);
  });

  if (!options.force) {
    const confirmed = await askConfirmation('\\n🔪 Kill all these processes?');
    if (!confirmed) {
      console.log('❌ Operation cancelled');
      return 0;
    }
  }

  console.log('\\n🔪 Killing processes...');
  let killedCount = 0;

  for (const instance of instances) {
    const killed = await killProcess(instance.pid);
    if (killed) {
      console.log(`   ✅ Killed PID ${instance.pid} (port ${instance.port})`);
      killedCount++;
    } else {
      console.log(`   ❌ Failed to kill PID ${instance.pid} (port ${instance.port})`);
    }
  }

  console.log(`\\n✅ Killed ${killedCount} of ${instances.length} processes`);
  return killedCount;
}

/**
 * Kill process on specific port
 */
async function killProcessOnPort(port, options) {
  console.log(`🔍 Looking for process on port ${port}...`);

  const process_info = await findProcessOnPort(port);
  if (!process_info) {
    console.log(`✅ No process found on port ${port}`);
    return false;
  }

  const detailedInfo = await getProcessInfo(process_info.pid);
  const isDevServer = isDevelopmentServer(detailedInfo);

  console.log(`\\n⚠️  Found process on port ${port}:`);
  console.log(`   Type:     ${isDevServer ? 'DEV SERVER' : 'OTHER PROCESS'}`);
  console.log(`   PID:      ${process_info.pid}`);
  console.log(`   Process:  ${detailedInfo.name}`);
  console.log(`   Command:  ${detailedInfo.command}`);

  if (!options.force) {
    const confirmed = await askConfirmation(`\\n🔪 Kill this process?`);
    if (!confirmed) {
      console.log('❌ Operation cancelled');
      return false;
    }
  }

  console.log(`\\n🔪 Killing process ${process_info.pid}...`);
  const killed = await killProcess(process_info.pid);

  if (killed) {
    console.log(`✅ Successfully killed process ${process_info.pid}`);
    return true;
  } else {
    console.log(`❌ Failed to kill process ${process_info.pid}`);
    return false;
  }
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

  console.log('🧹 Task Management API - Instance Cleanup Tool');
  console.log('');

  try {
    // Handle specific operations
    if (options.cleanPids) {
      await cleanupStalePidFiles();
      return;
    }

    if (options.port) {
      await killProcessOnPort(options.port, options);
      return;
    }

    // Scan for instances
    const instances = await scanRunningInstances();
    const pidInfo = await loadPidFileInfo();

    if (options.list) {
      displayInstances(instances, pidInfo);
      return;
    }

    if (options.killAll) {
      const killedCount = await killAllInstances(instances, options);

      // Also clean up stale PID files after killing
      if (killedCount > 0) {
        console.log('\\n🧹 Cleaning up PID files...');
        await cleanupStalePidFiles();
      }
      return;
    }

    // Default action: show status and offer interactive cleanup
    displayInstances(instances, pidInfo);

    if (instances.length > 0 || (pidInfo && pidInfo.isStale)) {
      console.log('\\n💡 Available actions:');
      console.log('   npm run dev:cleanup -- --kill-all     # Kill all processes');
      console.log('   npm run dev:cleanup -- --clean-pids   # Clean stale PID files');
      console.log('   npm run dev:cleanup -- --port 3001    # Kill specific port');
      console.log('   npm run dev:cleanup -- --help         # Show help');
    }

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
  findProcessOnPort,
  getProcessInfo,
  isDevelopmentServer,
  killProcess,
  scanRunningInstances,
  cleanupStalePidFiles,
};