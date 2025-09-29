import {
  IsEmail,
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';

/**
 * Data Transfer Object for user login
 *
 * Validates login credentials including:
 * - Email address format
 * - Password presence (no strength validation on login)
 * - Optional "remember me" functionality for extended token duration
 */
export class LoginDto {
  @ApiProperty({
    description: 'User email address',
    example: 'john.doe@example.com',
    format: 'email',
  })
  @IsEmail({}, { message: VALIDATION_MESSAGES.FIELD.EMAIL('email') })
  @IsNotEmpty({ message: VALIDATION_MESSAGES.FIELD.REQUIRED('email') })
  email!: string;

  @ApiProperty({
    description: 'User password',
    example: 'SecurePass123!',
  })
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('password') })
  @IsNotEmpty({ message: VALIDATION_MESSAGES.FIELD.REQUIRED('password') })
  password!: string;

  @ApiPropertyOptional({
    description:
      'Remember user login for extended session (extends refresh token duration)',
    example: true,
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('rememberMe') })
  rememberMe?: boolean = false;
}
