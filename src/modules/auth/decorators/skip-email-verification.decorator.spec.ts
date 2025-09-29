import { Reflector } from '@nestjs/core';
import { SkipEmailVerification } from './skip-email-verification.decorator';
import { SKIP_EMAIL_VERIFICATION_KEY } from '../guards/email-verified.guard';

describe('SkipEmailVerification Decorator', () => {
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
  });

  it('should set metadata with the correct key and value', () => {
    // Define a test class and method
    class TestController {
      @SkipEmailVerification()
      testMethod(): void {
        // Test method
      }

      normalMethod(): void {
        // Normal method without decorator
      }
    }

    const controller = new TestController();

    // Check that the metadata is set on the decorated method
    const skipEmailVerification = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.testMethod,
    );

    expect(skipEmailVerification).toBe(true);
  });

  it('should not set metadata on non-decorated methods', () => {
    class TestController {
      @SkipEmailVerification()
      decoratedMethod(): void {
        // Decorated method
      }

      normalMethod(): void {
        // Normal method without decorator
      }
    }

    const controller = new TestController();

    // Check that metadata is not set on the normal method
    const skipEmailVerification = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.normalMethod,
    );

    expect(skipEmailVerification).toBeUndefined();
  });

  it('should work when applied to a class', () => {
    @SkipEmailVerification()
    class TestController {
      testMethod(): void {
        // Test method
      }
    }

    // Check that the metadata is set on the class
    const skipEmailVerification = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      TestController,
    );

    expect(skipEmailVerification).toBe(true);
  });

  it('should allow multiple applications of the decorator', () => {
    class TestController {
      @SkipEmailVerification()
      firstMethod(): void {
        // First decorated method
      }

      @SkipEmailVerification()
      secondMethod(): void {
        // Second decorated method
      }

      normalMethod(): void {
        // Normal method
      }
    }

    const controller = new TestController();

    // Both decorated methods should have the metadata
    const firstMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.firstMethod,
    );
    const secondMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.secondMethod,
    );
    const normalMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.normalMethod,
    );

    expect(firstMethodSkip).toBe(true);
    expect(secondMethodSkip).toBe(true);
    expect(normalMethodSkip).toBeUndefined();
  });

  it('should work with inheritance', () => {
    class BaseController {
      @SkipEmailVerification()
      baseMethod(): void {
        // Base method with decorator
      }
    }

    class DerivedController extends BaseController {
      @SkipEmailVerification()
      derivedMethod(): void {
        // Derived method with decorator
      }

      normalMethod(): void {
        // Normal method without decorator
      }
    }

    const derivedController = new DerivedController();

    // Check metadata on inherited method
    const baseMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      derivedController.baseMethod,
    );

    // Check metadata on own method
    const derivedMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      derivedController.derivedMethod,
    );

    // Check normal method has no metadata
    const normalMethodSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      derivedController.normalMethod,
    );

    expect(baseMethodSkip).toBe(true);
    expect(derivedMethodSkip).toBe(true);
    expect(normalMethodSkip).toBeUndefined();
  });

  it('should use the correct metadata key from email-verified guard', () => {
    class TestController {
      @SkipEmailVerification()
      testMethod(): void {
        // Test method
      }
    }

    const controller = new TestController();

    // Verify that the key used is exactly the one exported from the guard
    expect(SKIP_EMAIL_VERIFICATION_KEY).toBeDefined();
    expect(typeof SKIP_EMAIL_VERIFICATION_KEY).toBe('string');

    // The metadata should be retrievable using the guard's key
    const metadata = reflector.get(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.testMethod,
    );
    expect(metadata).toBe(true);

    // And should not be retrievable using a different key
    const wrongKeyMetadata = reflector.get('wrong-key', controller.testMethod);
    expect(wrongKeyMetadata).toBeUndefined();
  });

  it('should handle edge cases gracefully', () => {
    class TestController {
      @SkipEmailVerification()
      async asyncMethod(): Promise<void> {
        // Async method with decorator
      }

      @SkipEmailVerification()
      methodWithParams(param1: string, param2: number): string {
        return `${param1}-${param2}`;
      }

      @SkipEmailVerification()
      methodWithReturnType(): { success: boolean } {
        return { success: true };
      }
    }

    const controller = new TestController();

    // All methods should have the metadata regardless of their signatures
    const asyncSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.asyncMethod,
    );
    const paramsSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.methodWithParams,
    );
    const returnTypeSkip = reflector.get<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      controller.methodWithReturnType,
    );

    expect(asyncSkip).toBe(true);
    expect(paramsSkip).toBe(true);
    expect(returnTypeSkip).toBe(true);
  });
});
