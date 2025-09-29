import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import {
  TokenInvalidException,
  RefreshTokenExpiredException,
  RefreshTokenInvalidException,
  type TokenErrorDetails,
} from '@common/exceptions';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';

import { PrismaService } from '@database';
import type { Configuration } from '@config';
import type { User } from '@prisma/client';
import { QueueService } from '@modules/queues/services/queue.service';
import { LoginAttemptsService, IdentifierType } from './login-attempts.service';
import {
  SecurityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';

import type {
  RegisterDto,
  LoginDto,
  AuthResponseDto,
  AuthUserDto,
  VerifyEmailDto,
  ResendVerificationDto,
  OAuthProfileDto,
} from '../dto';

/**
 * JWT token payload interface for type safety
 */
export interface JwtPayload {
  sub: string; // User ID
  email: string;
  username?: string;
  iat?: number; // Issued at
  exp?: number; // Expires at
  iss?: string; // Issuer
  aud?: string; // Audience
}

/**
 * Authentication service providing comprehensive user authentication functionality
 *
 * Features:
 * - User registration with secure password hashing
 * - User login with credential validation
 * - JWT access and refresh token management
 * - Token refresh with rotation security
 * - Password security using Argon2
 * - User session management
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<Configuration>,
    private readonly queueService: QueueService,
    private readonly loginAttemptsService: LoginAttemptsService,
    private readonly securityLoggingService: SecurityLoggingService,
    private readonly cacheService: CacheService,
    private readonly cacheWarmingService: CacheWarmingService,
  ) {}

  /**
   * Determine if email verification should be required based on current configuration
   *
   * @returns true if email verification is required, false otherwise
   */
  private shouldRequireEmailVerification(): boolean {
    const emailConfig = this.configService.get('email', { infer: true });
    return emailConfig?.enabled ?? false;
  }

  /**
   * Determine if users should be auto-verified when email is disabled
   *
   * @returns true if users should be auto-verified when email is disabled, false otherwise
   */
  private shouldAutoVerifyWhenEmailDisabled(): boolean {
    const emailConfig = this.configService.get('email', { infer: true });
    return emailConfig?.autoVerifyWhenDisabled ?? true;
  }

  /**
   * Check for potential production security issues with current email configuration
   * and log appropriate warnings
   */
  private checkEmailConfigurationSecurity(): void {
    const emailConfig = this.configService.get('email', { infer: true });
    const appConfig = this.configService.get('app', { infer: true });
    const isProduction = appConfig?.environment === 'production';
    const isEmailDisabled = !emailConfig?.enabled;
    const isAutoVerifyEnabled = emailConfig?.autoVerifyWhenDisabled ?? true;

    // Warn about potential security issues in production
    if (isProduction && isEmailDisabled && isAutoVerifyEnabled) {
      this.logger.warn(
        'SECURITY WARNING: Auto-verification is enabled in production with email disabled. ' +
          'All users will be automatically verified without email confirmation. ' +
          'Consider enabling EMAIL_ENABLED or setting AUTO_VERIFY_WHEN_EMAIL_DISABLED=false.',
        {
          context: 'EmailConfigurationSecurity',
          environment: appConfig?.environment,
          emailEnabled: emailConfig?.enabled,
          autoVerifyEnabled: isAutoVerifyEnabled,
        },
      );
    }

    // Log configuration for debugging in development
    if (!isProduction) {
      this.logger.debug('Email verification configuration loaded', {
        emailEnabled: emailConfig?.enabled,
        autoVerifyWhenDisabled: isAutoVerifyEnabled,
        environment: appConfig?.environment,
        context: 'EmailConfigurationDebug',
      });
    }
  }

  /**
   * Register a new user with secure password hashing
   *
   * @param registerDto - User registration data
   * @returns Authentication response with tokens and user info
   * @throws ConflictException if email or username already exists
   * @throws InternalServerErrorException for database errors
   */
  async register(registerDto: RegisterDto): Promise<AuthResponseDto> {
    const {
      email,
      password,
      username,
      firstName,
      lastName,
      first_name,
      last_name,
    } = registerDto;

    // Normalise name fields - prioritise snake_case if provided, fallback to camelCase
    const resolvedFirstName = first_name ?? firstName;
    const resolvedLastName = last_name ?? lastName;

    try {
      // Check if user already exists
      const existingUser = await this.prisma.user.findFirst({
        where: {
          OR: [{ email }, ...(username ? [{ username }] : [])],
        },
      });

      if (existingUser) {
        if (existingUser.email === email) {
          throw new ConflictException('User with this email already exists');
        }
        if (existingUser.username === username) {
          throw new ConflictException('Username is already taken');
        }
      }

      // Hash password using Argon2
      const hashedPassword = await this.hashPassword(password);

      // Check configuration to determine verification requirements
      const isEmailEnabled = this.shouldRequireEmailVerification();
      const shouldAutoVerify =
        !isEmailEnabled && this.shouldAutoVerifyWhenEmailDisabled();

      // Perform security check and log configuration warnings if needed
      this.checkEmailConfigurationSecurity();

      // Log auto-verification when it occurs
      if (shouldAutoVerify) {
        this.logger.log(
          'Auto-verifying user during registration (email disabled)',
          {
            email,
            reason:
              'EMAIL_ENABLED=false and AUTO_VERIFY_WHEN_EMAIL_DISABLED=true',
            context: 'UserRegistration',
          },
        );
      }

      // Create user and email verification token in a transaction
      const user = await this.prisma.$transaction(async tx => {
        const newUser = await tx.user.create({
          data: {
            email,
            password: hashedPassword,
            username: username || null,
            first_name: resolvedFirstName || null,
            last_name: resolvedLastName || null,
            // Auto-verify users based on configuration when email service is disabled
            // This enables full workflow testing without requiring email infrastructure
            is_verified: shouldAutoVerify,
          },
        });

        // Only generate verification token and queue email when email service is enabled
        if (isEmailEnabled) {
          const verificationToken = uuidv4();
          const expiresAt = new Date();
          expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiry

          await tx.emailVerificationToken.create({
            data: {
              token: verificationToken,
              user_id: newUser.id,
              expires_at: expiresAt,
            },
          });

          // Queue verification email
          await this.queueService.addEmailJob({
            to: email,
            subject: 'Verify your email address',
            template: 'email-verification',
            context: {
              firstName: firstName || email,
              verificationUrl: `${this.configService.get('app', { infer: true })?.frontendUrl || 'http://localhost:3001'}/auth/verify-email?token=${verificationToken}`,
              expiresIn: '24 hours',
            },
          });
        }

        return newUser;
      });

      // Generate tokens after user creation is committed
      return this.generateAuthResponse(user);
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      throw new InternalServerErrorException('Failed to register user');
    }
  }

  /**
   * Authenticate user with email and password
   *
   * @param loginDto - Login credentials
   * @param ipAddress - Client IP address for tracking attempts
   * @returns Authentication response with tokens and user info
   * @throws UnauthorizedException for invalid credentials
   * @throws TooManyRequestsException if account or IP is locked
   * @throws NotFoundException if user doesn't exist
   */
  async login(
    loginDto: LoginDto,
    ipAddress?: string,
  ): Promise<AuthResponseDto> {
    const { email, password } = loginDto;

    try {
      // Check lockout status for both email and IP
      const [emailStatus, ipStatus] = await Promise.all([
        this.loginAttemptsService.checkLockoutStatus(
          email,
          IdentifierType.EMAIL,
        ),
        ipAddress
          ? this.loginAttemptsService.checkLockoutStatus(
              ipAddress,
              IdentifierType.IP,
            )
          : Promise.resolve({
              isLocked: false,
              remainingAttempts: 999,
              lockoutUntil: undefined,
              progressiveDelayMs: undefined,
            }),
      ]);

      // Check if account is locked
      if (emailStatus.isLocked) {
        const remainingMinutes = emailStatus.lockoutUntil
          ? Math.ceil(
              (emailStatus.lockoutUntil.getTime() - Date.now()) / (60 * 1000),
            )
          : 15;

        throw new UnauthorizedException(
          `Account temporarily locked due to multiple failed login attempts. Please try again in ${remainingMinutes} minutes.`,
        );
      }

      // Check if IP is locked
      if (ipStatus.isLocked) {
        const remainingMinutes = ipStatus.lockoutUntil
          ? Math.ceil(
              (ipStatus.lockoutUntil.getTime() - Date.now()) / (60 * 1000),
            )
          : 15;

        throw new UnauthorizedException(
          `Too many failed attempts from this location. Please try again in ${remainingMinutes} minutes.`,
        );
      }

      // Apply progressive delay if needed
      if (emailStatus.progressiveDelayMs) {
        await this.applyProgressiveDelay(emailStatus.progressiveDelayMs);
      }

      // Find user by email
      const user = await this.prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        // Record failed attempt without revealing if user exists
        await this.recordFailedLoginAttempt(email, ipAddress, 'USER_NOT_FOUND');
        throw new UnauthorizedException('Invalid credentials');
      }

      if (!user.is_active) {
        // Record failed attempt for inactive account
        await this.recordFailedLoginAttempt(
          email,
          ipAddress,
          'ACCOUNT_INACTIVE',
        );
        throw new UnauthorizedException('Account has been deactivated');
      }

      // Check if email verification is required and user is not verified
      const requiresEmailVerification = this.shouldRequireEmailVerification();
      if (requiresEmailVerification && !user.is_verified) {
        // Record failed attempt for unverified account when email verification is required
        await this.recordFailedLoginAttempt(
          email,
          ipAddress,
          'EMAIL_NOT_VERIFIED',
        );
        throw new UnauthorizedException(
          'Please verify your email address. Check your inbox for the verification link or request a new one.',
        );
      }

      // Auto-verify user if email verification is not required but user is currently unverified
      // This handles existing users when EMAIL_ENABLED is changed from true to false
      if (
        !requiresEmailVerification &&
        !user.is_verified &&
        this.shouldAutoVerifyWhenEmailDisabled()
      ) {
        this.logger.log('Auto-verifying user during login (email disabled)', {
          email: user.email,
          userId: user.id,
          reason:
            'EMAIL_ENABLED=false and AUTO_VERIFY_WHEN_EMAIL_DISABLED=true',
          context: 'UserLogin',
        });
        await this.prisma.user.update({
          where: { id: user.id },
          data: { is_verified: true },
        });
        // Update the user object to reflect the change
        user.is_verified = true;
      }

      // Check if user has a password (OAuth users might not have one)
      if (!user.password) {
        // Record failed attempt for OAuth-only accounts
        await this.recordFailedLoginAttempt(email, ipAddress, 'NO_PASSWORD');
        throw new UnauthorizedException('Please sign in with OAuth provider');
      }

      // Verify password
      const isPasswordValid = await this.verifyPassword(
        password,
        user.password,
      );

      if (!isPasswordValid) {
        // Record failed attempt for invalid password
        await this.recordFailedLoginAttempt(
          email,
          ipAddress,
          'INVALID_PASSWORD',
        );
        throw new UnauthorizedException('Invalid credentials');
      }

      // Successful login - clear all attempts
      await this.loginAttemptsService.clearAttemptsOnSuccess(email, ipAddress);

      // Generate tokens
      return this.generateAuthResponse(user, loginDto.rememberMe);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new InternalServerErrorException('Login failed');
    }
  }

  /**
   * Refresh access token using valid refresh token
   *
   * @param refreshToken - Current refresh token
   * @returns New authentication response with fresh tokens
   * @throws RefreshTokenExpiredException for expired refresh tokens
   * @throws RefreshTokenInvalidException for invalid refresh tokens
   * @throws TokenInvalidException for inactive user accounts
   */
  async refreshToken(refreshToken: string): Promise<AuthResponseDto> {
    const tokenPreview = refreshToken.substring(refreshToken.length - 8);
    this.logger.debug(
      `Attempting token refresh for token ending in ...${tokenPreview}`,
    );

    try {
      // Find and validate refresh token
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { token: refreshToken },
        include: { user: true },
      });

      if (!storedToken) {
        this.logger.warn(
          `Refresh token not found in database (ending ...${tokenPreview})`,
        );
        const details: TokenErrorDetails = {
          canRefresh: false,
          context:
            'Refresh token not found or has been revoked. Please log in again.',
        };

        throw new RefreshTokenInvalidException(
          'Refresh token is invalid or does not exist',
          details,
        );
      }

      if (storedToken.expires_at < new Date()) {
        this.logger.warn(
          `Refresh token expired at ${storedToken.expires_at.toISOString()} for user ${storedToken.user.id} (ending ...${tokenPreview})`,
        );
        const details: TokenErrorDetails = {
          expiredAt: storedToken.expires_at.toISOString(),
          canRefresh: false,
          context: 'Token expired. Please log in again to obtain new tokens.',
        };

        throw new RefreshTokenExpiredException(
          'Refresh token has expired',
          details,
        );
      }

      if (!storedToken.user.is_active) {
        this.logger.warn(
          `Attempt to refresh token for inactive user ${storedToken.user.id} (${storedToken.user.email})`,
        );
        const details: TokenErrorDetails = {
          canRefresh: false,
          context: 'User account has been deactivated. Please contact support.',
        };

        throw new TokenInvalidException(
          'Cannot refresh token for inactive account',
          details,
        );
      }

      // Perform token rotation in a transaction to ensure atomicity
      const response = await this.prisma.$transaction(async tx => {
        // Delete old refresh token (token rotation)
        await tx.refreshToken.delete({
          where: { id: storedToken.id },
        });
        this.logger.debug(
          `[Transaction] Deleted old refresh token ${storedToken.id} for user ${storedToken.user.id} (token rotation)`,
        );

        // Generate new tokens within the same transaction
        const authResponse = await this.generateAuthResponseInTransaction(
          tx,
          storedToken.user,
        );
        this.logger.log(
          `[Transaction] Successfully refreshed tokens for user ${storedToken.user.id} (${storedToken.user.email})`,
        );
        return authResponse;
      });

      return response;
    } catch (error) {
      if (
        error instanceof RefreshTokenExpiredException ||
        error instanceof RefreshTokenInvalidException ||
        error instanceof TokenInvalidException
      ) {
        throw error;
      }
      throw new InternalServerErrorException('Token refresh failed');
    }
  }

  /**
   * Logout user by invalidating refresh token (Legacy Method)
   *
   * @deprecated Consider using logoutUser(userId) instead for better robustness
   * against token rotation. This method may fail if the refresh token has been
   * rotated via the refresh endpoint.
   *
   * @param refreshToken - Refresh token to invalidate
   * @throws RefreshTokenInvalidException for invalid tokens
   */
  async logout(refreshToken: string): Promise<void> {
    try {
      const result = await this.prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });

      if (result.count === 0) {
        const details: TokenErrorDetails = {
          canRefresh: false,
          context: 'Refresh token not found or was already revoked',
        };

        throw new RefreshTokenInvalidException(
          'Invalid refresh token',
          details,
        );
      }
    } catch (error) {
      if (error instanceof RefreshTokenInvalidException) {
        throw error;
      }
      throw new InternalServerErrorException('Logout failed');
    }
  }

  /**
   * Logout user by invalidating all refresh tokens for the user (Preferred Method)
   *
   * This method provides a more secure and robust logout approach by invalidating
   * all active sessions for the user using their user ID from the access token.
   * This approach is immune to token rotation issues and follows industry best
   * practices for logout operations.
   *
   * @param userId - ID of the user to logout
   * @throws InternalServerErrorException if logout operation fails
   */
  async logoutUser(userId: string): Promise<void> {
    try {
      await this.prisma.refreshToken.deleteMany({
        where: { user_id: userId },
      });

      // Log successful logout for audit purposes
      this.logger.log(
        `[Logout] User ${userId} successfully logged out - all refresh tokens invalidated`,
      );
    } catch (error) {
      this.logger.error(
        `[Logout] Failed to logout user ${userId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new InternalServerErrorException('User logout failed');
    }
  }

  /**
   * Validate JWT payload for passport strategy
   *
   * Cached for 5 minutes to eliminate database queries on every authenticated request.
   *
   * @param payload - JWT payload from token
   * @returns User information if valid
   * @throws TokenInvalidException if user doesn't exist or is inactive
   */
  async validateUser(payload: JwtPayload): Promise<User> {
    const cacheKey = CacheService.generateKey('user', payload.sub);

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const user = await this.prisma.user.findUnique({
          where: { id: payload.sub },
        });

        if (!user) {
          const details: TokenErrorDetails = {
            canRefresh: false,
            context:
              'User account no longer exists or token contains invalid user ID',
          };

          throw new TokenInvalidException(
            'Token references non-existent user',
            details,
          );
        }

        if (!user.is_active) {
          const details: TokenErrorDetails = {
            canRefresh: false,
            context: 'User account has been deactivated',
          };

          throw new TokenInvalidException('User account is inactive', details);
        }

        return user;
      },
      300, // 5 minutes TTL
    );
  }

  /**
   * Verify user email with token
   *
   * @param verifyEmailDto - Email verification data
   * @returns Success message
   * @throws BadRequestException for invalid/expired tokens
   */
  async verifyEmail(
    verifyEmailDto: VerifyEmailDto,
  ): Promise<{ message: string }> {
    const { token } = verifyEmailDto;

    const verificationToken =
      await this.prisma.emailVerificationToken.findUnique({
        where: { token },
        include: { user: true },
      });

    if (!verificationToken) {
      throw new BadRequestException('Invalid verification token');
    }

    if (verificationToken.expires_at < new Date()) {
      throw new BadRequestException('Verification token has expired');
    }

    if (verificationToken.user.is_verified) {
      return { message: 'Email already verified' };
    }

    // Update user and delete token in transaction
    await this.prisma.$transaction(async tx => {
      await tx.user.update({
        where: { id: verificationToken.user_id },
        data: { is_verified: true },
      });

      await tx.emailVerificationToken.delete({
        where: { id: verificationToken.id },
      });
    });

    return { message: 'Email verified successfully' };
  }

  /**
   * Resend email verification token
   *
   * @param resendDto - Resend verification data
   * @returns Success message
   * @throws NotFoundException if user doesn't exist
   * @throws BadRequestException if already verified
   */
  async resendVerificationEmail(
    resendDto: ResendVerificationDto,
  ): Promise<{ message: string }> {
    const { email } = resendDto;

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.is_verified) {
      throw new BadRequestException('Email already verified');
    }

    // Delete existing tokens and create new one
    await this.prisma.$transaction(async tx => {
      // Delete any existing tokens for this user
      await tx.emailVerificationToken.deleteMany({
        where: { user_id: user.id },
      });

      // Generate new verification token
      const verificationToken = uuidv4();
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiry

      await tx.emailVerificationToken.create({
        data: {
          token: verificationToken,
          user_id: user.id,
          expires_at: expiresAt,
        },
      });

      // Queue verification email
      await this.queueService.addEmailJob({
        to: email,
        subject: 'Verify your email address',
        template: 'email-verification',
        context: {
          firstName: user.first_name || email,
          verificationUrl: `${this.configService.get('app', { infer: true })?.frontendUrl || 'http://localhost:3001'}/auth/verify-email?token=${verificationToken}`,
          expiresIn: '24 hours',
        },
      });
    });

    return { message: 'Verification email sent successfully' };
  }

  /**
   * Generate authentication response with tokens within a transaction
   *
   * @param tx - Prisma transaction client
   * @param user - User entity
   * @param rememberMe - Whether to extend refresh token duration
   * @returns Complete authentication response
   */
  private async generateAuthResponseInTransaction(
    tx: Parameters<Parameters<typeof this.prisma.$transaction>[0]>[0],
    user: User,
    rememberMe = false,
  ): Promise<AuthResponseDto> {
    // Create JWT payload
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      username: user.username || undefined,
    };

    // Generate access token
    const accessToken = this.jwtService.sign(payload);

    // Calculate expiry times
    const accessTokenExpiry = new Date();
    accessTokenExpiry.setMinutes(accessTokenExpiry.getMinutes() + 15);

    const refreshTokenExpiry = new Date();
    if (rememberMe) {
      // Extended duration for "remember me" - 30 days
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 30);
    } else {
      // Standard duration - 7 days
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);
    }

    // Generate refresh token within the same transaction
    const refreshTokenValue = uuidv4();
    const createdToken = await tx.refreshToken.create({
      data: {
        token: refreshTokenValue,
        user_id: user.id,
        expires_at: refreshTokenExpiry,
      },
    });
    this.logger.debug(
      `[Transaction] Created refresh token ${createdToken?.id || 'unknown'} for user ${user.id} (ending ...${refreshTokenValue.substring(refreshTokenValue.length - 8)}), expires at ${refreshTokenExpiry.toISOString()}`,
    );

    // Transform user for response (convert null to undefined for TypeScript compatibility)
    const authUser: AuthUserDto = {
      id: user.id,
      email: user.email,
      username: user.username || undefined,
      firstName: user.first_name || undefined,
      lastName: user.last_name || undefined,
      avatarUrl: user.avatar_url || undefined,
      isVerified: user.is_verified,
      isActive: user.is_active,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresAt: Math.floor(accessTokenExpiry.getTime() / 1000),
      tokenType: 'Bearer',
      user: authUser,
    };
  }

  /**
   * Generate authentication response with tokens
   *
   * @param user - User entity
   * @param rememberMe - Whether to extend refresh token duration
   * @returns Complete authentication response
   */
  private async generateAuthResponse(
    user: User,
    rememberMe = false,
  ): Promise<AuthResponseDto> {
    // Create JWT payload
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      username: user.username || undefined,
    };

    // Generate access token
    const accessToken = this.jwtService.sign(payload);

    // Calculate expiry times
    const accessTokenExpiry = new Date();
    accessTokenExpiry.setMinutes(accessTokenExpiry.getMinutes() + 15);

    const refreshTokenExpiry = new Date();
    if (rememberMe) {
      // Extended duration for "remember me" - 30 days
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 30);
    } else {
      // Standard duration - 7 days
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);
    }

    // Generate refresh token
    const refreshTokenValue = uuidv4();
    const createdToken = await this.prisma.refreshToken.create({
      data: {
        token: refreshTokenValue,
        user_id: user.id,
        expires_at: refreshTokenExpiry,
      },
    });
    this.logger.debug(
      `Created refresh token ${createdToken?.id || 'unknown'} for user ${user.id} (ending ...${refreshTokenValue.substring(refreshTokenValue.length - 8)}), expires at ${refreshTokenExpiry.toISOString()}`,
    );

    // Transform user for response (convert null to undefined for TypeScript compatibility)
    const authUser: AuthUserDto = {
      id: user.id,
      email: user.email,
      username: user.username || undefined,
      firstName: user.first_name || undefined,
      lastName: user.last_name || undefined,
      avatarUrl: user.avatar_url || undefined,
      isVerified: user.is_verified,
      isActive: user.is_active,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };

    // Warm cache with user data for subsequent requests
    this.warmUserCacheOnLogin(user);

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresAt: Math.floor(accessTokenExpiry.getTime() / 1000),
      tokenType: 'Bearer',
      user: authUser,
    };
  }

  /**
   * Warm cache with user data on successful login
   *
   * Pre-populates cache with user data to improve performance of subsequent requests.
   *
   * @param user - User entity to cache
   */
  private warmUserCacheOnLogin(user: User): void {
    try {
      // Register cache warming strategies
      const strategies: import('@common/services').CacheWarmingStrategy[] = [
        {
          key: CacheService.generateKey('user', user.id),
          factory: () => Promise.resolve(user),
          ttl: 300, // 5 minutes - matches validateUser cache
          priority: 'high',
        },
      ];

      this.cacheWarmingService.registerStrategies(strategies);

      // Execute cache warming (don't await to avoid blocking login response)
      void this.cacheWarmingService.warmKeys([
        CacheService.generateKey('user', user.id),
      ]);

      this.logger.debug(`Cache warming initiated for user ${user.id}`);
    } catch (error) {
      // Log error but don't throw - cache warming failure shouldn't break login
      this.logger.warn(
        `Cache warming failed for user ${user.id}`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * Hash password using Argon2
   *
   * @param password - Plain text password
   * @returns Hashed password
   */
  private async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id, // Use Argon2id variant
      memoryCost: 2 ** 16, // 64 MB memory cost
      timeCost: 3, // 3 iterations
      parallelism: 1, // Single thread
    });
  }

  /**
   * Verify password against hash
   *
   * @param password - Plain text password
   * @param hash - Stored password hash
   * @returns Whether password is valid
   */
  private async verifyPassword(
    password: string,
    hash: string,
  ): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /**
   * Record a failed login attempt for security tracking
   *
   * @param email - User's email address
   * @param ipAddress - Client IP address (optional)
   * @param failureReason - Reason for failure
   */
  private async recordFailedLoginAttempt(
    email: string,
    ipAddress?: string,
    failureReason?: string,
  ): Promise<void> {
    // Record attempt for email
    await this.loginAttemptsService.recordFailedAttempt(
      email,
      IdentifierType.EMAIL,
    );

    // Record attempt for IP if available
    if (ipAddress) {
      await this.loginAttemptsService.recordFailedAttempt(
        ipAddress,
        IdentifierType.IP,
      );
    }

    // Log security event for monitoring
    if (failureReason) {
      this.logger.warn(`Login attempt failed: ${email} - ${failureReason}`, {
        email,
        ipAddress,
        failureReason,
        timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * Apply progressive delay to slow down rapid login attempts
   *
   * @param delayMs - Delay in milliseconds
   */
  private async applyProgressiveDelay(delayMs: number): Promise<void> {
    return new Promise(resolve => {
      setTimeout(resolve, delayMs);
    });
  }

  // ========================================
  // OAuth Methods
  // ========================================

  /**
   * Handle OAuth authentication
   *
   * Find or create a user based on OAuth profile and generate tokens.
   *
   * @param profile - OAuth profile from provider
   * @returns Authentication response with tokens and user
   */
  async handleOAuthLogin(profile: OAuthProfileDto): Promise<AuthResponseDto> {
    try {
      // Find or create the user
      const user = await this.findOrCreateOAuthUser(profile);

      // Log successful OAuth login (using recordSecurityEvent is more appropriate)
      // For now, we'll just log it locally
      this.logger.log(
        `OAuth login successful for ${profile.email} via ${profile.provider}`,
      );

      // Generate auth response (OAuth logins are treated as "remember me")
      return this.generateAuthResponse(user, true);
    } catch (error) {
      // Log failed OAuth login
      this.logger.error(
        `OAuth login failed for ${profile.email} via ${profile.provider}: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      throw error;
    }
  }

  /**
   * Find or create a user from OAuth profile
   *
   * @param profile - OAuth profile from provider
   * @returns User entity
   */
  private async findOrCreateOAuthUser(profile: OAuthProfileDto): Promise<User> {
    return this.prisma.$transaction(async tx => {
      // Check if OAuth account already exists
      const existingOAuthAccount = await tx.oAuthAccount.findUnique({
        where: {
          provider_provider_id: {
            provider: profile.provider,
            provider_id: profile.id,
          },
        },
        include: {
          user: true,
        },
      });

      if (existingOAuthAccount) {
        // Update OAuth tokens if provided
        if (profile.accessToken || profile.refreshToken) {
          await tx.oAuthAccount.update({
            where: { id: existingOAuthAccount.id },
            data: {
              access_token:
                profile.accessToken || existingOAuthAccount.access_token,
              refresh_token:
                profile.refreshToken || existingOAuthAccount.refresh_token,
              updated_at: new Date(),
            },
          });
        }

        return existingOAuthAccount.user;
      }

      // Check if user exists with the same email
      const existingUser = await tx.user.findUnique({
        where: { email: profile.email },
      });

      if (existingUser) {
        // Link OAuth account to existing user
        await tx.oAuthAccount.create({
          data: {
            user_id: existingUser.id,
            provider: profile.provider,
            provider_id: profile.id,
            provider_username: profile.username,
            email: profile.email,
            display_name: profile.displayName,
            avatar_url: profile.avatarUrl,
            access_token: profile.accessToken,
            refresh_token: profile.refreshToken,
          },
        });

        return existingUser;
      }

      // Create new user and OAuth account
      const newUser = await tx.user.create({
        data: {
          email: profile.email,
          username: profile.username || this.generateUsername(profile),
          first_name: profile.firstName,
          last_name: profile.lastName,
          avatar_url: profile.avatarUrl,
          is_verified: true, // OAuth users are considered verified
          is_active: true,
          // No password for OAuth-only users
          oauth_accounts: {
            create: {
              provider: profile.provider,
              provider_id: profile.id,
              provider_username: profile.username,
              email: profile.email,
              display_name: profile.displayName,
              avatar_url: profile.avatarUrl,
              access_token: profile.accessToken,
              refresh_token: profile.refreshToken,
            },
          },
        },
      });

      // Send welcome email for new OAuth users
      await this.queueService.addEmailJob({
        to: newUser.email,
        subject: 'Welcome to Task Management',
        template: 'oauth-welcome',
        context: {
          firstName: newUser.first_name || 'User',
          provider: profile.provider,
        },
      });

      return newUser;
    });
  }

  /**
   * Link OAuth account to authenticated user
   *
   * @param userId - ID of the authenticated user
   * @param profile - OAuth profile from provider
   * @returns Updated user with linked OAuth account
   */
  async linkOAuthAccount(
    userId: string,
    profile: OAuthProfileDto,
  ): Promise<AuthUserDto> {
    const user = await this.prisma.$transaction(async tx => {
      // Check if user exists
      const existingUser = await tx.user.findUnique({
        where: { id: userId },
      });

      if (!existingUser) {
        throw new NotFoundException('User not found');
      }

      // Check if OAuth account is already linked to another user
      const existingOAuthAccount = await tx.oAuthAccount.findUnique({
        where: {
          provider_provider_id: {
            provider: profile.provider,
            provider_id: profile.id,
          },
        },
      });

      if (existingOAuthAccount) {
        if (existingOAuthAccount.user_id === userId) {
          throw new ConflictException(
            `${profile.provider} account is already linked to your account`,
          );
        }
        throw new ConflictException(
          `${profile.provider} account is already linked to another user`,
        );
      }

      // Check if user already has this provider linked
      const userOAuthAccount = await tx.oAuthAccount.findUnique({
        where: {
          user_id_provider: {
            user_id: userId,
            provider: profile.provider,
          },
        },
      });

      if (userOAuthAccount) {
        throw new ConflictException(
          `You already have a ${profile.provider} account linked`,
        );
      }

      // Link the OAuth account
      await tx.oAuthAccount.create({
        data: {
          user_id: userId,
          provider: profile.provider,
          provider_id: profile.id,
          provider_username: profile.username,
          email: profile.email,
          display_name: profile.displayName,
          avatar_url: profile.avatarUrl,
          access_token: profile.accessToken,
          refresh_token: profile.refreshToken,
        },
      });

      return existingUser;
    });

    // Transform user for response
    return {
      id: user.id,
      email: user.email,
      username: user.username || undefined,
      firstName: user.first_name || undefined,
      lastName: user.last_name || undefined,
      avatarUrl: user.avatar_url || undefined,
      isVerified: user.is_verified,
      isActive: user.is_active,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };
  }

  /**
   * Generate a unique username from OAuth profile
   *
   * @param profile - OAuth profile
   * @returns Generated username
   */
  private generateUsername(profile: OAuthProfileDto): string {
    // Try to use provider username
    if (profile.username) {
      return `${profile.username}_${profile.provider}`;
    }

    // Generate from email
    const emailPart = profile.email.split('@')[0];
    const randomSuffix = Math.random().toString(36).substring(2, 7);
    return `${emailPart}_${randomSuffix}`;
  }

  /**
   * Token Management Utilities
   */

  /**
   * Check if a refresh token exists and is valid
   *
   * @param token - Refresh token to validate
   * @returns Token validity information
   */
  async validateRefreshToken(token: string): Promise<{
    valid: boolean;
    expired?: boolean;
    userId?: string;
    message: string;
  }> {
    const tokenPreview = token.substring(token.length - 8);

    try {
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { token },
        include: { user: true },
      });

      if (!storedToken) {
        return {
          valid: false,
          message: `Token not found (ending ...${tokenPreview})`,
        };
      }

      if (storedToken.expires_at < new Date()) {
        return {
          valid: false,
          expired: true,
          userId: storedToken.user_id,
          message: `Token expired at ${storedToken.expires_at.toISOString()}`,
        };
      }

      if (!storedToken.user.is_active) {
        return {
          valid: false,
          userId: storedToken.user_id,
          message: 'User account is inactive',
        };
      }

      return {
        valid: true,
        userId: storedToken.user_id,
        message: 'Token is valid',
      };
    } catch (error) {
      this.logger.error(
        `Error validating refresh token: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return {
        valid: false,
        message: 'Error validating token',
      };
    }
  }

  /**
   * Clean up expired refresh tokens
   *
   * Should be called periodically via a scheduled job
   *
   * @returns Number of tokens deleted
   */
  async cleanupExpiredTokens(): Promise<number> {
    try {
      const result = await this.prisma.refreshToken.deleteMany({
        where: {
          expires_at: {
            lt: new Date(),
          },
        },
      });

      if (result.count > 0) {
        this.logger.log(`Cleaned up ${result.count} expired refresh tokens`);
      }

      return result.count;
    } catch (error) {
      this.logger.error(
        `Error cleaning up expired tokens: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return 0;
    }
  }

  /**
   * Revoke all refresh tokens for a user
   *
   * Used for security purposes (e.g., password change, suspicious activity)
   *
   * @param userId - User ID
   * @returns Number of tokens revoked
   */
  async revokeAllUserTokens(userId: string): Promise<number> {
    try {
      const result = await this.prisma.refreshToken.deleteMany({
        where: { user_id: userId },
      });

      if (result.count > 0) {
        this.logger.log(
          `Revoked ${result.count} refresh tokens for user ${userId}`,
        );
      }

      return result.count;
    } catch (error) {
      this.logger.error(
        `Error revoking user tokens: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      throw new InternalServerErrorException('Failed to revoke user tokens');
    }
  }

  /**
   * Get refresh token statistics for monitoring
   *
   * @returns Token statistics
   */
  async getTokenStatistics(): Promise<{
    total: number;
    expired: number;
    active: number;
    expiringIn24h: number;
  }> {
    try {
      const now = new Date();
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const [total, expired, expiringIn24h] = await Promise.all([
        this.prisma.refreshToken.count(),
        this.prisma.refreshToken.count({
          where: { expires_at: { lt: now } },
        }),
        this.prisma.refreshToken.count({
          where: {
            expires_at: {
              gte: now,
              lt: tomorrow,
            },
          },
        }),
      ]);

      return {
        total,
        expired,
        active: total - expired,
        expiringIn24h,
      };
    } catch (error) {
      this.logger.error(
        `Error getting token statistics: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      throw new InternalServerErrorException('Failed to get token statistics');
    }
  }
}
