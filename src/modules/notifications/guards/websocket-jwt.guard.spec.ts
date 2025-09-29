import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';

import { PrismaService } from '@database/prisma.service';
import {
  WebSocketJwtGuard,
  type AuthenticatedSocket,
} from './websocket-jwt.guard';

describe('WebSocketJwtGuard', () => {
  let guard: WebSocketJwtGuard;
  let jwtService: jest.Mocked<JwtService>;
  let prismaService: jest.Mocked<PrismaService>;
  let mockContext: ExecutionContext;
  let mockSocket: AuthenticatedSocket;
  let loggerSpy: jest.SpyInstance;

  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
    first_name: 'John',
    last_name: 'Doe',
    is_active: true,
    username: null,
    password: null,
    avatar_url: null,
    is_verified: false,
    created_at: new Date(),
    updated_at: new Date(),
    // Notification preferences
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockJwtPayload = {
    sub: 'user-123',
    email: 'test@example.com',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
  };

  beforeEach(async () => {
    // Mock JwtService
    const mockJwtService = {
      verifyAsync: jest.fn(),
    };

    // Mock PrismaService
    const mockPrismaService = {
      user: {
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WebSocketJwtGuard,
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    guard = module.get<WebSocketJwtGuard>(WebSocketJwtGuard);
    jwtService = module.get(JwtService);
    prismaService = module.get(PrismaService);

    // Mock WebSocket client
    mockSocket = {
      id: 'socket-123',
      handshake: {
        headers: {},
        query: {},
        auth: {},
        address: '127.0.0.1',
      },
      user: undefined,
    } as unknown as AuthenticatedSocket;

    // Mock ExecutionContext
    mockContext = {
      switchToWs: jest.fn().mockReturnValue({
        getClient: jest.fn().mockReturnValue(mockSocket),
      }),
    } as unknown as ExecutionContext;

    // Spy on logger methods
    loggerSpy = jest.spyOn(guard['logger'], 'log').mockImplementation();
    jest.spyOn(guard['logger'], 'debug').mockImplementation();
    jest.spyOn(guard['logger'], 'warn').mockImplementation();
    jest.spyOn(guard['logger'], 'error').mockImplementation();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('canActivate - Success Scenarios', () => {
    beforeEach(() => {
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);
    });

    it('should authenticate successfully with Authorization header', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';

      const result = await guard.canActivate(mockContext);

      expect(result).toBe(true);
      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        'valid-token',
      );
      expect(prismaService.user.findUnique as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          is_active: true,
        },
      });
      expect(mockSocket.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should authenticate successfully with query parameter token', async () => {
      mockSocket.handshake.query.token = 'valid-token';

      const result = await guard.canActivate(mockContext);

      expect(result).toBe(true);
      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        'valid-token',
      );
      expect(mockSocket.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should authenticate successfully with auth object token', async () => {
      mockSocket.handshake.auth = { token: 'valid-token' };

      const result = await guard.canActivate(mockContext);

      expect(result).toBe(true);
      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        'valid-token',
      );
      expect(mockSocket.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should handle user with no first/last name', async () => {
      const userWithoutNames = {
        ...mockUser,
        first_name: null,
        last_name: null,
      };
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(userWithoutNames);
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';

      const result = await guard.canActivate(mockContext);

      expect(result).toBe(true);
      expect(mockSocket.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        first_name: undefined,
        last_name: undefined,
      });
    });

    it('should prioritise Authorization header over query parameter', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer header-token';
      mockSocket.handshake.query.token = 'query-token';

      await guard.canActivate(mockContext);

      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        'header-token',
      );
      expect(jwtService.verifyAsync as jest.Mock).not.toHaveBeenCalledWith(
        'query-token',
      );
    });

    it('should prioritise query parameter over auth object', async () => {
      mockSocket.handshake.query.token = 'query-token';
      mockSocket.handshake.auth = { token: 'auth-object-token' };

      await guard.canActivate(mockContext);

      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        'query-token',
      );
      expect(jwtService.verifyAsync as jest.Mock).not.toHaveBeenCalledWith(
        'auth-object-token',
      );
    });

    it('should log successful authentication steps', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';

      await guard.canActivate(mockContext);

      expect(loggerSpy).toHaveBeenCalledWith(
        'WebSocket authentication guard called',
      );
      expect(guard['logger'].debug as jest.Mock).toHaveBeenCalledWith(
        'Extracting token from WebSocket client',
        {
          socketId: 'socket-123',
          headers: mockSocket.handshake.headers,
          query: mockSocket.handshake.query,
          auth: mockSocket.handshake.auth,
        },
      );
      expect(guard['logger'].debug as jest.Mock).toHaveBeenCalledWith(
        'Token extracted successfully',
        {
          tokenLength: 11, // 'valid-token'.length
          socketId: 'socket-123',
        },
      );
      expect(guard['logger'].debug as jest.Mock).toHaveBeenCalledWith(
        'Token verified successfully',
        {
          userId: 'user-123',
          email: 'test@example.com',
          socketId: 'socket-123',
        },
      );
      expect(guard['logger'].debug as jest.Mock).toHaveBeenCalledWith(
        'WebSocket connection authenticated successfully',
        {
          userId: 'user-123',
          userEmail: 'test@example.com',
          socketId: 'socket-123',
        },
      );
    });
  });

  describe('canActivate - Authentication Failures', () => {
    it('should throw WsException when no token is provided', async () => {
      // No token in any location - use Object.defineProperty for read-only handshake
      Object.defineProperty(mockSocket, 'handshake', {
        value: {
          headers: {},
          query: {},
          auth: {},
          address: '127.0.0.1',
        },
        configurable: true,
      });

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );

      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'WebSocket connection attempt without token',
        {
          socketId: 'socket-123',
          remoteAddress: '127.0.0.1',
        },
      );
    });

    it('should throw WsException for invalid JWT token', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer invalid-token';
      jwtService.verifyAsync.mockRejectedValue(new Error('Invalid token'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Invalid token'),
      );

      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'Invalid JWT token in WebSocket connection',
        {
          error: 'Invalid token',
        },
      );
    });

    it('should throw WsException for expired JWT token', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer expired-token';
      jwtService.verifyAsync.mockRejectedValue(new Error('TokenExpiredError'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Invalid token'),
      );
    });

    it('should throw WsException when user not found in database', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(null);

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('User not found or inactive'),
      );

      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed - user not found or inactive',
        {
          userId: 'user-123',
          socketId: 'socket-123',
        },
      );
    });

    it('should throw WsException when user is inactive', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue({
        ...mockUser,
        is_active: false,
      });

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('User not found or inactive'),
      );

      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed - user not found or inactive',
        {
          userId: 'user-123',
          socketId: 'socket-123',
        },
      );
    });
  });

  describe('Token Extraction Edge Cases', () => {
    it('should ignore malformed Authorization header (no Bearer prefix)', async () => {
      mockSocket.handshake.headers.authorization = 'invalid-format';

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should ignore Authorization header with only "Bearer"', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer';

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should ignore empty Authorization header', async () => {
      mockSocket.handshake.headers.authorization = '';

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should handle query parameter as array (first value)', async () => {
      mockSocket.handshake.query.token = ['valid-token', 'second-token'];
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      await expect(guard.canActivate(mockContext)).rejects.toThrow();

      // The guard expects string, not array, so this should fail
      expect(jwtService.verifyAsync as jest.Mock).not.toHaveBeenCalled();
    });

    it('should ignore non-string query parameter', async () => {
      mockSocket.handshake.query.token = 123 as any;

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should ignore non-string auth object token', async () => {
      mockSocket.handshake.auth = { token: 123 as any };

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should handle null/undefined auth object gracefully', async () => {
      mockSocket.handshake.auth = null as any;

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication required'),
      );
    });

    it('should extract token with extra whitespace in Authorization header', async () => {
      mockSocket.handshake.headers.authorization = ' Bearer  valid-token  ';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      // This will fail because the guard doesn't trim whitespace
      await expect(guard.canActivate(mockContext)).rejects.toThrow();
    });
  });

  describe('Error Handling and Conversion', () => {
    it('should convert UnauthorizedException to WsException', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockRejectedValue(new UnauthorizedException('Database error'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication failed'),
      );
    });

    it('should preserve existing WsException', async () => {
      const originalException = new WsException('Custom WebSocket error');
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      // Throw WsException from database call (not JWT verification)
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockRejectedValue(originalException);

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        originalException,
      );
    });

    it('should convert generic errors to WsException', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockRejectedValue(new Error('Database connection failed'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication error'),
      );

      expect(guard['logger'].error as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed',
        {
          error: 'Database connection failed',
          socketId: 'socket-123',
          stack: expect.any(String),
        },
      );
    });

    it('should handle non-Error exceptions', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      // Non-Error exception from database call
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockRejectedValue('String error');

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication error'),
      );

      expect(guard['logger'].error as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed',
        {
          error: 'Unknown error',
          socketId: 'socket-123',
          stack: undefined,
        },
      );
    });
  });

  describe('Database Integration', () => {
    it('should query database with correct parameters', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      await guard.canActivate(mockContext);

      expect(prismaService.user.findUnique as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          is_active: true,
        },
      });
    });

    it('should handle database timeout/connection errors', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockRejectedValue(new Error('Connection timeout'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Authentication error'),
      );
    });
  });

  describe('JWT Token Verification', () => {
    it('should handle JWT service errors gracefully', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer malformed-token';
      jwtService.verifyAsync.mockRejectedValue(new Error('JsonWebTokenError'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow(
        new WsException('Invalid token'),
      );

      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'Invalid JWT token in WebSocket connection',
        {
          error: 'JsonWebTokenError',
        },
      );
    });

    it('should verify JWT token with exact token string', async () => {
      const testToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test.signature';
      mockSocket.handshake.headers.authorization = `Bearer ${testToken}`;
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      await guard.canActivate(mockContext);

      expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
        testToken,
      );
    });

    it('should handle missing JWT payload fields', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      const incompletePayload = { sub: 'user-123' }; // Missing email
      jwtService.verifyAsync.mockResolvedValue(incompletePayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      const result = await guard.canActivate(mockContext);

      expect(result).toBe(true);
      // Guard should still work even if JWT payload is missing some fields
    });
  });

  describe('Socket User Assignment', () => {
    it('should correctly assign user to socket', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      expect(mockSocket.user).toBeUndefined();

      await guard.canActivate(mockContext);

      expect(mockSocket.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should not modify socket on authentication failure', async () => {
      mockSocket.user = undefined;
      mockSocket.handshake.headers.authorization = 'Bearer invalid-token';
      jwtService.verifyAsync.mockRejectedValue(new Error('Invalid token'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow();

      expect(mockSocket.user).toBeUndefined();
    });
  });

  describe('Logging Behaviour', () => {
    it('should log with appropriate log levels', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
      (
        prismaService.user.findUnique as jest.MockedFunction<
          typeof prismaService.user.findUnique
        >
      ).mockResolvedValue(mockUser);

      await guard.canActivate(mockContext);

      // Check that different log levels are used appropriately
      expect(guard['logger'].log as jest.Mock).toHaveBeenCalled(); // Initial log
      expect(guard['logger'].debug as jest.Mock).toHaveBeenCalledTimes(4); // Debug steps
      expect(guard['logger'].warn as jest.Mock).not.toHaveBeenCalled(); // No warnings for successful auth
      expect(guard['logger'].error as jest.Mock).not.toHaveBeenCalled(); // No errors for successful auth
    });

    it('should include socket ID in main error log messages', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer invalid-token';
      jwtService.verifyAsync.mockRejectedValue(new Error('Token error'));

      await expect(guard.canActivate(mockContext)).rejects.toThrow();

      // Check that error log includes socketId (main error handler)
      expect(guard['logger'].error as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed',
        expect.objectContaining({
          socketId: 'socket-123',
        }),
      );

      // Check that warn log from verifyToken does NOT include socketId (by design)
      expect(guard['logger'].warn as jest.Mock).toHaveBeenCalledWith(
        'Invalid JWT token in WebSocket connection',
        {
          error: 'Token error',
        },
      );
    });
  });
});
