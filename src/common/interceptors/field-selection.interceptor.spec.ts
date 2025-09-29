import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  CallHandler,
  BadRequestException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of } from 'rxjs';
import { FieldSelectionInterceptor } from './field-selection.interceptor';
import {
  FieldSelectionOptions,
  FIELD_SELECTION_METADATA,
  FieldSelectionUtils,
} from '../decorators/field-selection.decorator';
import type { Request } from 'express';

// Mock FieldSelectionUtils to control behaviour
jest.mock('../decorators/field-selection.decorator', () => ({
  ...jest.requireActual('../decorators/field-selection.decorator'),
  FieldSelectionUtils: {
    parseFields: jest.fn(),
    validateFields: jest.fn(),
    mergeFields: jest.fn(),
    filterObject: jest.fn(),
    filterArray: jest.fn(),
  },
}));

const MockedFieldSelectionUtils = FieldSelectionUtils as jest.Mocked<
  typeof FieldSelectionUtils
>;

describe('FieldSelectionInterceptor', () => {
  let interceptor: FieldSelectionInterceptor;
  let reflector: jest.Mocked<Reflector>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FieldSelectionInterceptor,
        {
          provide: Reflector,
          useValue: {
            getAllAndOverride: jest.fn(),
          },
        },
      ],
    }).compile();

    interceptor = module.get<FieldSelectionInterceptor>(
      FieldSelectionInterceptor,
    );
    reflector = module.get(Reflector);

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe('intercept', () => {
    let mockCallHandler: CallHandler;
    let mockExecutionContext: ExecutionContext;
    let mockRequest: Request;

    beforeEach(() => {
      mockCallHandler = {
        handle: jest.fn().mockReturnValue(of('test response')),
      };

      mockRequest = {
        query: {},
        method: 'GET',
        url: '/test',
      } as unknown as Request;

      mockExecutionContext = {
        switchToHttp: jest.fn().mockReturnValue({
          getRequest: jest.fn().mockReturnValue(mockRequest),
        }),
        getHandler: jest.fn(),
        getClass: jest.fn(),
      } as unknown as ExecutionContext;
    });

    it('should be defined', () => {
      expect(interceptor).toBeDefined();
    });

    it('should proceed normally when no field selection options configured', () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
        FIELD_SELECTION_METADATA,
        [mockExecutionContext.getHandler(), mockExecutionContext.getClass()],
      );
      expect(mockCallHandler.handle).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should parse fields from query parameter', () => {
      const options: FieldSelectionOptions = { defaultFields: ['id', 'name'] };
      mockRequest.query.fields = 'id,name,email';

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue([
        'id',
        'name',
        'email',
      ]);
      MockedFieldSelectionUtils.validateFields.mockReturnValue({ valid: true });
      MockedFieldSelectionUtils.mergeFields.mockReturnValue([
        'id',
        'name',
        'email',
      ]);

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(MockedFieldSelectionUtils.parseFields).toHaveBeenCalledWith(
        'id,name,email',
      );
    });

    it('should throw BadRequestException when field validation fails', () => {
      const options: FieldSelectionOptions = { maxFields: 2 };
      mockRequest.query.fields = 'id,name,email';

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue([
        'id',
        'name',
        'email',
      ]);
      MockedFieldSelectionUtils.validateFields.mockReturnValue({
        valid: false,
        error: 'Too many fields',
      });

      expect(() =>
        interceptor.intercept(mockExecutionContext, mockCallHandler),
      ).toThrow(BadRequestException);
      expect(() =>
        interceptor.intercept(mockExecutionContext, mockCallHandler),
      ).toThrow('Field selection error: Too many fields');
    });

    it('should proceed normally when no fields to filter', () => {
      const options: FieldSelectionOptions = { defaultFields: [] };

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue([]);
      MockedFieldSelectionUtils.mergeFields.mockReturnValue([]);

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      expect(mockCallHandler.handle).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should apply field filtering when fields are specified', async () => {
      const options: FieldSelectionOptions = { defaultFields: ['id', 'name'] };
      const mockData = { id: 1, name: 'test', email: 'test@example.com' };

      mockRequest.query.fields = 'id,name';
      mockCallHandler.handle = jest.fn().mockReturnValue(of(mockData));

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue(['id', 'name']);
      MockedFieldSelectionUtils.validateFields.mockReturnValue({ valid: true });
      MockedFieldSelectionUtils.mergeFields.mockReturnValue(['id', 'name']);

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      // Subscribe to get the actual result
      await result.toPromise();

      expect(MockedFieldSelectionUtils.parseFields).toHaveBeenCalledWith(
        'id,name',
      );
      expect(MockedFieldSelectionUtils.validateFields).toHaveBeenCalledWith(
        ['id', 'name'],
        options,
      );
      expect(MockedFieldSelectionUtils.mergeFields).toHaveBeenCalledWith(
        ['id', 'name'],
        options,
      );
    });

    it('should skip validation when no fields are selected', () => {
      const options: FieldSelectionOptions = { defaultFields: ['id', 'name'] };

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue([]);
      MockedFieldSelectionUtils.mergeFields.mockReturnValue(['id', 'name']);

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(MockedFieldSelectionUtils.validateFields).not.toHaveBeenCalled();
      expect(MockedFieldSelectionUtils.mergeFields).toHaveBeenCalledWith(
        [],
        options,
      );
    });

    it('should handle missing fields query parameter', () => {
      const options: FieldSelectionOptions = { defaultFields: ['id'] };

      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue([]);
      MockedFieldSelectionUtils.mergeFields.mockReturnValue(['id']);

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(MockedFieldSelectionUtils.parseFields).toHaveBeenCalledWith(
        undefined,
      );
    });

    it('should log debug information when applying field selection', () => {
      const options: FieldSelectionOptions = {
        defaultFields: ['id', 'name'],
        alwaysInclude: ['id'],
        allowNested: true,
      };
      const loggerSpy = jest.spyOn((interceptor as any).logger, 'debug');

      mockRequest.query.fields = 'name,email';
      reflector.getAllAndOverride.mockReturnValue(options);
      MockedFieldSelectionUtils.parseFields.mockReturnValue(['name', 'email']);
      MockedFieldSelectionUtils.validateFields.mockReturnValue({ valid: true });
      MockedFieldSelectionUtils.mergeFields.mockReturnValue([
        'id',
        'name',
        'email',
      ]);

      interceptor.intercept(mockExecutionContext, mockCallHandler);

      expect(loggerSpy).toHaveBeenCalledWith('Applying field selection', {
        endpoint: 'GET /test',
        requestedFields: ['name', 'email'],
        finalFields: ['id', 'name', 'email'],
        options: {
          defaultFields: ['id', 'name'],
          alwaysInclude: ['id'],
          allowNested: true,
        },
      });
    });
  });

  describe('filterResponseData', () => {
    it('should return null/undefined data as-is', () => {
      const fields = ['id', 'name'];

      const nullResult = (interceptor as any).filterResponseData(null, fields);
      const undefinedResult = (interceptor as any).filterResponseData(
        undefined,
        fields,
      );

      expect(nullResult).toBeNull();
      expect(undefinedResult).toBeUndefined();
    });

    it('should filter arrays using FieldSelectionUtils.filterArray', () => {
      const data = [{ id: 1, name: 'test' }];
      const fields = ['id'];
      const filteredData = [{ id: 1 }];

      MockedFieldSelectionUtils.filterArray.mockReturnValue(filteredData);

      const result = (interceptor as any).filterResponseData(data, fields);

      expect(MockedFieldSelectionUtils.filterArray).toHaveBeenCalledWith(
        data,
        fields,
      );
      expect(result).toBe(filteredData);
    });

    it('should filter objects using FieldSelectionUtils.filterObject', () => {
      const data = { id: 1, name: 'test', email: 'test@example.com' };
      const fields = ['id', 'name'];
      const filteredData = { id: 1, name: 'test' };

      MockedFieldSelectionUtils.filterObject.mockReturnValue(filteredData);

      const result = (interceptor as any).filterResponseData(data, fields);

      expect(MockedFieldSelectionUtils.filterObject).toHaveBeenCalledWith(
        data,
        fields,
      );
      expect(result).toBe(filteredData);
    });

    it('should return primitive values as-is', () => {
      const fields = ['id', 'name'];

      const stringResult = (interceptor as any).filterResponseData(
        'test string',
        fields,
      );
      const numberResult = (interceptor as any).filterResponseData(42, fields);
      const booleanResult = (interceptor as any).filterResponseData(
        true,
        fields,
      );

      expect(stringResult).toBe('test string');
      expect(numberResult).toBe(42);
      expect(booleanResult).toBe(true);
    });
  });

  describe('integration tests', () => {
    beforeEach(() => {
      // Use real implementations for integration tests
      jest.unmock('../decorators/field-selection.decorator');
      const realUtils = jest.requireActual(
        '../decorators/field-selection.decorator',
      ).FieldSelectionUtils;
      MockedFieldSelectionUtils.parseFields.mockImplementation(
        realUtils.parseFields,
      );
      MockedFieldSelectionUtils.validateFields.mockImplementation(
        realUtils.validateFields,
      );
      MockedFieldSelectionUtils.mergeFields.mockImplementation(
        realUtils.mergeFields,
      );
      MockedFieldSelectionUtils.filterObject.mockImplementation(
        realUtils.filterObject,
      );
      MockedFieldSelectionUtils.filterArray.mockImplementation(
        realUtils.filterArray,
      );
    });

    it('should complete end-to-end field filtering', async () => {
      const options: FieldSelectionOptions = {
        defaultFields: ['id', 'name'],
        alwaysInclude: ['id'],
        maxFields: 5,
      };
      const mockData = {
        id: 1,
        name: 'John',
        email: 'john@example.com',
        password: 'secret',
      };

      const mockRequest = {
        query: { fields: 'id,name' },
        method: 'GET',
        url: '/users',
      } as unknown as Request;

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
        }),
        getHandler: jest.fn(),
        getClass: jest.fn(),
      } as unknown as ExecutionContext;

      const mockHandler = {
        handle: () => of(mockData),
      };

      reflector.getAllAndOverride.mockReturnValue(options);

      const result = interceptor.intercept(mockContext, mockHandler);
      const finalResult = await result.toPromise();

      expect(finalResult).toEqual({ id: 1, name: 'John' });
    });

    it('should handle validation errors correctly', () => {
      const options: FieldSelectionOptions = {
        maxFields: 2,
      };

      const mockRequest = {
        query: { fields: 'id,name,email,status' },
        method: 'GET',
        url: '/users',
      } as unknown as Request;

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
        }),
        getHandler: jest.fn(),
        getClass: jest.fn(),
      } as unknown as ExecutionContext;

      const mockHandler = {
        handle: () => of({}),
      };

      reflector.getAllAndOverride.mockReturnValue(options);

      expect(() => interceptor.intercept(mockContext, mockHandler)).toThrow(
        BadRequestException,
      );
    });

    it('should handle nested field selection', async () => {
      const options: FieldSelectionOptions = {
        allowNested: true,
      };
      const mockData = {
        id: 1,
        name: 'Project',
        owner: {
          id: 2,
          name: 'John',
          email: 'john@example.com',
        },
        description: 'A test project',
      };

      const mockRequest = {
        query: { fields: 'id,name,owner.name' },
        method: 'GET',
        url: '/projects',
      } as unknown as Request;

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => mockRequest,
        }),
        getHandler: jest.fn(),
        getClass: jest.fn(),
      } as unknown as ExecutionContext;

      const mockHandler = {
        handle: () => of(mockData),
      };

      reflector.getAllAndOverride.mockReturnValue(options);

      const result = interceptor.intercept(mockContext, mockHandler);
      const finalResult = await result.toPromise();

      expect(finalResult).toEqual({
        id: 1,
        name: 'Project',
        owner: { name: 'John' },
      });
    });
  });
});
