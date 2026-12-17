import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { JwksClient } from 'jwks-rsa';
import { AuthenticatedUser } from './auth.types';

interface KeycloakJwtPayload extends jwt.JwtPayload {
  sub: string;
  preferred_username?: string;
  email?: string;
  name?: string;
  realm_access?: {
    roles?: string[];
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwksUri: string;
  private readonly issuer: string;
  private readonly jwksClient: JwksClient;

  constructor() {
    this.jwksUri =
      process.env.KEYCLOAK_JWKS_URI ??
      'http://localhost:8080/realms/techvisk-inventory/protocol/openid-connect/certs';
    this.issuer =
      process.env.KEYCLOAK_ISSUER ??
      'http://localhost:8080/realms/techvisk-inventory';

    this.jwksClient = new JwksClient({
      jwksUri: this.jwksUri,
      cache: true,
      cacheMaxEntries: 5,
      cacheMaxAge: 10 * 60 * 1000, // 10 minutes
      rateLimit: true,
      jwksRequestsPerMinute: 10,
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractBearerToken(request);

    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || typeof decoded === 'string' || !decoded.header?.kid) {
      throw new UnauthorizedException('Invalid JWT token header.');
    }

    let publicKey: string;
    try {
      const signingKey = await this.jwksClient.getSigningKey(
        decoded.header.kid,
      );
      publicKey = signingKey.getPublicKey();
    } catch {
      throw new UnauthorizedException(
        'Unable to retrieve signing key for token verification.',
      );
    }

    let payload: KeycloakJwtPayload;
    try {
      const verified = jwt.verify(token, publicKey, {
        algorithms: ['RS256'],
        issuer: this.issuer,
      });

      if (typeof verified === 'string' || !verified.sub) {
        throw new UnauthorizedException('Invalid JWT token payload.');
      }
      payload = verified as KeycloakJwtPayload;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedException('Access token has expired.');
      }
      throw new UnauthorizedException('Invalid or untrusted access token.');
    }

    const roles = Array.isArray(payload.realm_access?.roles)
      ? payload.realm_access.roles.filter(
          (role): role is string => typeof role === 'string',
        )
      : [];

    const user: AuthenticatedUser = {
      sub: payload.sub,
      preferred_username: payload.preferred_username ?? payload.sub,
      email: payload.email,
      name: payload.name,
      roles,
    };

    request.user = user;
    return true;
  }

  private extractBearerToken(request: Request): string {
    const authHeader = request.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      throw new UnauthorizedException('Missing Authorization header.');
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1].trim()) {
      throw new UnauthorizedException(
        'Malformed Authorization header. Expected "Bearer <token>".',
      );
    }

    return parts[1].trim();
  }
}
