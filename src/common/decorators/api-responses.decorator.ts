import { applyDecorators, Type } from '@nestjs/common';
import { ApiResponse, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

/**
 * Common API response decorator for successful operations
 *
 * @param description - Description of the successful response
 * @param type - Optional response type for Swagger documentation
 *
 * @example
 * ```typescript
 * @Get('users')
 * @ApiSuccessResponse('Successfully retrieved users', [UserResponseDto])
 * async findAll() {
 *   return this.usersService.findAll();
 * }
 * ```
 */
export const ApiSuccessResponse = (
  description: string,
  type?: Type<unknown> | [Type<unknown>],
) =>
  applyDecorators(
    ApiResponse({
      status: 200,
      description,
      type,
    }),
  );

/**
 * Common API response decorator for created resources
 *
 * @param description - Description of the created resource
 * @param type - Optional response type for Swagger documentation
 *
 * @example
 * ```typescript
 * @Post('users')
 * @ApiCreatedResponse('User successfully created', UserResponseDto)
 * async create(@Body() createUserDto: CreateUserDto) {
 *   return this.usersService.create(createUserDto);
 * }
 * ```
 */
export const ApiCreatedResponse = (description: string, type?: Type<unknown>) =>
  applyDecorators(
    ApiResponse({
      status: 201,
      description,
      type,
    }),
  );

/**
 * Common API response decorator for validation errors
 *
 * @example
 * ```typescript
 * @Post('users')
 * @ApiBadRequestResponse()
 * async create(@Body() createUserDto: CreateUserDto) {
 *   return this.usersService.create(createUserDto);
 * }
 * ```
 */
export const ApiBadRequestResponse = (
  description: string = 'Bad request - validation failed',
) =>
  applyDecorators(
    ApiResponse({
      status: 400,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 400 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/users' },
          method: { type: 'string', example: 'POST' },
          message: {
            oneOf: [
              { type: 'string', example: 'Validation failed' },
              {
                type: 'array',
                items: { type: 'string' },
                example: [
                  'email must be a valid email',
                  'password must be longer than 8 characters',
                ],
              },
            ],
          },
          error: { type: 'string', example: 'Bad Request' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Common API response decorator for unauthorised access
 *
 * @example
 * ```typescript
 * @Get('profile')
 * @ApiUnauthorisedResponse()
 * @UseGuards(JwtAuthGuard)
 * async getProfile() {
 *   return this.usersService.getProfile();
 * }
 * ```
 */
export const ApiUnauthorisedResponse = (
  description: string = 'Unauthorised - authentication required',
) =>
  applyDecorators(
    ApiResponse({
      status: 401,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 401 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/profile' },
          method: { type: 'string', example: 'GET' },
          message: { type: 'string', example: 'Unauthorised' },
          error: { type: 'string', example: 'Unauthorised' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Common API response decorator for forbidden access
 *
 * @example
 * ```typescript
 * @Delete('users/:id')
 * @ApiForbiddenResponse()
 * @Roles(UserRole.ADMIN)
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * async delete(@Param('id') id: string) {
 *   return this.usersService.delete(id);
 * }
 * ```
 */
export const ApiForbiddenResponse = (
  description: string = 'Forbidden - insufficient permissions',
) =>
  applyDecorators(
    ApiResponse({
      status: 403,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 403 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/users/123' },
          method: { type: 'string', example: 'DELETE' },
          message: { type: 'string', example: 'Forbidden resource' },
          error: { type: 'string', example: 'Forbidden' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Common API response decorator for not found errors
 *
 * @example
 * ```typescript
 * @Get('users/:id')
 * @ApiNotFoundResponse()
 * async findOne(@Param('id') id: string) {
 *   return this.usersService.findOne(id);
 * }
 * ```
 */
export const ApiNotFoundResponse = (
  description: string = 'Resource not found',
) =>
  applyDecorators(
    ApiResponse({
      status: 404,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 404 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/users/123' },
          method: { type: 'string', example: 'GET' },
          message: { type: 'string', example: 'User not found' },
          error: { type: 'string', example: 'Not Found' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Common API response decorator for conflict errors
 *
 * @example
 * ```typescript
 * @Post('users')
 * @ApiConflictResponse()
 * async create(@Body() createUserDto: CreateUserDto) {
 *   return this.usersService.create(createUserDto);
 * }
 * ```
 */
export const ApiConflictResponse = (
  description: string = 'Resource already exists',
) =>
  applyDecorators(
    ApiResponse({
      status: 409,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 409 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/users' },
          method: { type: 'string', example: 'POST' },
          message: {
            type: 'string',
            example: 'User with this email already exists',
          },
          error: { type: 'string', example: 'Conflict' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Common API response decorator for internal server errors
 *
 * @example
 * ```typescript
 * @Get('users')
 * @ApiInternalServerErrorResponse()
 * async findAll() {
 *   return this.usersService.findAll();
 * }
 * ```
 */
export const ApiInternalServerErrorResponse = (
  description: string = 'Internal server error',
) =>
  applyDecorators(
    ApiResponse({
      status: 500,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 500 },
          timestamp: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
          path: { type: 'string', example: '/api/users' },
          method: { type: 'string', example: 'GET' },
          message: { type: 'string', example: 'Internal server error' },
          error: { type: 'string', example: 'Internal Server Error' },
          requestId: { type: 'string', example: 'uuid-request-id' },
        },
      },
    }),
  );

/**
 * Comprehensive API documentation decorator for CRUD operations
 *
 * @param entity - Name of the entity (e.g., 'User', 'Project', 'Task')
 * @param operation - Type of CRUD operation
 * @param responseType - Optional response type for success responses
 *
 * @example
 * ```typescript
 * @Get('users')
 * @ApiCrudOperation('User', 'findAll', [UserResponseDto])
 * async findAll() {
 *   return this.usersService.findAll();
 * }
 * ```
 */
export const ApiCrudOperation = (
  entity: string,
  operation: 'create' | 'findAll' | 'findOne' | 'update' | 'delete',
  responseType?: Type<unknown> | [Type<unknown>],
) => {
  const operationConfig = {
    create: {
      summary: `Create a new ${entity.toLowerCase()}`,
      successStatus: 201,
      successDescription: `${entity} successfully created`,
    },
    findAll: {
      summary: `Get all ${entity.toLowerCase()}s`,
      successStatus: 200,
      successDescription: `Successfully retrieved ${entity.toLowerCase()}s`,
    },
    findOne: {
      summary: `Get a ${entity.toLowerCase()} by ID`,
      successStatus: 200,
      successDescription: `Successfully retrieved ${entity.toLowerCase()}`,
    },
    update: {
      summary: `Update a ${entity.toLowerCase()}`,
      successStatus: 200,
      successDescription: `${entity} successfully updated`,
    },
    delete: {
      summary: `Delete a ${entity.toLowerCase()}`,
      successStatus: 200,
      successDescription: `${entity} successfully deleted`,
    },
  };

  const config = operationConfig[operation];

  return applyDecorators(
    ApiOperation({ summary: config.summary }),
    ApiResponse({
      status: config.successStatus,
      description: config.successDescription,
      type: responseType,
    }),
    ApiBadRequestResponse(),
    ApiUnauthorisedResponse(),
    ApiForbiddenResponse(),
    operation === 'findOne' || operation === 'update' || operation === 'delete'
      ? ApiNotFoundResponse(`${entity} not found`)
      : ApiResponse({ status: 404, description: 'Not applicable' }),
    operation === 'create'
      ? ApiConflictResponse()
      : ApiResponse({ status: 409, description: 'Not applicable' }),
    ApiInternalServerErrorResponse(),
  );
};

/**
 * Decorator for endpoints requiring authentication
 *
 * @example
 * ```typescript
 * @Get('profile')
 * @ApiAuth()
 * @UseGuards(JwtAuthGuard)
 * async getProfile() {
 *   return this.usersService.getProfile();
 * }
 * ```
 */
export const ApiAuth = () => applyDecorators(ApiBearerAuth('JWT-auth'));
