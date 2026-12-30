import { Request, Response } from 'express';
import { z } from 'zod';
import { AgentsService } from './agents.service';

const service = new AgentsService();

const triageSchema = z.object({
  requisitionId: z.coerce.number().int().positive(),
});

const approveSchema = z.object({
  approved: z.boolean(),
  note: z.string().max(500).optional(),
});

export const agentsController = {
  async triageSos(req: Request, res: Response) {
    const parsed = triageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const result = await service.triageSos(req, parsed.data);
      return res.status(201).json(result);
    } catch (err: any) {
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'Triage failed' });
    }
  },

  async approve(req: Request, res: Response) {
    const triageId = String(req.params.id || '');
    if (!triageId) return res.status(400).json({ error: 'Missing triage id' });
    const parsed = approveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const result = await service.approveTriage(req, triageId, parsed.data);
      return res.json(result);
    } catch (err: any) {
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'Approval failed' });
    }
  },
};
