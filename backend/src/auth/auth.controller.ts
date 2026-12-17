import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from './roles.decorator';

export interface UserProfileResponse {
  id: string;
  username: string;
  email: string | null;
  name: string;
  roles: string[];
}

@Controller('auth')
export class AuthController {
  @Get('me')
  @Roles('employee', 'manager', 'admin')
  getMe(@Req() req: Request): UserProfileResponse {
    if (!req.user) {
      throw new UnauthorizedException('User context is missing.');
    }

    return {
      id: req.user.sub,
      username: req.user.preferred_username,
      email: req.user.email ?? null,
      name: req.user.name ?? req.user.preferred_username,
      roles: req.user.roles,
    };
  }
}
