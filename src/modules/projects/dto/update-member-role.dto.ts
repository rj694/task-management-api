import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ProjectRole } from '@prisma/client';

/**
 * DTO for updating a project member's role
 *
 * Only the role can be updated - members cannot be moved between projects
 */
export class UpdateMemberRoleDto {
  @ApiProperty({
    description: 'New role for the member',
    enum: ProjectRole,
    example: ProjectRole.ADMIN,
  })
  @IsEnum(ProjectRole, { message: 'Invalid role specified' })
  role!: ProjectRole;
}
