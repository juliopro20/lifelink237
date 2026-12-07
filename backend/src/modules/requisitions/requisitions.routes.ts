import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { dbPool, setAuditSessionContext } from '../../config/db';
import { AppError } from '../../config/errors';
import { requireAuth, requireRoles } from '../../middleware/auth';
import { io } from '../../server';

const router = Router();

const createReqSchema = z.object({
  supplyingFacilityId: z.number().int().positive().optional(),
  patientCode: z.string().min(2).max(64),
  wardName: z.string().min(2).max(100),
  clinicalIndication: z.string().min(3).max(255),
  urgencyTier: z.enum(['ROUTINE', 'URGENT', 'EMERGENCY_SOS']),
  aboGroup: z.enum(['O', 'A', 'B', 'AB']),
  rhFactor: z.enum(['POS', 'NEG']),
  componentType: z.enum(['WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP']),
  quantityRequested: z.number().int().positive().max(20)
});

// US-10: Create requisition & execute atomic FEFO locking with SKIP LOCKED for Emergency SOS
router.post(
  '/',
  requireAuth,
  requireRoles('HOSPITAL_STAFF', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await dbPool.getConnection();
    try {
      const parsed = createReqSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid requisition payload', 400, 'VALIDATION_ERROR');
      }
      const d = parsed.data;
      const requestingFacilityId = req.user!.facilityId || d.supplyingFacilityId;
      if (!requestingFacilityId) {
        throw new AppError('Facility context is required', 400, 'MISSING_FACILITY');
      }

      await conn.beginTransaction();
      await setAuditSessionContext(conn, req.user!.sub, req.user!.role);

      const [reqInsert]: any = await conn.query(
        `INSERT INTO bb_requisitions
          (requesting_facility_id, supplying_facility_id, requested_by_user_id, patient_code,
           ward_name, clinical_indication, urgency_tier, abo_group, rh_factor,
           component_type, quantity_requested, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
        [
          requestingFacilityId,
          d.supplyingFacilityId || requestingFacilityId,
          req.user!.sub,
          d.patientCode,
          d.wardName,
          d.clinicalIndication,
          d.urgencyTier,
          d.aboGroup,
          d.rhFactor,
          d.componentType,
          d.quantityRequested
        ]
      );
      const requisitionId = reqInsert.insertId;

      const reservedUnits: Array<{ unitId: number; isbt128Code: string; expiresAt: string }> = [];

      if (d.urgencyTier === 'EMERGENCY_SOS') {
        const targetFacilityId = d.supplyingFacilityId || requestingFacilityId;
        const [candidates]: any = await conn.query(
          `SELECT unit_id, isbt128_code, expires_at
             FROM bb_blood_units
            WHERE facility_id = ?
              AND status = 'AVAILABLE'
              AND expires_at > NOW()
              AND component_type = ?
              AND (
                (abo_group = ? AND rh_factor = ?)
                OR (abo_group = 'O' AND rh_factor = 'NEG')
              )
            ORDER BY
              CASE WHEN abo_group = ? AND rh_factor = ? THEN 0 ELSE 1 END,
              expires_at ASC,
              unit_id ASC
            LIMIT ?
            FOR UPDATE SKIP LOCKED`,
          [
            targetFacilityId,
            d.componentType,
            d.aboGroup,
            d.rhFactor,
            d.aboGroup,
            d.rhFactor,
            d.quantityRequested
          ]
        );

        for (const u of candidates) {
          await conn.query(
            `UPDATE bb_blood_units
                SET status = 'RESERVED',
                    reserved_for_requisition_id = ?,
                    reserved_at = NOW()
              WHERE unit_id = ?`,
            [requisitionId, u.unit_id]
          );
          reservedUnits.push({
            unitId: u.unit_id,
            isbt128Code: u.isbt128_code,
            expiresAt: String(u.expires_at)
          });
        }

        const nextReqStatus =
          reservedUnits.length === 0
            ? 'OPEN'
            : reservedUnits.length >= d.quantityRequested
              ? 'FULFILLED'
              : 'PARTIALLY_FULFILLED';

        await conn.query(
          `UPDATE bb_requisitions
              SET quantity_fulfilled = ?, status = ?
            WHERE requisition_id = ?`,
          [reservedUnits.length, nextReqStatus, requisitionId]
        );
      }

      await conn.commit();

      if (d.urgencyTier === 'EMERGENCY_SOS') {
        io.emit('sos:dispatched', {
          requisitionId,
          requestingFacilityId,
          aboGroup: d.aboGroup,
          rhFactor: d.rhFactor,
          reservedCount: reservedUnits.length
        });
      }

      res.status(201).json({
        success: true,
        requisitionId,
        urgencyTier: d.urgencyTier,
        reservedCount: reservedUnits.length,
        reservedUnits
      });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

export default router;
