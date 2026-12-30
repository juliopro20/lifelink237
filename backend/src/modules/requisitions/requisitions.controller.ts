import { Request, Response } from 'express';
import { z } from 'zod';
import { RequisitionsService } from './requisitions.service';
import { emitSosDispatched } from '../../websocket/socketio';

const service = new RequisitionsService();

const createSchema = z.object({
  requestingFacilityId: z.coerce.number().int().positive(),
  patientCode: z.string().min(1).max(64),
  wardName: z.string().min(1).max(100),
  clinicalIndication: z.string().min(1).max(255),
  urgencyTier: z.enum(['ROUTINE', 'URGENT', 'EMERGENCY_SOS']),
  aboGroup: z.enum(['O', 'A', 'B', 'AB']),
  rhFactor: z.enum(['POS', 'NEG']),
  componentType: z.enum(['WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP']),
  quantityRequested: z.coerce.number().int().positive().max(100),
  idempotencyKey: z.string().min(1).max(128),
});

export const requisitionsController = {
  async create(req: Request, res: Response) {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const user = req.user as any;
      // Hospital staff may only create for their own facility (if facilityId present on token)
      if ((user?.role === 'HOSPITAL_STAFF' || user?.role === 'HOSPITAL') && user.facilityId && String(parsed.data.requestingFacilityId) !== String(user.facilityId)) {
        return res.status(403).json({ error: 'Forbidden: cannot create requisition for another facility' });
      }
      const result = await service.createRequisition(req, parsed.data);

      // Emit only after successful commit (withTransaction committed before return)
      if (parsed.data.urgencyTier === 'EMERGENCY_SOS' && !result.idempotentReplay) {
        const r: any = result.requisition || {};
        emitSosDispatched({
          requisition_id: r.requisition_id,
          requesting_facility_id: r.requesting_facility_id,
          urgency_tier: r.urgency_tier,
          abo_group: r.abo_group,
          rh_factor: r.rh_factor,
          component_type: r.component_type,
          quantity_requested: r.quantity_requested,
          quantity_fulfilled: r.quantity_fulfilled,
          status: r.status,
          reserved_unit_ids: result.reserved_unit_ids,
          requested_at: r.requested_at,
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err: any) {
      // MySQL duplicate key for idempotency race
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Duplicate idempotency key' });
      }
      const status = err?.status ?? 400;
      return res.status(status).json({ error: err?.message ?? 'Failed to create requisition' });
    }
  },
};
