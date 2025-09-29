import { Module, Global } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import { WinstonLoggingService } from './winston-logging.service';
import { createWinstonConfig } from './winston.config';
import type { Configuration } from '@config';

/**
 * Global logging module providing Winston-based structured logging
 *
 * Features:
 * - Winston logger with multiple transports
 * - Daily log rotation
 * - Structured logging with metadata
 * - Environment-specific configuration
 * - Correlation ID integration
 */
@Global()
@Module({
  imports: [
    ConfigModule,
    WinstonModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Configuration>) => {
        return createWinstonConfig(configService);
      },
    }),
  ],
  providers: [WinstonLoggingService],
  exports: [WinstonLoggingService, WinstonModule],
})
export class LoggingModule {}
