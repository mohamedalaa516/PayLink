import {
  CanActivate,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

type AdminRequest = Request & { adminId?: string };

@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  canActivate(context: Parameters<CanActivate['canActivate']>[0]): boolean {
    const expectedKey = process.env.ADMIN_API_KEY;
    if (!expectedKey) {
      throw new ServiceUnavailableException('Admin API key is not configured');
    }

    const request = context.switchToHttp().getRequest<AdminRequest>();
    const suppliedValue = request.headers['x-admin-api-key'];
    const suppliedKey = Array.isArray(suppliedValue) ? suppliedValue[0] : suppliedValue;
    const expected = Buffer.from(expectedKey);
    const supplied = Buffer.from(suppliedKey ?? '');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException('Invalid admin credentials');
    }

    request.adminId = process.env.ADMIN_ID?.trim() || 'admin';
    return true;
  }
}