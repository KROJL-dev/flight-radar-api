import { Injectable, UnauthorizedException } from '@nestjs/common';

@Injectable()
export class AuthService {
  private readonly validKey: string;

  constructor() {
    this.validKey = process.env.AUTH_KEY ?? '';
    if (!this.validKey) {
      throw new Error('AUTH_KEY is not set in environment variables');
    }
  }

  verifyKey(key: string): true {
    console.log('this.validKey', this.validKey, key);
    if (!key || key !== this.validKey) {
      throw new UnauthorizedException('Invalid API key');
    }
    return true;
  }
}
