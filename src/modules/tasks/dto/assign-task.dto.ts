import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

/**
 * DTO for assigning/unassigning tasks
 *
 * Allows assignment to a specific user or unassignment by setting to null.
 */
export class AssignTaskDto {
  /**
   * Task assignee ID (optional)
   *
   * UUID of the user to assign this task to.
   * Set to null to unassign the task.
   * User must be a member of the project.
   */
  @ApiPropertyOptional({
    description: 'UUID of the user to assign this task to, or null to unassign',
    example: '550e8400-e29b-41d4-a716-446655440000',
    nullable: true,
  })
  @IsOptional()
  @IsUUID(4, {
    message: 'Assignee ID must be a valid UUID',
  })
  assigneeId?: string | null;
}
