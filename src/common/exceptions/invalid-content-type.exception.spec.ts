import { BadRequestException } from '@nestjs/common';
import {
  InvalidContentTypeException,
  ContentTypeErrorDetails,
} from './invalid-content-type.exception';

describe('InvalidContentTypeException', () => {
  describe('Constructor', () => {
    it('should create exception with complete details', () => {
      const details: ContentTypeErrorDetails = {
        receivedContentType: 'text/plain',
        expectedContentTypes: ['application/json'],
        endpoint: '/api/v1/tasks',
        method: 'POST',
        isFileUploadEndpoint: false,
        suggestions: [
          'Change Content-Type header to application/json',
          'Ensure request body contains valid JSON',
        ],
      };

      const exception = new InvalidContentTypeException(details);

      expect(exception).toBeInstanceOf(BadRequestException);
      expect(exception.message).toContain(
        'Invalid Content-Type header for POST /api/v1/tasks',
      );
      expect(exception.message).toContain('Received: text/plain');
      expect(exception.message).toContain('Expected: application/json');
      expect(exception.message).toContain(
        'For JSON data, use Content-Type: application/json',
      );
    });

    it('should handle missing receivedContentType', () => {
      const details: ContentTypeErrorDetails = {
        receivedContentType: undefined,
        expectedContentTypes: ['application/json'],
        endpoint: '/api/v1/tasks',
        method: 'POST',
        suggestions: ['Add Content-Type header'],
      };

      const exception = new InvalidContentTypeException(details);

      expect(exception.message).toContain('Received: missing');
      expect(exception.message).toContain('Expected: application/json');
    });

    it('should provide file upload guidance for file upload endpoints', () => {
      const details: ContentTypeErrorDetails = {
        receivedContentType: 'application/json',
        expectedContentTypes: ['multipart/form-data'],
        endpoint: '/api/v1/tasks/attachments',
        method: 'POST',
        isFileUploadEndpoint: true,
        suggestions: ['Use multipart/form-data for file uploads'],
      };

      const exception = new InvalidContentTypeException(details);

      expect(exception.message).toContain(
        'For file uploads, use Content-Type: multipart/form-data',
      );
    });

    it('should handle multiple expected content types', () => {
      const details: ContentTypeErrorDetails = {
        receivedContentType: 'text/plain',
        expectedContentTypes: ['application/json', 'multipart/form-data'],
        endpoint: '/api/v1/tasks',
        method: 'POST',
        suggestions: ['Use correct content type'],
      };

      const exception = new InvalidContentTypeException(details);

      expect(exception.message).toContain(
        'Expected: application/json, multipart/form-data',
      );
    });

    it('should create structured error response', () => {
      const details: ContentTypeErrorDetails = {
        receivedContentType: 'text/plain',
        expectedContentTypes: ['application/json'],
        endpoint: '/api/v1/tasks',
        method: 'POST',
        suggestions: ['Test suggestion'],
      };

      const exception = new InvalidContentTypeException(details);
      const response = exception.getResponse() as any;

      expect(response.statusCode).toBe(400);
      expect(response.error).toBe('Invalid Content-Type');
      expect(response.isContentTypeValidationError).toBe(true);
      expect(response.details).toBeDefined();
      expect(response.details.receivedContentType).toBe('text/plain');
      expect(response.details.expectedContentTypes).toEqual([
        'application/json',
      ]);
      expect(response.details.endpoint).toBe('/api/v1/tasks');
      expect(response.details.method).toBe('POST');
      expect(response.details.suggestions).toEqual(['Test suggestion']);
    });
  });

  describe('Static factory methods', () => {
    describe('missingContentType', () => {
      it('should create exception for missing Content-Type header', () => {
        const exception = InvalidContentTypeException.missingContentType(
          '/api/v1/tasks',
          'POST',
        );

        expect(exception).toBeInstanceOf(InvalidContentTypeException);
        expect(exception.message).toContain(
          'Invalid Content-Type header for POST /api/v1/tasks',
        );
        expect(exception.message).toContain('Received: missing');
        expect(exception.message).toContain('Expected: application/json');

        const response = exception.getResponse() as any;
        expect(response.details.receivedContentType).toBe('missing');
        expect(response.details.expectedContentTypes).toEqual([
          'application/json',
        ]);
        expect(response.details.suggestions).toContain(
          'Add Content-Type: application/json header to your request',
        );
      });
    });

    describe('wrongContentTypeForJson', () => {
      it('should create exception for wrong Content-Type on JSON endpoints', () => {
        const exception = InvalidContentTypeException.wrongContentTypeForJson(
          'text/plain',
          '/api/v1/tasks',
          'POST',
        );

        expect(exception).toBeInstanceOf(InvalidContentTypeException);
        expect(exception.message).toContain(
          'Invalid Content-Type header for POST /api/v1/tasks',
        );
        expect(exception.message).toContain('Received: text/plain');
        expect(exception.message).toContain('Expected: application/json');

        const response = exception.getResponse() as any;
        expect(response.details.receivedContentType).toBe('text/plain');
        expect(response.details.expectedContentTypes).toEqual([
          'application/json',
        ]);
        expect(response.details.isFileUploadEndpoint).toBe(false);
        expect(response.details.suggestions).toContain(
          'Change Content-Type header to application/json',
        );
      });
    });

    describe('wrongContentTypeForFileUpload', () => {
      it('should create exception for wrong Content-Type on file upload endpoints', () => {
        const exception =
          InvalidContentTypeException.wrongContentTypeForFileUpload(
            'application/json',
            '/api/v1/tasks/attachments',
            'POST',
          );

        expect(exception).toBeInstanceOf(InvalidContentTypeException);
        expect(exception.message).toContain(
          'Invalid Content-Type header for POST /api/v1/tasks/attachments',
        );
        expect(exception.message).toContain('Received: application/json');
        expect(exception.message).toContain('Expected: multipart/form-data');
        expect(exception.message).toContain(
          'For file uploads, use Content-Type: multipart/form-data',
        );

        const response = exception.getResponse() as any;
        expect(response.details.receivedContentType).toBe('application/json');
        expect(response.details.expectedContentTypes).toEqual([
          'multipart/form-data',
        ]);
        expect(response.details.isFileUploadEndpoint).toBe(true);
        expect(response.details.suggestions).toContain(
          'Change Content-Type header to multipart/form-data',
        );
      });
    });

    describe('unsupportedContentType', () => {
      it('should create exception for unsupported Content-Type', () => {
        const supportedTypes = ['application/json', 'multipart/form-data'];
        const exception = InvalidContentTypeException.unsupportedContentType(
          'application/xml',
          supportedTypes,
          '/api/v1/tasks',
          'POST',
        );

        expect(exception).toBeInstanceOf(InvalidContentTypeException);
        expect(exception.message).toContain(
          'Invalid Content-Type header for POST /api/v1/tasks',
        );
        expect(exception.message).toContain('Received: application/xml');
        expect(exception.message).toContain(
          'Expected: application/json, multipart/form-data',
        );

        const response = exception.getResponse() as any;
        expect(response.details.receivedContentType).toBe('application/xml');
        expect(response.details.expectedContentTypes).toEqual(supportedTypes);
        expect(response.details.suggestions).toContain(
          'Use one of the supported content types: application/json, multipart/form-data',
        );
      });

      it('should handle single supported content type', () => {
        const supportedTypes = ['application/json'];
        const exception = InvalidContentTypeException.unsupportedContentType(
          'text/plain',
          supportedTypes,
          '/api/v1/tasks',
          'PUT',
        );

        expect(exception.message).toContain('Expected: application/json');

        const response = exception.getResponse() as any;
        expect(response.details.expectedContentTypes).toEqual([
          'application/json',
        ]);
      });
    });
  });

  describe('Error message formatting', () => {
    it('should format error messages consistently', () => {
      const exception = InvalidContentTypeException.wrongContentTypeForJson(
        'text/plain',
        '/api/v1/tasks',
        'POST',
      );

      expect(exception.message).toMatch(
        /^Invalid Content-Type header for POST \/api\/v1\/tasks\./,
      );
      expect(exception.message).toContain(
        'Received: text/plain, Expected: application/json',
      );
      expect(exception.message).toContain(
        'For JSON data, use Content-Type: application/json',
      );
    });

    it('should handle long endpoint paths', () => {
      const longPath = '/api/v1/projects/12345/tasks/67890/attachments/upload';
      const exception =
        InvalidContentTypeException.wrongContentTypeForFileUpload(
          'application/json',
          longPath,
          'POST',
        );

      expect(exception.message).toContain(longPath);
    });

    it('should handle different HTTP methods', () => {
      const methods = ['POST', 'PUT', 'PATCH'];

      methods.forEach(method => {
        const exception = InvalidContentTypeException.wrongContentTypeForJson(
          'text/plain',
          '/api/v1/tasks',
          method,
        );

        expect(exception.message).toContain(
          `Invalid Content-Type header for ${method} /api/v1/tasks`,
        );
      });
    });
  });

  describe('Error response structure', () => {
    it('should include all required error response fields', () => {
      const exception = InvalidContentTypeException.wrongContentTypeForJson(
        'text/plain',
        '/api/v1/tasks',
        'POST',
      );

      const response = exception.getResponse() as any;

      expect(response).toHaveProperty('statusCode', 400);
      expect(response).toHaveProperty('error', 'Invalid Content-Type');
      expect(response).toHaveProperty('message');
      expect(response).toHaveProperty('details');
      expect(response).toHaveProperty('isContentTypeValidationError', true);
    });

    it('should include comprehensive details object', () => {
      const exception = InvalidContentTypeException.wrongContentTypeForJson(
        'text/plain',
        '/api/v1/tasks',
        'POST',
      );

      const response = exception.getResponse() as any;
      const { details } = response;

      expect(details).toHaveProperty('receivedContentType', 'text/plain');
      expect(details).toHaveProperty('expectedContentTypes', [
        'application/json',
      ]);
      expect(details).toHaveProperty('endpoint', '/api/v1/tasks');
      expect(details).toHaveProperty('method', 'POST');
      expect(details).toHaveProperty('isFileUploadEndpoint', false);
      expect(details).toHaveProperty('suggestions');
      expect(details).toHaveProperty('guidance');
      expect(Array.isArray(details.suggestions)).toBe(true);
      expect(details.suggestions.length).toBeGreaterThan(0);
    });

    it('should mark file upload endpoints correctly', () => {
      const exception =
        InvalidContentTypeException.wrongContentTypeForFileUpload(
          'application/json',
          '/api/v1/tasks/attachments',
          'POST',
        );

      const response = exception.getResponse() as any;
      expect(response.details.isFileUploadEndpoint).toBe(true);
    });
  });

});
