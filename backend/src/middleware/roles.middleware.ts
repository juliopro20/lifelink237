import { Request, Response, NextFunction } from 'express';

const WORKSPACE_ROLES = new Set(['ADMIN', 'DONOR', 'PHLEBOTOMIST', 'LAB_TECH', 'HOSPITAL_STAFF']);

export function mapUserRole(req: Request, _res: Response, next: NextFunction) {
  const user = req.user as any;
  if (user && Array.isArray(user.groups)) {
    if (user.groups.includes('PHLEBOTOMIST')) user.role = 'PHLEBOTOMIST';
    else if (user.groups.includes('LAB_TECH')) user.role = 'LAB_TECH';
    else if (user.groups.includes('HOSPITAL_STAFF')) user.role = 'HOSPITAL_STAFF';
    else if (user.groups.includes('ADMIN')) user.role = 'ADMIN';
    else if (user.groups.includes('DONOR')) user.role = 'DONOR';
    // keep existing mapping (HOSPITAL/CLINIC/COURIER) if no workspace role matched
    if (!WORKSPACE_ROLES.has(user.role) && typeof user.role === 'string') {
      // leave as-is for backward compat
    }
  }
  return next();
}

export function requireRoles(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user as any;
    if (!user) {
      return res.status(401).json({ error: 'Unauthenticated' });
    }
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({
        error: 'Forbidden: insufficient role privileges',
        required: allowedRoles,
        current: user.role,
      });
    }
    return next();
  };
}
