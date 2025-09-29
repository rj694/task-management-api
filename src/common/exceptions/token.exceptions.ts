import { UnauthorizedException } from '@nestjs/common';

/**
 * Interface for token error details providing context to clients
 */
export interface TokenErrorDetails {
  /** When the token expired (ISO 8601 timestamp) */
  expiredAt?: string;
  /** Whether a refresh token can be used to obtain a new access token */
  canRefresh?: boolean;
  /** The endpoint to use for token refresh */
  refreshEndpoint?: string;
  /** Additional context about the error */
  context?: string;
  /** Remaining time until expiry (if applicable) */
  expiresIn?: number;
}

/**
 * Exception thrown when a JWT access token has expired
 *
 * This exception provides specific guidance to clients about how to handle
 * expired tokens, including information about refresh token usage.
 */
export class TokenExpiredException extends UnauthorizedException {
  public readonly details: TokenErrorDetails;

  constructor(
    message: string = 'Access token has expired',
    details: TokenErrorDetails = {},
  ) {
    const enhancedMessage =
      details.canRefresh !== false
        ? `${message}. Use refresh token to obtain a new access token`
        : message;

    super({
      error: 'TokenExpired',
      message: enhancedMessage,
      details: {
        canRefresh: true,
        refreshEndpoint: '/api/v1/auth/refresh',
        ...details,
      },
    });

    const response = this.getResponse();
    this.details =
      typeof response === 'object' && response !== null && 'details' in response
        ? (response.details as TokenErrorDetails)
        : {};
  }
}

/**
 * Exception thrown when a JWT token is malformed or invalid
 *
 * This exception is used for tokens that cannot be parsed, have invalid signatures,
 * or are otherwise malformed. Unlike expired tokens, these cannot be refreshed.
 */
export class TokenInvalidException extends UnauthorizedException {
  public readonly details: TokenErrorDetails;

  constructor(
    message: string = 'Token is invalid',
    details: TokenErrorDetails = {},
  ) {
    super({
      error: 'TokenInvalid',
      message,
      details: {
        canRefresh: false,
        context: 'Token is malformed or has invalid signature',
        ...details,
      },
    });

    const response = this.getResponse();
    this.details =
      typeof response === 'object' && response !== null && 'details' in response
        ? (response.details as TokenErrorDetails)
        : {};
  }
}

/**
 * Exception thrown when a JWT refresh token has expired
 *
 * This exception indicates that the refresh token itself has expired,
 * requiring the user to log in again.
 */
export class RefreshTokenExpiredException extends UnauthorizedException {
  public readonly details: TokenErrorDetails;

  constructor(
    message: string = 'Refresh token has expired',
    details: TokenErrorDetails = {},
  ) {
    super({
      error: 'RefreshTokenExpired',
      message: `${message}. Please log in again`,
      details: {
        canRefresh: false,
        context: 'User must authenticate again to obtain new tokens',
        ...details,
      },
    });

    const response = this.getResponse();
    this.details =
      typeof response === 'object' && response !== null && 'details' in response
        ? (response.details as TokenErrorDetails)
        : {};
  }
}

/**
 * Exception thrown when a JWT refresh token is invalid
 *
 * This exception is used for refresh tokens that are malformed,
 * have been revoked, or are otherwise invalid.
 */
export class RefreshTokenInvalidException extends UnauthorizedException {
  public readonly details: TokenErrorDetails;

  constructor(
    message: string = 'Refresh token is invalid',
    details: TokenErrorDetails = {},
  ) {
    super({
      error: 'RefreshTokenInvalid',
      message,
      details: {
        canRefresh: false,
        context: 'Refresh token may have been revoked or is malformed',
        ...details,
      },
    });

    const response = this.getResponse();
    this.details =
      typeof response === 'object' && response !== null && 'details' in response
        ? (response.details as TokenErrorDetails)
        : {};
  }
}
