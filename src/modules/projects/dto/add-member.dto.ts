import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ProjectRole } from '@prisma/client';

/**
 * DTO for adding a member to a project
 *
 * Supports adding by either email or user ID
 * Defaults to MEMBER role if not specified
 */
export class AddMemberDto {
  @ApiProperty({
    description: 'Email of the user to add as a member',
    example: 'user@example.com',
    required: false,
  })
  @IsOptional()
  @IsEmail({}, { message: 'Invalid email format' })
  email?: string;

  @ApiProperty({
    description: 'ID of the user to add as a member',
    example: 'a0b1c2d3-e4f5-6789-0123-456789abcdef',
    required: false,
  })
  @IsOptional()
  @IsUUID(4, { message: 'Invalid user ID format' })
  userId?: string;

  @ApiProperty({
    description: 'Role to assign to the member',
    enum: ProjectRole,
    default: ProjectRole.MEMBER,
    example: ProjectRole.MEMBER,
  })
  @IsOptional()
  @IsEnum(ProjectRole, { message: 'Invalid role specified' })
  role?: ProjectRole = ProjectRole.MEMBER;
}
