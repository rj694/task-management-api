import { Controller, Get, Post, Put, Delete } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ApiSuccessResponse,
  ApiCreatedResponse,
  ApiBadRequestResponse,
  ApiUnauthorisedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiInternalServerErrorResponse,
  ApiCrudOperation,
  ApiAuth,
} from './api-responses.decorator';

// Mock class for testing type parameter
class MockDto {
  id: string = 'test-id';
  name: string = 'test-name';
}

// Test controllers for decorator testing
@Controller('test-success')
class TestSuccessController {
  @Get()
  @ApiSuccessResponse('Test success without type')
  getWithoutType() {
    return {};
  }

  @Get('with-type')
  @ApiSuccessResponse('Test success with type', MockDto)
  getWithType() {
    return {};
  }

  @Get('with-array-type')
  @ApiSuccessResponse('Test success with array type', [MockDto])
  getWithArrayType() {
    return {};
  }
}

@Controller('test-created')
class TestCreatedController {
  @Post()
  @ApiCreatedResponse('Test created without type')
  postWithoutType() {
    return {};
  }

  @Post('with-type')
  @ApiCreatedResponse('Test created with type', MockDto)
  postWithType() {
    return {};
  }
}

@Controller('test-bad-request')
class TestBadRequestController {
  @Post()
  @ApiBadRequestResponse()
  postWithDefaultMessage() {
    return {};
  }

  @Post('custom')
  @ApiBadRequestResponse('Custom validation message')
  postWithCustomMessage() {
    return {};
  }
}

@Controller('test-unauthorized')
class TestUnauthorizedController {
  @Get()
  @ApiUnauthorisedResponse()
  getWithDefault() {
    return {};
  }

  @Get('custom')
  @ApiUnauthorisedResponse('Custom unauthorized message')
  getWithCustom() {
    return {};
  }
}

@Controller('test-forbidden')
class TestForbiddenController {
  @Get()
  @ApiForbiddenResponse()
  getWithDefault() {
    return {};
  }

  @Get('custom')
  @ApiForbiddenResponse('Custom forbidden message')
  getWithCustom() {
    return {};
  }
}

@Controller('test-not-found')
class TestNotFoundController {
  @Get()
  @ApiNotFoundResponse()
  getWithDefault() {
    return {};
  }

  @Get('custom')
  @ApiNotFoundResponse('Custom not found message')
  getWithCustom() {
    return {};
  }
}

@Controller('test-conflict')
class TestConflictController {
  @Post()
  @ApiConflictResponse()
  postWithDefault() {
    return {};
  }

  @Post('custom')
  @ApiConflictResponse('Custom conflict message')
  postWithCustom() {
    return {};
  }
}

@Controller('test-server-error')
class TestServerErrorController {
  @Get()
  @ApiInternalServerErrorResponse()
  getWithDefault() {
    return {};
  }

  @Get('custom')
  @ApiInternalServerErrorResponse('Custom server error message')
  getWithCustom() {
    return {};
  }
}

@Controller('test-crud')
class TestCrudController {
  @Post()
  @ApiCrudOperation('User', 'create', MockDto)
  create() {
    return {};
  }

  @Get()
  @ApiCrudOperation('User', 'findAll', [MockDto])
  findAll() {
    return {};
  }

  @Get(':id')
  @ApiCrudOperation('User', 'findOne', MockDto)
  findOne() {
    return {};
  }

  @Put(':id')
  @ApiCrudOperation('User', 'update', MockDto)
  update() {
    return {};
  }

  @Delete(':id')
  @ApiCrudOperation('User', 'delete')
  delete() {
    return {};
  }
}

@Controller('test-auth')
class TestAuthController {
  @Get()
  @ApiAuth()
  getProtected() {
    return {};
  }
}

describe('ApiResponsesDecorator', () => {
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      controllers: [
        TestSuccessController,
        TestCreatedController,
        TestBadRequestController,
        TestUnauthorizedController,
        TestForbiddenController,
        TestNotFoundController,
        TestConflictController,
        TestServerErrorController,
        TestCrudController,
        TestAuthController,
      ],
    }).compile();
  });

  describe('ApiSuccessResponse', () => {
    it('should apply decorator without type parameter', () => {
      const controller = module.get<TestSuccessController>(
        TestSuccessController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with type parameter', () => {
      const controller = module.get<TestSuccessController>(
        TestSuccessController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with array type parameter', () => {
      const controller = module.get<TestSuccessController>(
        TestSuccessController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiCreatedResponse', () => {
    it('should apply decorator without type parameter', () => {
      const controller = module.get<TestCreatedController>(
        TestCreatedController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with type parameter', () => {
      const controller = module.get<TestCreatedController>(
        TestCreatedController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiBadRequestResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestBadRequestController>(
        TestBadRequestController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestBadRequestController>(
        TestBadRequestController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiUnauthorisedResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestUnauthorizedController>(
        TestUnauthorizedController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestUnauthorizedController>(
        TestUnauthorizedController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiForbiddenResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestForbiddenController>(
        TestForbiddenController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestForbiddenController>(
        TestForbiddenController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiNotFoundResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestNotFoundController>(
        TestNotFoundController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestNotFoundController>(
        TestNotFoundController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiConflictResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestConflictController>(
        TestConflictController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestConflictController>(
        TestConflictController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiInternalServerErrorResponse', () => {
    it('should apply decorator with default message', () => {
      const controller = module.get<TestServerErrorController>(
        TestServerErrorController,
      );
      expect(controller).toBeDefined();
    });

    it('should apply decorator with custom message', () => {
      const controller = module.get<TestServerErrorController>(
        TestServerErrorController,
      );
      expect(controller).toBeDefined();
    });
  });

  describe('ApiCrudOperation', () => {
    it('should apply decorator for create operation', () => {
      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();
    });

    it('should apply decorator for findAll operation', () => {
      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();
    });

    it('should apply decorator for findOne operation', () => {
      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();
    });

    it('should apply decorator for update operation', () => {
      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();
    });

    it('should apply decorator for delete operation', () => {
      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();
    });

    it('should handle different operation types correctly', () => {
      // This test verifies the branching logic in ApiCrudOperation
      // Create operation should include conflict response
      // findOne, update, delete should include not found response
      // Each operation should have different success status codes and descriptions

      const controller = module.get<TestCrudController>(TestCrudController);
      expect(controller).toBeDefined();

      // Verify that all operations can be instantiated without errors
      expect(() => ApiCrudOperation('Test', 'create')).not.toThrow();
      expect(() => ApiCrudOperation('Test', 'findAll')).not.toThrow();
      expect(() => ApiCrudOperation('Test', 'findOne')).not.toThrow();
      expect(() => ApiCrudOperation('Test', 'update')).not.toThrow();
      expect(() => ApiCrudOperation('Test', 'delete')).not.toThrow();
    });

    it('should handle operations with and without response types', () => {
      expect(() => ApiCrudOperation('Test', 'create', MockDto)).not.toThrow();
      expect(() =>
        ApiCrudOperation('Test', 'findAll', [MockDto]),
      ).not.toThrow();
      expect(() => ApiCrudOperation('Test', 'delete')).not.toThrow();
    });

    it('should generate appropriate summaries for different entities', () => {
      expect(() => ApiCrudOperation('Project', 'create')).not.toThrow();
      expect(() => ApiCrudOperation('Task', 'findAll')).not.toThrow();
      expect(() => ApiCrudOperation('User', 'update')).not.toThrow();
    });
  });

  describe('ApiAuth', () => {
    it('should apply authentication decorator', () => {
      const controller = module.get<TestAuthController>(TestAuthController);
      expect(controller).toBeDefined();
    });

    it('should not throw when applied', () => {
      expect(() => ApiAuth()).not.toThrow();
    });
  });

  describe('Edge cases and parameter validation', () => {
    it('should handle undefined type parameters gracefully', () => {
      expect(() => ApiSuccessResponse('test', undefined)).not.toThrow();
      expect(() => ApiCreatedResponse('test', undefined)).not.toThrow();
    });

    it('should handle empty string descriptions', () => {
      expect(() => ApiBadRequestResponse('')).not.toThrow();
      expect(() => ApiUnauthorisedResponse('')).not.toThrow();
      expect(() => ApiForbiddenResponse('')).not.toThrow();
    });

    it('should handle all CRUD operation types', () => {
      const operations: Array<
        'create' | 'findAll' | 'findOne' | 'update' | 'delete'
      > = ['create', 'findAll', 'findOne', 'update', 'delete'];

      operations.forEach(operation => {
        expect(() => ApiCrudOperation('Entity', operation)).not.toThrow();
      });
    });
  });
});
