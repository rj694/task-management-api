import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { DatabaseModule } from '@database';
import { QueuesModule } from '../queues';
import { CommonModule } from '../../common';
import type { Configuration } from '@config';
import { JwtConfigFactory } from '../../common/config/jwt-config.factory';

import { AuthService } from './services/auth.service';
import { LoginAttemptsService } from './services/login-attempts.service';
import { SlidingSessionService } from './services/sliding-session.service';
import { AuthController } from './controllers/auth.controller';
import { JwtStrategy, GoogleStrategy, GitHubStrategy } from './strategies';
import {
  JwtAuthGuard,
  GoogleOAuthGuard,
  GitHubOAuthGuard,
  JwtSlidingAuthGuard,
} from './guards';

/**
 * Authentication module providing JWT-based authentication with refresh tokens.
 *
 * Features:
 * - User registration and login
 * - JWT access tokens (15 minutes)
 * - Refresh tokens (7 days) with rotation
 * - Argon2 password hashing
 * - Passport JWT strategy
 * - Authentication guards
 */
@Module({
  imports: [
    DatabaseModule, // For Prisma client access
    CommonModule, // For CacheService and SecurityLoggingService
    QueuesModule, // For email queue service
    PassportModule.register({ defaultStrategy: 'jwt' }),

    // Configure JWT module with standardised configuration
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Configuration>) => {
        // Validate JWT configuration and perform integrity checks on module initialisation
        JwtConfigFactory.validateConfigurationIntegrity(configService);

        // Use standardised JWT module options
        return JwtConfigFactory.createJwtModuleOptions(configService);
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    LoginAttemptsService,
    SlidingSessionService,
    JwtStrategy,
    // OAuth strategies - these will only be instantiated when OAuth is enabled via configuration
    GoogleStrategy,
    GitHubStrategy,
    JwtAuthGuard,
    GoogleOAuthGuard,
    GitHubOAuthGuard,
    JwtSlidingAuthGuard,
  ],
  exports: [
    AuthService,
    LoginAttemptsService,
    SlidingSessionService,
    JwtAuthGuard,
    GoogleOAuthGuard,
    GitHubOAuthGuard,
    JwtSlidingAuthGuard,
    JwtModule, // Export for use in other modules
  ],
})
export class AuthModule {}
