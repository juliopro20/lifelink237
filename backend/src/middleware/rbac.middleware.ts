import { Request, Response, NextFunction } from 'express';
import { AppRole } from './auth.middleware';

export function requireRoles(...allowedRoles: AppRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthenticated' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden: insufficient role privileges',
        required: allowedRoles,
        current: req.user.role,
      });
    }
    return next();
  };
}