import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { ShouldNotExistInBody } from '@common/decorators/validation.decorator';
import { BaseTaskDto } from './base-task.dto';

/**
 * Data Transfer Object for creating a new task within a project-scoped endpoint
 *
 * **🎯 Usage:** This DTO is specifically designed for project-scoped task creation
 * where the projectId is provided in the URL path rather than the request body.
 *
 * **📍 Endpoint:** `POST /api/v1/projects/{projectId}/tasks`
 *
 * **🚀 Key Design Principle:** This DTO intentionally excludes the `projectId` field
 * to follow proper RESTful API design where path parameters should not be duplicated
 * in the request body. This prevents redundancy and enforces clear API contracts.
 *
 * **🔄 Alternative:** For endpoints where projectId needs to be in the request body,
 * use {@link CreateTaskWithProjectDto} instead (e.g., `POST /api/v1/tasks`).
 *
 * **🗄️ Field Mapping (API → Database):**
 * - `dueDate` → `due_date`
 * - `assigneeId` → `assignee_id`
 * - Other fields remain unchanged (handled by Prisma ORM)
 *
 * **✅ Validation Features:**
 * - Comprehensive input validation for all task properties
 * - Length constraints following business requirements
 * - Case-insensitive enum validation for priority/status
 * - UUID validation for related entity references
 * - Array validation for dependencies with size limits
 * - XSS protection via sanitised text validation
 *
 * **📚 Example Usage:**
 * ```typescript
 * // ✅ CORRECT: Project-scoped endpoint
 * POST /api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks
 * {
 *   "title": "Implement user authentication",
 *   "description": "Add JWT-based authentication system",
 *   "priority": "HIGH",
 *   "status": "TODO",
 *   "assigneeId": "660e8400-e29b-41d4-a716-446655440001",
 *   "dueDate": "2024-12-25T23:59:59.000Z"
 * }
 *
 * // ❌ INCORRECT: Don't include projectId in body
 * POST /api/v1/projects/550e8400-e29b-41d4-a716-446655440000/tasks
 * {
 *   "projectId": "550e8400-e29b-41d4-a716-446655440000", // ❌ Redundant!
 *   "title": "Task title"
 * }
 * ```
 *
 * @see {@link CreateTaskWithProjectDto} for flat endpoint task creation
 * @see {@link Task} database entity for corresponding snake_case field definitions
 * @see {@link TaskResponseDto} for response structure after task creation
 */
export class CreateTaskDto extends BaseTaskDto {
  /**
   * ⚠️ Project ID (should NOT be included in request body)
   *
   * This field is intentionally validated to NOT exist in the request body
   * for project-scoped endpoints. The projectId is inferred from the URL path
   * parameter, following RESTful API design principles.
   *
   * **Why this validation exists:**
   * - Prevents API misuse and redundancy
   * - Provides clear guidance on proper API usage
   * - Enforces consistent RESTful design patterns
   *
   * **If you see this validation error:**
   * - Remove `projectId` from your request body
   * - The project is specified in the URL: `POST /api/v1/projects/{projectId}/tasks`
   * - Or use the flat endpoint: `POST /api/v1/tasks` (with {@link CreateTaskWithProjectDto})
   */
  @ApiPropertyOptional({
    description:
      'Project ID - should NOT be included in request body for project-scoped endpoints',
    example: null,
    deprecated: true,
    readOnly: true,
  })
  @ShouldNotExistInBody({
    message:
      'projectId should not be included in the request body for project-scoped task creation. Use POST /api/v1/tasks if you need to specify projectId in the body.',
  })
  @IsOptional()
  projectId?: string;
}
