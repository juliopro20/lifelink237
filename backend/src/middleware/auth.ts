import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from '../config/errors';

export type UserRole = 'DONOR' | 'PHLEBOTOMIST' | 'LAB_TECH' | 'HOSPITAL_STAFF' | 'ADMIN';

export interface AuthPayload {
  sub: number;
  role: UserRole;
  facilityId: number | null;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
      requestId?: string;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Missing or malformed Bearer token', 401, 'UNAUTHORIZED'));
  }
  const token = header.slice(7);
  try {
    const secret = process.env.JWT_SECRET || 'dev-secret';
    const decoded = jwt.verify(token, secret) as AuthPayload;
    req.user = decoded;
    next();
  } catch {
    next(new AppError('Invalid or expired authentication token', 401, 'TOKEN_INVALID'));
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          `Role '${req.user.role}' is not permitted for this operation`,
          403,
          'FORBIDDEN_ROLE'
        )
      );
    }
    next();
  };
}
