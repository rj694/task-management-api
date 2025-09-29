import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import type { Request } from 'express';

/**
 * Extended request interface with client IP
 */
export interface RequestWithClientIp extends Request {
  clientIp?: string;
}

/**
 * Interceptor to extract and attach the real client IP address to requests
 *
 * Handles various proxy configurations and headers to determine the actual
 * client IP address, considering load balancers and reverse proxies.
 */
@Injectable()
export class ClientIpInterceptor implements NestInterceptor {
  /**
   * Intercept requests to extract and attach client IP
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<RequestWithClientIp>();

    // Extract the real client IP
    const clientIp = this.extractClientIp(request);

    // Attach to request for downstream use
    request.clientIp = clientIp;

    return next.handle();
  }

  /**
   * Extract the real client IP address from the request
   *
   * Checks various headers and request properties to determine the actual
   * client IP, accounting for proxies and load balancers.
   *
   * @param request - The incoming HTTP request
   * @returns The client's IP address
   */
  private extractClientIp(request: Request): string {
    // Priority order for IP extraction

    // 1. CF-Connecting-IP (Cloudflare)
    const cfConnectingIp = request.headers['cf-connecting-ip'];
    if (cfConnectingIp && typeof cfConnectingIp === 'string') {
      return this.sanitizeIp(cfConnectingIp);
    }

    // 2. X-Real-IP (Nginx proxy)
    const xRealIp = request.headers['x-real-ip'];
    if (xRealIp && typeof xRealIp === 'string') {
      return this.sanitizeIp(xRealIp);
    }

    // 3. X-Forwarded-For (standard proxy header)
    const xForwardedFor = request.headers['x-forwarded-for'];
    if (xForwardedFor) {
      // Can be comma-separated list, take the first (original client)
      const ips =
        typeof xForwardedFor === 'string'
          ? xForwardedFor.split(',').map(ip => ip.trim())
          : [xForwardedFor[0]];

      if (ips.length > 0 && ips[0]) {
        return this.sanitizeIp(ips[0]);
      }
    }

    // 4. X-Client-IP (some proxies)
    const xClientIp = request.headers['x-client-ip'];
    if (xClientIp && typeof xClientIp === 'string') {
      return this.sanitizeIp(xClientIp);
    }

    // 5. request.ip (Express's best guess)
    if (request.ip) {
      return this.sanitizeIp(request.ip);
    }

    // 6. request.connection.remoteAddress (fallback)
    if (request.socket && request.socket.remoteAddress) {
      return this.sanitizeIp(request.socket.remoteAddress);
    }

    // Default fallback
    return '0.0.0.0';
  }

  /**
   * Sanitise and normalise IP address
   *
   * @param ip - Raw IP address string
   * @returns Sanitised IP address
   */
  private sanitizeIp(ip: string): string {
    // Remove IPv6 prefix if present (::ffff:192.168.1.1 -> 192.168.1.1)
    if (ip.startsWith('::ffff:')) {
      return ip.substring(7);
    }

    // Handle IPv6 localhost
    if (ip === '::1') {
      return '127.0.0.1';
    }

    // Remove port if present (192.168.1.1:8080 -> 192.168.1.1)
    const portIndex = ip.lastIndexOf(':');
    if (portIndex > 0 && !ip.includes('[')) {
      // Check if it's not an IPv6 address
      const possiblePort = ip.substring(portIndex + 1);
      if (/^\d+$/.test(possiblePort)) {
        return ip.substring(0, portIndex);
      }
    }

    return ip;
  }

  /**
   * Check if an IP address is from a private network
   *
   * @param ip - IP address to check
   * @returns True if the IP is private
   */
  isPrivateIp(ip: string): boolean {
    const parts = ip.split('.').map(Number);

    if (parts.length !== 4) {
      return false; // Not a valid IPv4
    }

    // Check for private IP ranges
    // 10.0.0.0 - 10.255.255.255
    if (parts[0] === 10) {
      return true;
    }

    // 172.16.0.0 - 172.31.255.255
    if (
      parts[0] === 172 &&
      parts[1] !== undefined &&
      parts[1] >= 16 &&
      parts[1] <= 31
    ) {
      return true;
    }

    // 192.168.0.0 - 192.168.255.255
    if (parts[0] === 192 && parts[1] !== undefined && parts[1] === 168) {
      return true;
    }

    // 127.0.0.0 - 127.255.255.255 (loopback)
    if (parts[0] === 127) {
      return true;
    }

    return false;
  }
}
