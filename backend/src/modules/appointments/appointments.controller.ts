import { Request, Response } from 'express';
import { z } from 'zod';
import { AppointmentsService } from './appointments.service';

const service = new AppointmentsService();

const slotsQuerySchema = z.object({
  facilityId: z.coerce.number().int().positive().optional(),
  city: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  radiusKm: z.coerce.number().positive().max(500).optional(),
});

const bookSchema = z.object({
  slotId: z.coerce.number().int().positive(),
  donorSub: z.string().min(1).optional(), // ADMIN may book on behalf
});

export const appointmentsController = {
  async listSlots(req: Request, res: Response) {
    const parsed = slotsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const slots = await service.listSlots(parsed.data);
      return res.json({ slots });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message ?? 'Failed to list slots' });
    }
  },

  async book(req: Request, res: Response) {
    const parsed = bookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      // Only ADMIN may specify donorSub for another user
      if (parsed.data.donorSub && (req.user as any)?.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Forbidden: cannot book for another donor' });
      }
      const appointment = await service.bookAppointment(req, parsed.data);
      return res.status(201).json({ appointment });
    } catch (err: any) {
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'Booking failed', nextEligibleAt: err?.nextEligibleAt });
    }
  },
};
