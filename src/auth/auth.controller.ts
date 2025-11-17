import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { IsString } from 'class-validator';

class VerifyDto {
  @IsString()
  apiKey!: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('verify')
  verify(@Body() body: VerifyDto) {
    this.authService.verifyKey(body.apiKey);
    return true;
  }
}
