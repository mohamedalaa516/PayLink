import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

export class RegisterAccountDto {
  @ApiProperty({ example: 'Mona Hassan', maxLength: 100 })
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ example: 'mona@example.com', maxLength: 150 })
  @IsEmail()
  @MaxLength(150)
  email: string;

  @ApiProperty({ example: '01012345678', maxLength: 20 })
  @IsString()
  @Matches(/^[0-9+]{8,20}$/)
  phone: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: 'password' })
  @IsString()
  @Length(8, 72)
  password: string;
}
