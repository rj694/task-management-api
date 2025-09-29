import { ApiProperty } from '@nestjs/swagger';
import { ProjectRole } from '@prisma/client';

/**
 * Response DTO for project member information
 *
 * Includes user details and membership metadata
 */
export class MemberResponseDto {
  @ApiProperty({
    description: 'Member ID (from project_members table)',
    example: 'a0b1c2d3-e4f5-6789-0123-456789abcdef',
  })
  id!: string;

  @ApiProperty({
    description: 'User ID',
    example: 'a0b1c2d3-e4f5-6789-0123-456789abcdef',
  })
  userId!: string;

  @ApiProperty({
    description: 'User email',
    example: 'john.doe@example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'User username',
    example: 'johndoe',
    nullable: true,
  })
  username?: string | null;

  @ApiProperty({
    description: 'User first name',
    example: 'John',
    nullable: true,
  })
  firstName?: string | null;

  @ApiProperty({
    description: 'User last name',
    example: 'Doe',
    nullable: true,
  })
  lastName?: string | null;

  @ApiProperty({
    description: 'User avatar URL',
    example: 'https://example.com/avatar.jpg',
    nullable: true,
  })
  avatarUrl?: string | null;

  @ApiProperty({
    description: 'Member role in the project',
    enum: ProjectRole,
    example: ProjectRole.MEMBER,
  })
  role!: ProjectRole;

  @ApiProperty({
    description: 'Date when user joined the project',
    example: '2024-01-15T10:30:00Z',
  })
  joinedAt!: Date;

  @ApiProperty({
    description: 'Indicates if this member is the project owner',
    example: false,
  })
  isOwner!: boolean;
}
