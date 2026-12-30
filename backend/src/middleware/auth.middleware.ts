import { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '../config/env';

export type AppRole = 'ADMIN' | 'HOSPITAL' | 'CLINIC' | 'COURIER' | 'DONOR';

export interface AuthUser {
  sub: string;
  email?: string;
  groups: string[];
  role: AppRole;
  facilityId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  if (!jwks) {
    if (!env.cognitoIssuer) {
      throw new Error('COGNITO_ISSUER is not configured');
    }
    jwks = createRemoteJWKSet(new URL(`${env.cognitoIssuer}/.well-known/jwks.json`));
  }
  return jwks;
}

function resolveRole(groups: string[]): AppRole {
  if (groups.includes('ADMIN')) return 'ADMIN';
  if (groups.includes('HOSPITAL')) return 'HOSPITAL';
  if (groups.includes('CLINIC')) return 'CLINIC';
  if (groups.includes('COURIER')) return 'COURIER';
  return 'DONOR';
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Bearer token' });
  }

  try {
    const token = header.slice(7);
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: env.cognitoIssuer,
    });

    const groups = Array.isArray(payload['cognito:groups'])
      ? (payload['cognito:groups'] as string[])
      : [];

    req.user = {
      sub: String(payload.sub),
      email: typeof payload.email === 'string' ? payload.email : undefined,
      groups,
      role: resolveRole(groups),
      facilityId:
        typeof payload['custom:facility_id'] === 'string'
          ? payload['custom:facility_id']
          : undefined,
    };

    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired Cognito token' });
  }
}