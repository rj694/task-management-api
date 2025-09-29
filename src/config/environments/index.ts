/**
 * Environment-specific configuration exports
 */

export { developmentConfig } from './development';
export { testConfig } from './test';
export { productionConfig } from './production';

import type { EnvironmentConfig } from '../configuration.interface';
import { developmentConfig } from './development';
import { testConfig } from './test';
import { productionConfig } from './production';

/**
 * Get environment-specific configuration based on NODE_ENV
 */
export const getEnvironmentConfig = (
  environment?: string,
): EnvironmentConfig => {
  const env = environment || process.env.NODE_ENV || 'development';

  switch (env) {
    case 'test':
      return testConfig;
    case 'production':
      return productionConfig;
    case 'development':
    default:
      return developmentConfig;
  }
};
