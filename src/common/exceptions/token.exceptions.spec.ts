import {
  TokenExpiredException,
  TokenInvalidException,
  RefreshTokenExpiredException,
  RefreshTokenInvalidException,
  type TokenErrorDetails,
} from './token.exceptions';

describe('Token Exceptions', () => {
  describe('TokenExpiredException', () => {
    it('should create exception with default message and details', () => {
      const exception = new TokenExpiredException();
      const response = exception.getResponse() as any;

      expect(response.error).toBe('TokenExpired');
      expect(response.message).toContain('Access token has expired');
      expect(response.message).toContain(
        'Use refresh token to obtain a new access token',
      );
      expect(response.details.canRefresh).toBe(true);
      expect(response.details.refreshEndpoint).toBe('/api/v1/auth/refresh');
    });

    it('should create exception with custom message and details', () => {
      const customDetails: TokenErrorDetails = {
        expiredAt: '2025-01-14T18:30:00Z',
        canRefresh: false,
        context: 'Custom context',
      };

      const exception = new TokenExpiredException(
        'Custom message',
        customDetails,
      );
      const response = exception.getResponse() as any;

      expect(response.error).toBe('TokenExpired');
      expect(response.message).toBe('Custom message');
      expect(response.details.expiredAt).toBe('2025-01-14T18:30:00Z');
      expect(response.details.canRefresh).toBe(false);
      expect(response.details.context).toBe('Custom context');
    });

    it('should preserve refresh endpoint in details', () => {
      const exception = new TokenExpiredException();
      const response = exception.getResponse() as any;

      expect(response.details.refreshEndpoint).toBe('/api/v1/auth/refresh');
    });
  });

  describe('TokenInvalidException', () => {
    it('should create exception with default message and details', () => {
      const exception = new TokenInvalidException();
      const response = exception.getResponse() as any;

      expect(response.error).toBe('TokenInvalid');
      expect(response.message).toBe('Token is invalid');
      expect(response.details.canRefresh).toBe(false);
      expect(response.details.context).toContain(
        'malformed or has invalid signature',
      );
    });

    it('should create exception with custom message and details', () => {
      const customDetails: TokenErrorDetails = {
        context: 'Token signature verification failed',
      };

      const exception = new TokenInvalidException(
        'Signature invalid',
        customDetails,
      );
      const response = exception.getResponse() as any;

      expect(response.error).toBe('TokenInvalid');
      expect(response.message).toBe('Signature invalid');
      expect(response.details.context).toBe(
        'Token signature verification failed',
      );
      expect(response.details.canRefresh).toBe(false);
    });
  });

  describe('RefreshTokenExpiredException', () => {
    it('should create exception with default message and details', () => {
      const exception = new RefreshTokenExpiredException();
      const response = exception.getResponse() as any;

      expect(response.error).toBe('RefreshTokenExpired');
      expect(response.message).toContain('Refresh token has expired');
      expect(response.message).toContain('Please log in again');
      expect(response.details.canRefresh).toBe(false);
      expect(response.details.context).toContain(
        'User must authenticate again',
      );
    });

    it('should create exception with custom message and details', () => {
      const customDetails: TokenErrorDetails = {
        expiredAt: '2025-01-14T18:30:00Z',
      };

      const exception = new RefreshTokenExpiredException(
        'Token too old',
        customDetails,
      );
      const response = exception.getResponse() as any;

      expect(response.error).toBe('RefreshTokenExpired');
      expect(response.message).toBe('Token too old. Please log in again');
      expect(response.details.expiredAt).toBe('2025-01-14T18:30:00Z');
    });
  });

  describe('RefreshTokenInvalidException', () => {
    it('should create exception with default message and details', () => {
      const exception = new RefreshTokenInvalidException();
      const response = exception.getResponse() as any;

      expect(response.error).toBe('RefreshTokenInvalid');
      expect(response.message).toBe('Refresh token is invalid');
      expect(response.details.canRefresh).toBe(false);
      expect(response.details.context).toContain(
        'may have been revoked or is malformed',
      );
    });

    it('should create exception with custom message and details', () => {
      const customDetails: TokenErrorDetails = {
        context: 'Token was revoked by user logout',
      };

      const exception = new RefreshTokenInvalidException(
        'Token revoked',
        customDetails,
      );
      const response = exception.getResponse() as any;

      expect(response.error).toBe('RefreshTokenInvalid');
      expect(response.message).toBe('Token revoked');
      expect(response.details.context).toBe('Token was revoked by user logout');
    });
  });

  describe('TokenErrorDetails interface', () => {
    it('should accept all optional properties', () => {
      const details: TokenErrorDetails = {
        expiredAt: '2025-01-14T18:30:00Z',
        canRefresh: true,
        refreshEndpoint: '/api/v1/auth/refresh',
        context: 'Test context',
        expiresIn: 300,
      };

      const exception = new TokenExpiredException('Test', details);
      const response = exception.getResponse() as any;

      expect(response.details.expiredAt).toBe(details.expiredAt);
      expect(response.details.canRefresh).toBe(details.canRefresh);
      expect(response.details.refreshEndpoint).toBe(details.refreshEndpoint);
      expect(response.details.context).toBe(details.context);
      expect(response.details.expiresIn).toBe(details.expiresIn);
    });

    it('should work with empty details object', () => {
      const exception = new TokenInvalidException('Test', {});
      const response = exception.getResponse() as any;

      expect(response.details).toBeDefined();
      expect(response.details.canRefresh).toBe(false);
    });
  });
});
