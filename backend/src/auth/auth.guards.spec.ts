import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { generateKeyPairSync } from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

function createMockExecutionContext(
  headers: Record<string, string | undefined> = {},
  user?: {
    sub: string;
    preferred_username: string;
    email?: string;
    name?: string;
    roles: string[];
  },
): {
  context: ExecutionContext;
  request: {
    headers: Record<string, string | undefined>;
    user?: typeof user;
  };
} {
  const request: {
    headers: Record<string, string | undefined>;
    user?: typeof user;
  } = { headers, user };

  const handler = () => undefined;
  class DummyController {}

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => handler,
    getClass: () => DummyController,
  } as unknown as ExecutionContext;

  return { context, request };
}

describe('JwtAuthGuard', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const { privateKey: otherPrivateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const issuer = 'http://localhost:8080/realms/techvisk-inventory';

  function createGuardWithMockJwks(): JwtAuthGuard {
    const guard = new JwtAuthGuard();
    (
      guard as unknown as {
        jwksClient: {
          getSigningKey: (kid: string) => Promise<{ getPublicKey: () => string }>;
        };
      }
    ).jwksClient = {
      getSigningKey: vi.fn().mockResolvedValue({
        getPublicKey: () => publicKey,
      }),
    };
    return guard;
  }

  it('throws 401 UnauthorizedException when Authorization header is missing', async () => {
    const guard = createGuardWithMockJwks();
    const { context } = createMockExecutionContext({});

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 UnauthorizedException when Authorization header is malformed', async () => {
    const guard = createGuardWithMockJwks();
    const { context } = createMockExecutionContext({
      authorization: 'Basic abc123',
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 UnauthorizedException when token is expired', async () => {
    const guard = createGuardWithMockJwks();
    const expiredToken = jwt.sign(
      {
        sub: 'user-1',
        preferred_username: 'employee@techvisk.local',
        realm_access: { roles: ['employee'] },
      },
      privateKey,
      {
        algorithm: 'RS256',
        keyid: 'test-kid',
        issuer,
        expiresIn: -10,
      },
    );

    const { context } = createMockExecutionContext({
      authorization: `Bearer ${expiredToken}`,
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 UnauthorizedException when token signature is invalid', async () => {
    const guard = createGuardWithMockJwks();
    const badSigToken = jwt.sign(
      {
        sub: 'user-1',
        preferred_username: 'admin@techvisk.local',
        realm_access: { roles: ['admin'] },
      },
      otherPrivateKey,
      {
        algorithm: 'RS256',
        keyid: 'test-kid',
        issuer,
        expiresIn: '5m',
      },
    );

    const { context } = createMockExecutionContext({
      authorization: `Bearer ${badSigToken}`,
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 UnauthorizedException when token issuer does not match', async () => {
    const guard = createGuardWithMockJwks();
    const wrongIssuerToken = jwt.sign(
      {
        sub: 'user-1',
        preferred_username: 'manager@techvisk.local',
        realm_access: { roles: ['manager'] },
      },
      privateKey,
      {
        algorithm: 'RS256',
        keyid: 'test-kid',
        issuer: 'http://evil.local/realms/other',
        expiresIn: '5m',
      },
    );

    const { context } = createMockExecutionContext({
      authorization: `Bearer ${wrongIssuerToken}`,
    });

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies valid RS256 token and attaches user + realm roles to request.user', async () => {
    const guard = createGuardWithMockJwks();
    const validToken = jwt.sign(
      {
        sub: 'user-123',
        preferred_username: 'manager@techvisk.local',
        email: 'manager@techvisk.local',
        name: 'Maya Manager',
        realm_access: { roles: ['manager'] },
      },
      privateKey,
      {
        algorithm: 'RS256',
        keyid: 'test-kid',
        issuer,
        expiresIn: '5m',
      },
    );

    const { context, request } = createMockExecutionContext({
      authorization: `Bearer ${validToken}`,
    });

    const allowed = await guard.canActivate(context);
    expect(allowed).toBe(true);
    expect(request.user).toEqual({
      sub: 'user-123',
      preferred_username: 'manager@techvisk.local',
      email: 'manager@techvisk.local',
      name: 'Maya Manager',
      roles: ['manager'],
    });
  });
});

describe('RolesGuard', () => {
  it('allows access when no @Roles metadata is set', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { context } = createMockExecutionContext({}, {
      sub: 'u1',
      preferred_username: 'employee@techvisk.local',
      roles: ['employee'],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows access when user has at least one required role', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(['manager', 'admin']),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { context } = createMockExecutionContext({}, {
      sub: 'u2',
      preferred_username: 'manager@techvisk.local',
      roles: ['manager'],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws 403 ForbiddenException when employee accesses manager/admin route', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(['manager', 'admin']),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { context } = createMockExecutionContext({}, {
      sub: 'u3',
      preferred_username: 'employee@techvisk.local',
      roles: ['employee'],
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('throws 403 ForbiddenException when manager accesses admin-only route', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(['admin']),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    const { context } = createMockExecutionContext({}, {
      sub: 'u2',
      preferred_username: 'manager@techvisk.local',
      roles: ['manager'],
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
