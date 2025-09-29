import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

/**
 * DTO for email verification request
 */
export class VerifyEmailDto {
  @ApiProperty({
    description: 'Email verification token',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsNotEmpty()
  @IsUUID()
  token!: string;
}

/**
 * DTO for resending email verification request
 */
export class ResendVerificationDto {
  @ApiProperty({
    description: 'Email address to resend verification to',
    example: 'user@example.com',
  })
  @IsNotEmpty()
  @IsString()
  email!: string;
}
