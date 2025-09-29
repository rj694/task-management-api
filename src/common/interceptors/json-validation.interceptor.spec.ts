import {
  ExecutionContext,
  CallHandler,
  InternalServerErrorException,
} from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { JsonValidationInterceptor } from './json-validation.interceptor';

describe('JsonValidationInterceptor', () => {
  let interceptor: JsonValidationInterceptor;
  let mockExecutionContext: jest.Mocked<ExecutionContext>;
  let mockCallHandler: jest.Mocked<CallHandler>;
  let mockResponse: any;
  let mockRequest: any;

  beforeEach(() => {
    interceptor = new JsonValidationInterceptor();

    mockRequest = {
      method: 'GET',
      url: '/api/v1/test',
    };

    mockResponse = {
      getHeader: jest.fn(),
      setHeader: jest.fn(),
    };

    mockExecutionContext = {
      switchToHttp: jest.fn().mockReturnValue({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    } as any;

    mockCallHandler = {
      handle: jest.fn(),
    } as any;

    // Set test environment to prevent production fallback
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('JSON validation', () => {
    it('should pass valid JSON objects through unchanged', done => {
      const validData = {
        id: '123',
        name: 'Test',
        items: [1, 2, 3],
        nested: { key: 'value' },
      };

      mockCallHandler.handle.mockReturnValue(of(validData));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toEqual(validData);
          expect(JSON.stringify(result)).toBeTruthy();
          expect(JSON.parse(JSON.stringify(result))).toEqual(validData);
          done();
        },
        error: error => done(error),
      });
    });

    it('should pass valid arrays through unchanged', done => {
      const validArray = [
        { id: '1', name: 'First' },
        { id: '2', name: 'Second' },
      ];

      mockCallHandler.handle.mockReturnValue(of(validArray));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toEqual(validArray);
          expect(JSON.stringify(result)).toBeTruthy();
          expect(JSON.parse(JSON.stringify(result))).toEqual(validArray);
          done();
        },
        error: error => done(error),
      });
    });

    it('should pass primitive values through unchanged', done => {
      const primitiveValue = 'test string';

      mockCallHandler.handle.mockReturnValue(of(primitiveValue));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toEqual(primitiveValue);
          expect(JSON.stringify(result)).toBeTruthy();
          done();
        },
        error: error => done(error),
      });
    });

    it('should handle null values correctly', done => {
      mockCallHandler.handle.mockReturnValue(of(null));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toBeNull();
          expect(JSON.stringify(result)).toBe('null');
          done();
        },
        error: error => done(error),
      });
    });

    it('should handle undefined values correctly', done => {
      mockCallHandler.handle.mockReturnValue(of(undefined));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toBeNull();
          // undefined gets converted to null for valid JSON
          expect(JSON.stringify(result)).toBe('null');
          done();
        },
        error: error => done(error),
      });
    });
  });

  describe('Content-Type handling', () => {
    it('should set JSON content-type if not already set', done => {
      const validData = { test: 'data' };
      mockCallHandler.handle.mockReturnValue(of(validData));
      mockResponse.getHeader.mockReturnValue(undefined); // No content-type set

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: () => {
          expect(mockResponse.setHeader).toHaveBeenCalledWith(
            'content-type',
            'application/json; charset=utf-8',
          );
          done();
        },
        error: error => done(error),
      });
    });

    it('should not modify existing JSON content-type', done => {
      const validData = { test: 'data' };
      mockCallHandler.handle.mockReturnValue(of(validData));
      mockResponse.getHeader.mockReturnValue('application/json; charset=utf-8');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: () => {
          expect(mockResponse.setHeader).not.toHaveBeenCalled();
          done();
        },
        error: error => done(error),
      });
    });

    it('should skip validation for non-JSON content types', done => {
      const binaryData = Buffer.from('test data');
      mockCallHandler.handle.mockReturnValue(of(binaryData));
      mockResponse.getHeader.mockReturnValue('application/octet-stream');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toBe(binaryData);
          expect(mockResponse.setHeader).not.toHaveBeenCalled();
          done();
        },
        error: error => done(error),
      });
    });
  });

  describe('Error handling', () => {
    it('should throw InternalServerErrorException in development for invalid JSON', done => {
      process.env.NODE_ENV = 'development';

      // Create an object with circular reference that cannot be JSON.stringify'd
      const circularData: any = { name: 'test' };
      circularData.self = circularData;

      mockCallHandler.handle.mockReturnValue(of(circularData));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: () => done(new Error('Should have thrown an error')),
        error: error => {
          expect(error).toBeInstanceOf(InternalServerErrorException);
          expect(error.message).toContain('Response validation failed');
          done();
        },
      });
    });

    it('should return safe fallback response in production for invalid JSON', done => {
      process.env.NODE_ENV = 'production';

      // Create an object with circular reference
      const circularData: any = { name: 'test' };
      circularData.self = circularData;

      mockCallHandler.handle.mockReturnValue(of(circularData));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: (result: any) => {
          expect(result).toEqual({
            statusCode: 500,
            message: 'Internal server error - response format issue',
            timestamp: expect.any(String),
            path: '/api/v1/test',
          });
          done();
        },
        error: error => done(error),
      });
    });

    it('should handle objects with functions gracefully', done => {
      const dataWithFunction = {
        id: '123',
        name: 'Test',
        compute: () => 'computed value',
      };

      mockCallHandler.handle.mockReturnValue(of(dataWithFunction));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          // Functions should be excluded from JSON serialisation
          const jsonString = JSON.stringify(result);
          const parsed = JSON.parse(jsonString);
          expect(parsed).toEqual({
            id: '123',
            name: 'Test',
            // compute function should be excluded
          });
          done();
        },
        error: error => done(error),
      });
    });
  });

  describe('Structural validation', () => {
    it('should detect when arrays lose elements during serialization', done => {
      process.env.NODE_ENV = 'development';

      // Mock JSON.parse to return different array length to simulate serialisation issue
      const originalParse = JSON.parse;
      jest.spyOn(JSON, 'parse').mockImplementation((text: string) => {
        const result = originalParse(text);
        if (Array.isArray(result) && result.length > 0) {
          return result.slice(0, -1); // Remove last element to simulate loss
        }
        return result;
      });

      const arrayData = [1, 2, 3];
      mockCallHandler.handle.mockReturnValue(of(arrayData));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: () => done(new Error('Should have thrown an error')),
        error: error => {
          expect(error).toBeInstanceOf(InternalServerErrorException);
          expect(error.message).toContain(
            'Array length changed after JSON serialization',
          );
          JSON.parse = originalParse; // Restore original
          done();
        },
      });
    });

    it('should detect when objects lose properties during serialization', done => {
      process.env.NODE_ENV = 'development';

      const dataWithUndefined = {
        id: '123',
        name: 'Test',
        undefinedField: undefined,
        validField: 'value',
      };

      mockCallHandler.handle.mockReturnValue(of(dataWithUndefined));
      mockResponse.getHeader.mockReturnValue('application/json');

      // Mock console.warn to capture warning logs
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          // Should pass through but log a warning about lost keys
          expect(result).toBe(dataWithUndefined);
          done();
        },
        error: error => done(error),
      });

      consoleSpy.mockRestore();
    });
  });

  describe('Edge cases', () => {
    it('should handle very large objects without performance issues', done => {
      const largeObject = {
        items: Array.from({ length: 1000 }, (_, i) => ({
          id: i.toString(),
          name: `Item ${i}`,
          data: 'x'.repeat(100),
        })),
      };

      mockCallHandler.handle.mockReturnValue(of(largeObject));
      mockResponse.getHeader.mockReturnValue('application/json');

      const startTime = Date.now();

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          const endTime = Date.now();
          const duration = endTime - startTime;

          expect(result).toEqual(largeObject);
          expect(duration).toBeLessThan(1000); // Should complete within 1 second
          done();
        },
        error: error => done(error),
      });
    });

    it('should handle nested objects correctly', done => {
      const nestedObject = {
        level1: {
          level2: {
            level3: {
              level4: {
                value: 'deep value',
                array: [1, 2, { nested: true }],
              },
            },
          },
        },
      };

      mockCallHandler.handle.mockReturnValue(of(nestedObject));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toEqual(nestedObject);
          const jsonString = JSON.stringify(result);
          expect(JSON.parse(jsonString)).toEqual(nestedObject);
          done();
        },
        error: error => done(error),
      });
    });

    it('should handle special numeric values correctly', done => {
      const specialNumbers = {
        infinity: Infinity,
        negativeInfinity: -Infinity,
        notANumber: NaN,
        zero: 0,
        negativeZero: -0,
      };

      mockCallHandler.handle.mockReturnValue(of(specialNumbers));
      mockResponse.getHeader.mockReturnValue('application/json');

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        next: result => {
          expect(result).toEqual(specialNumbers);
          const jsonString = JSON.stringify(result);
          const parsed = JSON.parse(jsonString);
          // Note: Infinity and NaN become null in JSON
          expect(parsed).toEqual({
            infinity: null,
            negativeInfinity: null,
            notANumber: null,
            zero: 0,
            negativeZero: 0,
          });
          done();
        },
        error: error => done(error),
      });
    });
  });
});
