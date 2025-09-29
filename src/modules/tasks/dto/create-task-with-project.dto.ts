import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, IsNotEmpty } from 'class-validator';
import { BaseTaskDto } from './base-task.dto';
import { VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';

/**
 * Data Transfer Object for creating a new task with project specification in the request body
 *
 * **🎯 Usage:** This DTO is specifically designed for flat endpoint task creation
 * where the projectId is provided in the request body rather than the URL path.
 *
 * **📍 Endpoint:** `POST /api/v1/tasks`
 *
 * **🚀 Key Design Principle:** This DTO extends {@link CreateTaskDto} and adds a required
 * `projectId` field to enable task creation without needing the project in the URL path.
 * This provides flexibility for API clients that prefer flat resource structures.
 *
 * **🔄 Alternative:** For project-scoped endpoints where projectId is in the URL path,
 * use {@link CreateTaskDto} instead (e.g., `POST /api/v1/projects/{projectId}/tasks`).
 *
 * **✅ Key Features:**
 * - Includes all fields from {@link CreateTaskDto}
 * - Adds required projectId field with UUID validation
 * - Maintains type safety and comprehensive validation
 * - Supports flat API architecture patterns
 *
 * **📚 Example Usage:**
 * ```typescript
 * // ✅ CORRECT: Flat endpoint with projectId in body
 * POST /api/v1/tasks
 * {
 *   "projectId": "550e8400-e29b-41d4-a716-446655440000",
 *   "title": "Implement user authentication",
 *   "description": "Add JWT-based authentication system",
 *   "priority": "HIGH",
 *   "status": "TODO",
 *   "assigneeId": "660e8400-e29b-41d4-a716-446655440001",
 *   "dueDate": "2024-12-25T23:59:59.000Z"
 * }
 *
 * // ❌ INCORRECT: Don't use this DTO for project-scoped endpoints
 * POST /api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks
 * {
 *   "projectId": "550e8400-e29b-41d4-a716-446655440000", // ❌ Redundant!
 *   "title": "Task title"
 * }
 * ```
 *
 * **🔒 Validation Notes:**
 * - The `projectId` field is required and must be a valid UUID
 * - The authenticated user must be a member of the specified project
 * - All other validation rules inherit from {@link CreateTaskDto}
 *
 * @see {@link CreateTaskDto} for base task creation fields and validation rules
 * @see {@link TaskResponseDto} for response structure after task creation
 * @see {@link UpdateTaskDto} for task modification after creation
 */
export class CreateTaskWithProjectDto extends BaseTaskDto {
  /**
   * Project ID where the task will be created
   *
   * **📋 Description:** UUID of the project to which this task belongs.
   * The authenticated user must be a member of this project.
   *
   * **🔒 Security:** Project membership is validated at the service level
   * to ensure users can only create tasks in projects they have access to.
   *
   * **📍 Usage Context:** This field is required when using the flat endpoint
   * (`POST /api/v1/tasks`) but should NOT be used with project-scoped endpoints
   * where the projectId is already in the URL path.
   *
   * **✅ Validation:**
   * - Must be a valid UUID v4 format
   * - Must correspond to an existing, active project
   * - User must be a project member with task creation permissions
   *
   * @example "550e8400-e29b-41d4-a716-446655440000"
   */
  @ApiProperty({
    description: 'UUID of the project where the task will be created',
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  @IsNotEmpty({
    message: 'Project ID is required',
  })
  @IsUUID(4, {
    message: VALIDATION_MESSAGES.FIELD.UUID('projectId'),
  })
  projectId!: string;
}
