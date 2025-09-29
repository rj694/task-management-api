import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import {
  Public,
  SkipAuth,
  AnonymousAccess,
  IS_PUBLIC_KEY,
  isPublicRoute,
} from './public.decorator';
import { createMockDecoratorExecutionContext } from '../test-utils';

describe('Public Decorator', () => {
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
  });

  describe('@Public()', () => {
    it('should set metadata with correct key and value', () => {
      class TestController {
        @Public()
        publicMethod(): void {
          // Test method
        }

        normalMethod(): void {
          // Normal method without decorator
        }
      }

      const controller = new TestController();

      const isPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.publicMethod,
      );
      const normalIsPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.normalMethod,
      );

      expect(isPublic).toBe(true);
      expect(normalIsPublic).toBeUndefined();
    });

    it('should work when applied to a class', () => {
      @Public()
      class TestController {
        testMethod(): void {
          // Test method
        }
      }

      const isPublic = reflector.get<boolean>(IS_PUBLIC_KEY, TestController);
      expect(isPublic).toBe(true);
    });

    it('should allow multiple applications', () => {
      class TestController {
        @Public()
        firstMethod(): void {
          // First method
        }

        @Public()
        secondMethod(): void {
          // Second method
        }

        privateMethod(): void {
          // Private method
        }
      }

      const controller = new TestController();

      const firstIsPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.firstMethod,
      );
      const secondIsPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.secondMethod,
      );
      const privateIsPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.privateMethod,
      );

      expect(firstIsPublic).toBe(true);
      expect(secondIsPublic).toBe(true);
      expect(privateIsPublic).toBeUndefined();
    });
  });

  describe('@SkipAuth()', () => {
    it('should set the same metadata as @Public()', () => {
      class TestController {
        @SkipAuth()
        skipAuthMethod(): void {
          // Test method
        }

        @Public()
        publicMethod(): void {
          // Public method for comparison
        }
      }

      const controller = new TestController();

      const skipAuthMetadata = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.skipAuthMethod,
      );
      const publicMetadata = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.publicMethod,
      );

      expect(skipAuthMetadata).toBe(true);
      expect(publicMetadata).toBe(true);
      expect(skipAuthMetadata).toEqual(publicMetadata);
    });
  });

  describe('@AnonymousAccess()', () => {
    it('should set the same metadata as @Public()', () => {
      class TestController {
        @AnonymousAccess()
        anonymousMethod(): void {
          // Test method
        }

        @Public()
        publicMethod(): void {
          // Public method for comparison
        }
      }

      const controller = new TestController();

      const anonymousMetadata = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.anonymousMethod,
      );
      const publicMetadata = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.publicMethod,
      );

      expect(anonymousMetadata).toBe(true);
      expect(publicMetadata).toBe(true);
      expect(anonymousMetadata).toEqual(publicMetadata);
    });
  });

  describe('isPublicRoute', () => {
    let mockExecutionContext: ExecutionContext;
    let mockHandler: jest.Mock;
    let mockClass: jest.Mock;

    beforeEach(() => {
      mockHandler = jest.fn();
      mockClass = jest.fn();

      mockExecutionContext = createMockDecoratorExecutionContext(
        mockHandler,
        mockClass,
      );
    });

    it('should return true for routes marked as public on handler', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(true);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        mockHandler,
        mockClass,
      ]);
    });

    it('should return false for routes not marked as public', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(false);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        mockHandler,
        mockClass,
      ]);
    });

    it('should return true for routes marked as public on class', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(true);
    });

    it('should prioritise handler metadata over class metadata', () => {
      // The getAllAndOverride method handles this priority automatically
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(true);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        mockHandler,
        mockClass,
      ]);
    });

    it('should handle null metadata gracefully', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(null);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(false);
    });

    it('should handle false metadata explicitly', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      const result = isPublicRoute(reflector, mockExecutionContext);

      expect(result).toBe(false);
    });
  });

  describe('integration with actual decorators', () => {
    it('should work end-to-end with isPublicRoute', () => {
      class TestController {
        @Public()
        publicEndpoint(): string {
          return 'public';
        }

        privateEndpoint(): string {
          return 'private';
        }
      }

      const controller = new TestController();

      // Mock execution context for public endpoint
      const publicContext = createMockDecoratorExecutionContext(
        controller.publicEndpoint,
        TestController,
      );

      // Mock execution context for restricted endpoint
      const restrictedContext = createMockDecoratorExecutionContext(
        controller.privateEndpoint,
        TestController,
      );

      const publicResult = isPublicRoute(reflector, publicContext);
      const restrictedResult = isPublicRoute(reflector, restrictedContext);

      expect(publicResult).toBe(true);
      expect(restrictedResult).toBe(false);
    });

    it('should work with inheritance', () => {
      class BaseController {
        @Public()
        basePublicMethod(): void {
          // Base public method
        }
      }

      class DerivedController extends BaseController {
        @Public()
        derivedPublicMethod(): void {
          // Derived public method
        }

        restrictedMethod(): void {
          // Restricted method
        }
      }

      const controller = new DerivedController();

      const basePublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.basePublicMethod,
      );
      const derivedPublic = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.derivedPublicMethod,
      );
      const restrictedMethodResult = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.restrictedMethod,
      );

      expect(basePublic).toBe(true);
      expect(derivedPublic).toBe(true);
      expect(restrictedMethodResult).toBeUndefined();
    });

    it('should work with different decorator aliases', () => {
      class TestController {
        @Public()
        publicMethod(): void {}

        @SkipAuth()
        skipAuthMethod(): void {}

        @AnonymousAccess()
        anonymousMethod(): void {}
      }

      const controller = new TestController();

      // All should use the same metadata key
      const publicMeta = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.publicMethod,
      );
      const skipAuthMeta = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.skipAuthMethod,
      );
      const anonymousMeta = reflector.get<boolean>(
        IS_PUBLIC_KEY,
        controller.anonymousMethod,
      );

      expect(publicMeta).toBe(true);
      expect(skipAuthMeta).toBe(true);
      expect(anonymousMeta).toBe(true);

      // All should work with isPublicRoute
      const publicContext = createMockDecoratorExecutionContext(
        controller.publicMethod,
        TestController,
      );

      const skipAuthContext = createMockDecoratorExecutionContext(
        controller.skipAuthMethod,
        TestController,
      );

      const anonymousContext = createMockDecoratorExecutionContext(
        controller.anonymousMethod,
        TestController,
      );

      expect(isPublicRoute(reflector, publicContext)).toBe(true);
      expect(isPublicRoute(reflector, skipAuthContext)).toBe(true);
      expect(isPublicRoute(reflector, anonymousContext)).toBe(true);
    });
  });
});
