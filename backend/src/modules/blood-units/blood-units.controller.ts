import { Request, Response } from 'express';
import { z } from 'zod';
import { BloodUnitsService } from './blood-units.service';

const service = new BloodUnitsService();

const intakeSchema = z.object({
  isbt128Code: z.string().min(6).max(64),
  donorSub: z.string().min(1),
  facilityId: z.coerce.number().int().positive(),
  appointmentId: z.coerce.number().int().positive().optional(),
  componentType: z.enum(['WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP']).default('WHOLE_BLOOD'),
  aboGroup: z.enum(['O', 'A', 'B', 'AB', 'PENDING']).default('PENDING'),
  rhFactor: z.enum(['POS', 'NEG', 'PENDING']).default('PENDING'),
  volumeMl: z.coerce.number().int().positive().max(1000),
  storageTempMinC: z.coerce.number(),
  storageTempMaxC: z.coerce.number(),
  collectedAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/)),
  expiresAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/)),
}).refine((d) => d.storageTempMinC <= d.storageTempMaxC, {
  message: 'storageTempMinC must be <= storageTempMaxC',
  path: ['storageTempMinC'],
}).refine((d) => new Date(d.expiresAt) > new Date(d.collectedAt), {
  message: 'expiresAt must be after collectedAt',
  path: ['expiresAt'],
});

const marker = z.enum(['NON_REACTIVE', 'REACTIVE']);
const ttiSchema = z.object({
  hivResult: marker.optional(),
  hbvResult: marker.optional(),
  hcvResult: marker.optional(),
  syphilisResult: marker.optional(),
  malariaResult: marker.optional(),
});

export const bloodUnitsController = {
  async intake(req: Request, res: Response) {
    const parsed = intakeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const unit = await service.intakeUnit(req, parsed.data);
      return res.status(201).json({ unit });
    } catch (err: any) {
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'Intake failed' });
    }
  },

  async verifyTti(req: Request, res: Response) {
    const unitId = Number(req.params.unitId);
    if (!Number.isInteger(unitId) || unitId <= 0) {
      return res.status(400).json({ error: 'Invalid unitId' });
    }
    const parsed = ttiSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const result = await service.verifyTti(req, unitId, parsed.data);
      return res.json({ tti: result });
    } catch (err: any) {
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'TTI verification failed' });
    }
  },
};
