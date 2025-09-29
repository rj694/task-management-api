import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';
import {
  ClientIpInterceptor,
  type RequestWithClientIp,
} from './client-ip.interceptor';
import type { Socket } from 'net';

describe('ClientIpInterceptor', () => {
  let interceptor: ClientIpInterceptor;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ClientIpInterceptor],
    }).compile();

    interceptor = module.get<ClientIpInterceptor>(ClientIpInterceptor);
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  describe('intercept', () => {
    let mockCallHandler: CallHandler;
    let mockExecutionContext: ExecutionContext;
    let mockRequest: RequestWithClientIp;

    beforeEach(() => {
      mockCallHandler = {
        handle: jest.fn().mockReturnValue(of('test')),
      };

      mockRequest = {
        headers: {},
        ip: undefined,
        socket: undefined,
      } as unknown as RequestWithClientIp;

      mockExecutionContext = {
        switchToHttp: jest.fn().mockReturnValue({
          getRequest: jest.fn().mockReturnValue(mockRequest),
        }),
      } as unknown as ExecutionContext;
    });

    it('should extract client IP and attach to request', () => {
      mockRequest = {
        ...mockRequest,
        ip: '192.168.1.1',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('192.168.1.1');
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should prioritise CF-Connecting-IP header', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'cf-connecting-ip': '203.0.113.1',
          'x-real-ip': '203.0.113.2',
          'x-forwarded-for': '203.0.113.3',
        },
        ip: '203.0.113.4',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.1');
    });

    it('should use X-Real-IP when CF-Connecting-IP is not available', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'x-real-ip': '203.0.113.2',
          'x-forwarded-for': '203.0.113.3',
        },
        ip: '203.0.113.4',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.2');
    });

    it('should use X-Forwarded-For when other headers are not available', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'x-forwarded-for': '203.0.113.3, 10.0.0.1, 192.168.1.1',
        },
        ip: '203.0.113.4',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.3');
    });

    it('should handle X-Forwarded-For as array', () => {
      mockRequest.headers = {
        'x-forwarded-for': ['203.0.113.3, 10.0.0.1'],
      };

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.3');
    });

    it('should use X-Client-IP when other headers are not available', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'x-client-ip': '203.0.113.5',
        },
        ip: '203.0.113.4',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.5');
    });

    it('should use request.ip when headers are not available', () => {
      mockRequest = {
        ...mockRequest,
        ip: '203.0.113.4',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.4');
    });

    it('should use socket remote address as fallback', () => {
      mockRequest.socket = {
        remoteAddress: '203.0.113.6',
      } as Socket;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.6');
    });

    it('should use default fallback when no IP is found', () => {
      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('0.0.0.0');
    });

    it('should ignore empty header values', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'cf-connecting-ip': '',
          'x-real-ip': '',
          'x-forwarded-for': '',
        },
        ip: '192.168.1.1',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('192.168.1.1');
    });

    it('should handle non-string header values', () => {
      mockRequest = {
        ...mockRequest,
        headers: {
          'cf-connecting-ip': ['203.0.113.1'] as any,
          'x-real-ip': 123 as any,
        },
        ip: '192.168.1.1',
      } as unknown as RequestWithClientIp;

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('192.168.1.1');
    });
  });

  describe('sanitizeIp', () => {
    it('should remove IPv6 prefix', () => {
      const result = (interceptor as any).sanitizeIp('::ffff:192.168.1.1');
      expect(result).toBe('192.168.1.1');
    });

    it('should convert IPv6 localhost to IPv4', () => {
      const result = (interceptor as any).sanitizeIp('::1');
      expect(result).toBe('127.0.0.1');
    });

    it('should remove port from IPv4 address', () => {
      const result = (interceptor as any).sanitizeIp('192.168.1.1:8080');
      expect(result).toBe('192.168.1.1');
    });

    it('should not remove port from IPv6 address', () => {
      const ipv6 = '2001:db8::1:80';
      const result = (interceptor as any).sanitizeIp(ipv6);
      expect(result).toBe(ipv6);
    });

    it('should handle IPv6 addresses with brackets', () => {
      const ipv6 = '[2001:db8::1]:8080';
      const result = (interceptor as any).sanitizeIp(ipv6);
      expect(result).toBe(ipv6);
    });

    it('should return IP unchanged when no modifications needed', () => {
      const result = (interceptor as any).sanitizeIp('203.0.113.1');
      expect(result).toBe('203.0.113.1');
    });

    it('should handle edge cases with colons', () => {
      const result = (interceptor as any).sanitizeIp('192.168.1.1:');
      expect(result).toBe('192.168.1.1:');
    });

    it('should not remove non-numeric port-like strings', () => {
      const result = (interceptor as any).sanitizeIp('192.168.1.1:abc');
      expect(result).toBe('192.168.1.1:abc');
    });
  });

  describe('isPrivateIp', () => {
    it('should identify 10.x.x.x as private', () => {
      expect(interceptor.isPrivateIp('10.0.0.1')).toBe(true);
      expect(interceptor.isPrivateIp('10.255.255.255')).toBe(true);
      expect(interceptor.isPrivateIp('10.123.45.67')).toBe(true);
    });

    it('should identify 172.16.x.x - 172.31.x.x as private', () => {
      expect(interceptor.isPrivateIp('172.16.0.1')).toBe(true);
      expect(interceptor.isPrivateIp('172.31.255.255')).toBe(true);
      expect(interceptor.isPrivateIp('172.20.10.5')).toBe(true);
    });

    it('should not identify 172.15.x.x or 172.32.x.x as private', () => {
      expect(interceptor.isPrivateIp('172.15.0.1')).toBe(false);
      expect(interceptor.isPrivateIp('172.32.0.1')).toBe(false);
    });

    it('should identify 192.168.x.x as private', () => {
      expect(interceptor.isPrivateIp('192.168.1.1')).toBe(true);
      expect(interceptor.isPrivateIp('192.168.0.1')).toBe(true);
      expect(interceptor.isPrivateIp('192.168.255.255')).toBe(true);
    });

    it('should identify 127.x.x.x as private (loopback)', () => {
      expect(interceptor.isPrivateIp('127.0.0.1')).toBe(true);
      expect(interceptor.isPrivateIp('127.1.2.3')).toBe(true);
      expect(interceptor.isPrivateIp('127.255.255.255')).toBe(true);
    });

    it('should identify public IPs as not private', () => {
      expect(interceptor.isPrivateIp('8.8.8.8')).toBe(false);
      expect(interceptor.isPrivateIp('203.0.113.1')).toBe(false);
      expect(interceptor.isPrivateIp('1.1.1.1')).toBe(false);
      expect(interceptor.isPrivateIp('74.125.224.72')).toBe(false);
    });

    it('should handle invalid IP formats', () => {
      expect(interceptor.isPrivateIp('invalid')).toBe(false);
      expect(interceptor.isPrivateIp('192.168.1')).toBe(false);
      expect(interceptor.isPrivateIp('192.168.1.1.1')).toBe(false);
      expect(interceptor.isPrivateIp('')).toBe(false);
    });

    it('should handle edge cases with non-numeric parts', () => {
      expect(interceptor.isPrivateIp('192.168.a.1')).toBe(false);
      expect(interceptor.isPrivateIp('10.0.0.x')).toBe(false);
    });

    it('should handle boundary cases for 172.16-31 range', () => {
      // Just below the range
      expect(interceptor.isPrivateIp('172.15.255.255')).toBe(false);
      // Just above the range
      expect(interceptor.isPrivateIp('172.32.0.0')).toBe(false);
      // At the boundaries
      expect(interceptor.isPrivateIp('172.16.0.0')).toBe(true);
      expect(interceptor.isPrivateIp('172.31.255.255')).toBe(true);
    });

    it('should handle other 192.x.x.x ranges', () => {
      expect(interceptor.isPrivateIp('192.167.1.1')).toBe(false);
      expect(interceptor.isPrivateIp('192.169.1.1')).toBe(false);
    });
  });

  describe('integration tests', () => {
    it('should handle complete flow with IPv6 prefix removal', () => {
      const mockCallHandler: CallHandler = {
        handle: jest.fn().mockReturnValue(of('test')),
      };

      const mockRequest = {
        headers: {
          'x-forwarded-for': '::ffff:203.0.113.1, ::ffff:192.168.1.1',
        },
        clientIp: undefined,
      } as unknown as RequestWithClientIp;

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
        }),
      } as ExecutionContext;

      interceptor.intercept(mockContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('203.0.113.1');
    });

    it('should handle empty X-Forwarded-For list', () => {
      const mockCallHandler: CallHandler = {
        handle: jest.fn().mockReturnValue(of('test')),
      };

      const mockRequest = {
        headers: {
          'x-forwarded-for': '',
        },
        ip: '192.168.1.1',
        clientIp: undefined,
      } as unknown as RequestWithClientIp;

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
        }),
      } as ExecutionContext;

      interceptor.intercept(mockContext, mockCallHandler);

      expect(mockRequest.clientIp).toBe('192.168.1.1');
    });
  });
});
