import { Request, Response } from 'express';
import { z } from 'zod';
import { AdminService } from './admin.service';

const adminService = new AdminService();

const createFacilitySchema = z.object({
  email: z.string().email(),
  temporaryPassword: z.string().min(8),
  facilityName: z.string().min(2),
  facilityId: z.string().min(2),
  region: z.string().min(2),
  group: z.enum(['HOSPITAL', 'CLINIC', 'COURIER']),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8),
  permanent: z.boolean().optional().default(false),
});

const roleSchema = z.object({
  group: z.enum(['ADMIN', 'HOSPITAL', 'CLINIC', 'COURIER', 'DONOR']),
  action: z.enum(['ADD', 'REMOVE']),
});

export const adminController = {
  async createFacilityCredentials(req: Request, res: Response) {
    const parsed = createFacilitySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const user = await adminService.createFacilityCredentials(parsed.data, req.user!.sub);
      return res.status(201).json({ created: true, user });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'Failed to create facility credentials' });
    }
  },

  async resetFacilityPassword(req: Request, res: Response) {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      await adminService.resetFacilityPassword(
        req.params.username,
        parsed.data.newPassword,
        parsed.data.permanent
      );
      return res.json({ reset: true });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'Password reset failed' });
    }
  },

  async updateFacilityStatus(req: Request, res: Response) {
    const enabled = Boolean(req.body?.enabled);
    try {
      await adminService.updateFacilityStatus(req.params.username, enabled);
      return res.json({ username: req.params.username, enabled });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'Status update failed' });
    }
  },

  async updateUserRole(req: Request, res: Response) {
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      await adminService.updateUserRole(req.params.username, parsed.data.group, parsed.data.action);
      return res.json({ updated: true });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'Role update failed' });
    }
  },
};