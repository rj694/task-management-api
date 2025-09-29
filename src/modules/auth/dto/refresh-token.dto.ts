import { IsString, IsNotEmpty, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Refresh token for getting new access token',
    example: '2e1e4ef9-7804-4224-9c89-34a463f498c5',
    minLength: 10,
  })
  @Transform(({ value }) => (value as string)?.trim())
  @IsString({ message: 'Refresh token must be a string' })
  @IsNotEmpty({ message: 'Refresh token is required' })
  @MinLength(10, { message: 'Refresh token appears to be too short' })
  refreshToken!: string;
}
