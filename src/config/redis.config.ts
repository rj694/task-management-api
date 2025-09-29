import { registerAs } from '@nestjs/config';
import * as Joi from 'joi';

/**
 * Redis configuration for caching and session management
 *
 * This configuration provides Redis connection settings for both
 * caching operations and session storage, with environment-specific defaults.
 */
export const redisConfig = registerAs('redis', () => {
  const config = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
    db: parseInt(process.env.REDIS_DB || '0', 10),
    ttl: parseInt(process.env.CACHE_TTL || '300', 10), // Default 5 minutes
    maxRetriesPerRequest: parseInt(process.env.REDIS_MAX_RETRIES || '3', 10),
    enableReadyCheck: process.env.REDIS_ENABLE_READY_CHECK !== 'false',
    keyPrefix: process.env.REDIS_KEY_PREFIX || 'taskapp:',
    // Connection pool settings
    maxConnections: parseInt(process.env.REDIS_MAX_CONNECTIONS || '50', 10),
    minConnections: parseInt(process.env.REDIS_MIN_CONNECTIONS || '5', 10),
    // Retry strategy
    retryStrategy: {
      retries: parseInt(process.env.REDIS_RETRY_ATTEMPTS || '3', 10),
      factor: parseFloat(process.env.REDIS_RETRY_FACTOR || '2'),
      minTimeout: parseInt(process.env.REDIS_RETRY_MIN_TIMEOUT || '1000', 10),
      maxTimeout: parseInt(process.env.REDIS_RETRY_MAX_TIMEOUT || '3000', 10),
    },
    // Cache-specific settings
    cache: {
      defaultTtl: parseInt(process.env.CACHE_DEFAULT_TTL || '300', 10),
      maxItems: parseInt(process.env.CACHE_MAX_ITEMS || '1000', 10),
      checkPeriod: parseInt(process.env.CACHE_CHECK_PERIOD || '600', 10),
    },
    // Queue resilience settings for Bull/Redis integration
    queues: {
      enabled: process.env.QUEUES_ENABLED !== 'false',
      startupTimeout: parseInt(
        process.env.QUEUES_STARTUP_TIMEOUT || '10000',
        10,
      ),
      offlineQueueEnabled: process.env.QUEUES_OFFLINE_QUEUE_ENABLED !== 'false',
      maxRetryAttempts: parseInt(
        process.env.QUEUES_MAX_RETRY_ATTEMPTS || '5',
        10,
      ),
      circuitBreakerThreshold: parseInt(
        process.env.QUEUES_CIRCUIT_BREAKER_THRESHOLD || '5',
        10,
      ),
      circuitBreakerTimeout: parseInt(
        process.env.QUEUES_CIRCUIT_BREAKER_TIMEOUT || '30000',
        10,
      ),
      lazyConnect: process.env.REDIS_LAZY_CONNECT !== 'false',
      connectionTimeout: parseInt(
        process.env.REDIS_CONNECTION_TIMEOUT || '5000',
        10,
      ),
      commandTimeout: parseInt(process.env.REDIS_COMMAND_TIMEOUT || '3000', 10),
    },
  };

  return config;
});

/**
 * Joi validation schema for Redis configuration
 *
 * Validates environment variables related to Redis configuration
 * to ensure proper setup before application startup.
 */
export const redisValidationSchema = Joi.object({
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: Joi.string().optional().allow(''),
  REDIS_DB: Joi.number().min(0).max(15).default(0),
  CACHE_TTL: Joi.number().min(1).default(300),
  REDIS_MAX_RETRIES: Joi.number().min(0).default(3),
  REDIS_ENABLE_READY_CHECK: Joi.boolean().default(true),
  REDIS_KEY_PREFIX: Joi.string().default('taskapp:'),
  REDIS_MAX_CONNECTIONS: Joi.number().min(1).default(50),
  REDIS_MIN_CONNECTIONS: Joi.number().min(0).default(5),
  REDIS_RETRY_ATTEMPTS: Joi.number().min(0).default(3),
  REDIS_RETRY_FACTOR: Joi.number().min(1).default(2),
  REDIS_RETRY_MIN_TIMEOUT: Joi.number().min(100).default(1000),
  REDIS_RETRY_MAX_TIMEOUT: Joi.number().min(1000).default(3000),
  CACHE_DEFAULT_TTL: Joi.number().min(1).default(300),
  CACHE_MAX_ITEMS: Joi.number().min(1).default(1000),
  CACHE_CHECK_PERIOD: Joi.number().min(60).default(600),
  // Queue resilience validation
  QUEUES_ENABLED: Joi.boolean().default(true),
  QUEUES_STARTUP_TIMEOUT: Joi.number().min(1000).max(60000).default(10000),
  QUEUES_OFFLINE_QUEUE_ENABLED: Joi.boolean().default(true),
  QUEUES_MAX_RETRY_ATTEMPTS: Joi.number().min(0).max(20).default(5),
  QUEUES_CIRCUIT_BREAKER_THRESHOLD: Joi.number().min(1).max(50).default(5),
  QUEUES_CIRCUIT_BREAKER_TIMEOUT: Joi.number()
    .min(5000)
    .max(300000)
    .default(30000),
  REDIS_LAZY_CONNECT: Joi.boolean().default(true),
  REDIS_CONNECTION_TIMEOUT: Joi.number().min(1000).max(30000).default(5000),
  REDIS_COMMAND_TIMEOUT: Joi.number().min(1000).max(15000).default(3000),
});

/**
 * Redis configuration interface for type safety
 */
export interface RedisConfiguration {
  host: string;
  port: number;
  password?: string;
  db: number;
  ttl: number;
  maxRetriesPerRequest: number;
  enableReadyCheck: boolean;
  keyPrefix: string;
  maxConnections: number;
  minConnections: number;
  retryStrategy: {
    retries: number;
    factor: number;
    minTimeout: number;
    maxTimeout: number;
  };
  cache: {
    defaultTtl: number;
    maxItems: number;
    checkPeriod: number;
  };
  queues: {
    enabled: boolean;
    startupTimeout: number;
    offlineQueueEnabled: boolean;
    maxRetryAttempts: number;
    circuitBreakerThreshold: number;
    circuitBreakerTimeout: number;
    lazyConnect: boolean;
    connectionTimeout: number;
    commandTimeout: number;
  };
}
