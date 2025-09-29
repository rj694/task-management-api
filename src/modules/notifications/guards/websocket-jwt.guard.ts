/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import { PrismaService } from '@database/prisma.service';
import { JwtConfigFactory } from '../../../common/config/jwt-config.factory';

/**
 * Interface for authenticated WebSocket user
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
}

/**
 * Extended Socket interface with authenticated user
 */
export interface AuthenticatedSocket extends Socket {
  user?: AuthenticatedUser;
}

/**
 * WebSocket JWT Authentication Guard
 *
 * Authenticates WebSocket connections using JWT tokens.
 * Token can be provided in:
 * - Authorization header
 * - Query parameter 'token'
 * - Handshake auth object
 */
@Injectable()
export class WebSocketJwtGuard implements CanActivate {
  private readonly logger = new Logger(WebSocketJwtGuard.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Validates WebSocket connection authentication
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      this.logger.log('WebSocket authentication guard called');
      const client = context.switchToWs().getClient<AuthenticatedSocket>();

      this.logger.debug('Extracting token from WebSocket client', {
        socketId: client.id,
        headers: client.handshake.headers,
        query: client.handshake.query,
        auth: client.handshake.auth,
      });

      // Extract token from various sources
      const token = this.extractToken(client);

      if (!token) {
        this.logger.warn('WebSocket connection attempt without token', {
          socketId: client.id,
          remoteAddress: client.handshake.address,
        });
        throw new WsException('Authentication required');
      }

      this.logger.debug('Token extracted successfully', {
        tokenLength: token.length,
        socketId: client.id,
      });

      // Verify JWT token
      const payload = await this.verifyToken(token);
      this.logger.debug('Token verified successfully', {
        userId: payload.sub,
        email: payload.email,
        socketId: client.id,
      });

      // Fetch user from database to ensure they still exist and are active
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          is_active: true,
        },
      });

      if (!user || !user.is_active) {
        this.logger.warn(
          'WebSocket authentication failed - user not found or inactive',
          {
            userId: payload.sub,
            socketId: client.id,
          },
        );
        throw new WsException('User not found or inactive');
      }

      // Attach user information to socket for use in handlers
      client.user = {
        id: user.id,
        email: user.email,
        firstName: user.first_name || undefined,
        lastName: user.last_name || undefined,
      };

      this.logger.debug('WebSocket connection authenticated successfully', {
        userId: user.id,
        userEmail: user.email,
        socketId: client.id,
      });

      return true;
    } catch (error) {
      this.logger.error('WebSocket authentication failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        socketId: context.switchToWs().getClient().id,
        stack: error instanceof Error ? error.stack : undefined,
      });

      // Convert various error types to WsException
      if (error instanceof WsException) {
        throw error;
      }

      if (error instanceof UnauthorizedException) {
        throw new WsException('Authentication failed');
      }

      throw new WsException('Authentication error');
    }
  }

  /**
   * Extracts JWT token from various sources in the WebSocket handshake
   */
  private extractToken(client: AuthenticatedSocket): string | null {
    // 1. Try Authorisation header
    const authHeader = client.handshake.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // 2. Try query parameter
    const tokenFromQuery = client.handshake.query.token;
    if (typeof tokenFromQuery === 'string') {
      return tokenFromQuery;
    }

    // 3. Try auth object in handshake
    const tokenFromAuth = (client.handshake.auth as { token?: string })?.token;
    if (typeof tokenFromAuth === 'string') {
      return tokenFromAuth;
    }

    return null;
  }

  /**
   * Verifies JWT token using standardised validation options
   * Ensures consistent issuer and audience validation with REST endpoints
   */
  private async verifyToken(
    token: string,
  ): Promise<{ sub: string; email: string }> {
    try {
      // Use standardised JWT verification with issuer/audience validation
      const verifyOptions = JwtConfigFactory.createVerifyOptions();
      const payload = await this.jwtService.verifyAsync(token, verifyOptions);

      this.logger.debug('JWT token verified successfully', {
        userId: payload.sub,
        email: payload.email,
        issuer: payload.iss,
        audience: payload.aud,
      });

      return payload;
    } catch (error) {
      // Enhanced error logging for debugging JWT validation issues
      let errorMessage = 'Invalid token';

      if (error instanceof Error) {
        if (error.message.includes('jwt expired')) {
          errorMessage = 'Token has expired';
        } else if (error.message.includes('invalid signature')) {
          errorMessage = 'Token signature is invalid';
        } else if (error.message.includes('jwt malformed')) {
          errorMessage = 'Token is malformed';
        } else if (error.message.includes('jwt issuer invalid')) {
          errorMessage =
            'Token issuer is invalid - expected task-management-api';
        } else if (error.message.includes('jwt audience invalid')) {
          errorMessage =
            'Token audience is invalid - expected task-management-app';
        } else if (error.message.includes('issuer')) {
          errorMessage = 'Token issuer validation failed';
        } else if (error.message.includes('audience')) {
          errorMessage = 'Token audience validation failed';
        }
      }

      this.logger.warn('Invalid JWT token in WebSocket connection', {
        error: error instanceof Error ? error.message : 'Unknown JWT error',
        validationError: errorMessage,
        tokenLength: token.length,
      });

      throw new WsException(errorMessage);
    }
  }
}
