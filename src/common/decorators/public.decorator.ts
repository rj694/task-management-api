import { SetMetadata, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * Metadata key for identifying public routes
 */
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Public Decorator
 *
 * Marks a route as publicly accessible, bypassing authentication guards.
 * This decorator should be used on endpoints that don't require user authentication,
 * such as login, registration, public content, health checks, etc.
 *
 * When applied, authentication guards should check for this metadata and
 * skip authentication requirements for these routes.
 *
 * @example Basic usage on controller method
 * ```typescript
 * @Controller('auth')
 * export class AuthController {
 *   @Post('login')
 *   @Public()
 *   async login(@Body() loginDto: LoginDto) {
 *     return this.authService.login(loginDto);
 *   }
 *
 *   @Post('register')
 *   @Public()
 *   async register(@Body() registerDto: RegisterDto) {
 *     return this.authService.register(registerDto);
 *   }
 * }
 * ```
 *
 * @example Usage on entire controller
 * ```typescript
 * @Controller('health')
 * @Public()
 * export class HealthController {
 *   @Get()
 *   check() {
 *     return { status: 'ok' };
 *   }
 * }
 * ```
 *
 * @example Usage with Swagger documentation
 * ```typescript
 * @Get('public-data')
 * @Public()
 * @ApiOperation({ summary: 'Get public data' })
 * @ApiResponse({ status: 200, description: 'Returns public data' })
 * async getPublicData() {
 *   return this.dataService.getPublicData();
 * }
 * ```
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Skip Authentication Decorator
 *
 * Alias for @Public() decorator with a more explicit name.
 * Use this when you want to be very clear about skipping authentication.
 *
 * @example
 * ```typescript
 * @Get('documentation')
 * @SkipAuth()
 * async getDocs() {
 *   return this.docsService.getApiDocs();
 * }
 * ```
 */
export const SkipAuth = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Anonymous Access Decorator
 *
 * Another alias for @Public() decorator, used when you want to emphasise
 * that the route allows anonymous access.
 *
 * @example
 * ```typescript
 * @Get('terms')
 * @AnonymousAccess()
 * async getTerms() {
 *   return this.legalService.getTermsOfService();
 * }
 * ```
 */
export const AnonymousAccess = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Utility function to check if a route is marked as public
 *
 * This function can be used in guards to determine whether to skip authentication.
 *
 * @example Usage in JWT Guard
 * ```typescript
 * import { Reflector } from '@nestjs/core';
 * import { isPublicRoute } from './decorators/public.decorator';
 *
 * @Injectable()
 * export class JwtAuthGuard extends AuthGuard('jwt') {
 *   constructor(private reflector: Reflector) {
 *     super();
 *   }
 *
 *   canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
 *     if (isPublicRoute(this.reflector, context)) {
 *       return true;
 *     }
 *     return super.canActivate(context);
 *   }
 * }
 * ```
 */
export const isPublicRoute = (
  reflector: Reflector,
  context: ExecutionContext,
): boolean => {
  return (
    reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) || false
  );
};
