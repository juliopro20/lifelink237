import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { dbPool, setAuditSessionContext } from '../../config/db';
import { AppError } from '../../config/errors';
import { requireAuth, requireRoles } from '../../middleware/auth';

const router = Router();

// US-07: Record 5-marker TTI screening & dual-technician release check
const ttiSchema = z.object({
  aboGroup: z.enum(['O', 'A', 'B', 'AB']),
  rhFactor: z.enum(['POS', 'NEG']),
  hivResult: z.enum(['NON_REACTIVE', 'REACTIVE']),
  hbvResult: z.enum(['NON_REACTIVE', 'REACTIVE']),
  hcvResult: z.enum(['NON_REACTIVE', 'REACTIVE']),
  syphilisResult: z.enum(['NON_REACTIVE', 'REACTIVE']),
  malariaResult: z.enum(['NON_REACTIVE', 'REACTIVE']),
  secondTechnicianUserId: z.number().int().positive()
});

router.post(
  '/:unitId/tti-verify',
  requireAuth,
  requireRoles('LAB_TECH', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await dbPool.getConnection();
    try {
      const unitId = Number(req.params.unitId);
      const parsed = ttiSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid 5-marker TTI payload', 400, 'VALIDATION_ERROR');
      }
      const d = parsed.data;
      const tech1Id = req.user!.sub;

      if (d.secondTechnicianUserId === tech1Id) {
        throw new AppError(
          'Dual-technician verification requires a second distinct technician.',
          422,
          'DUAL_TECH_REQUIRED'
        );
      }

      const anyReactive = [
        d.hivResult,
        d.hbvResult,
        d.hcvResult,
        d.syphilisResult,
        d.malariaResult
      ].includes('REACTIVE');

      await conn.beginTransaction();
      await setAuditSessionContext(conn, tech1Id, req.user!.role);

      const overallOutcome = anyReactive ? 'FAILED_REACTIVE' : 'PASSED_NON_REACTIVE';
      await conn.query(
        `INSERT INTO bb_tti_screenings
          (unit_id, hiv_result, hbv_result, hcv_result, syphilis_result, malaria_result,
           overall_outcome, screened_by_tech1_id, verified_by_tech2_id, verified_at_tech2)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           hiv_result = VALUES(hiv_result),
           hbv_result = VALUES(hbv_result),
           hcv_result = VALUES(hcv_result),
           syphilis_result = VALUES(syphilis_result),
           malaria_result = VALUES(malaria_result),
           overall_outcome = VALUES(overall_outcome),
           verified_by_tech2_id = VALUES(verified_by_tech2_id),
           verified_at_tech2 = NOW()`,
        [
          unitId,
          d.hivResult,
          d.hbvResult,
          d.hcvResult,
          d.syphilisResult,
          d.malariaResult,
          overallOutcome,
          tech1Id,
          d.secondTechnicianUserId
        ]
      );

      const nextUnitStatus = anyReactive ? 'QUARANTINED_DISCARD' : 'AVAILABLE';
      await conn.query(
        `UPDATE bb_blood_units
            SET abo_group = ?,
                rh_factor = ?,
                status = ?
          WHERE unit_id = ? AND expires_at > NOW()`,
        [d.aboGroup, d.rhFactor, nextUnitStatus, unitId]
      );

      await conn.commit();
      res.json({
        success: true,
        unitId,
        overallOutcome,
        unitStatus: nextUnitStatus
      });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

// US-08: Split whole blood unit into parent-linked child components (PRBC, Platelets, FFP)
const splitSchema = z.object({
  components: z.array(
    z.object({
      componentType: z.enum(['PRBC', 'PLATELETS', 'FFP']),
      isbt128ChildCode: z.string().min(6).max(64),
      volumeMl: z.number().int().positive().max(600)
    })
  ).min(1)
});

router.post(
  '/:parentUnitId/split-components',
  requireAuth,
  requireRoles('LAB_TECH', 'ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await dbPool.getConnection();
    try {
      const parentUnitId = Number(req.params.parentUnitId);
      const parsed = splitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid component split payload', 400, 'VALIDATION_ERROR');
      }

      await conn.beginTransaction();
      await setAuditSessionContext(conn, req.user!.sub, req.user!.role);

      const [rows]: any = await conn.query(
        `SELECT * FROM bb_blood_units WHERE unit_id = ? FOR UPDATE`,
        [parentUnitId]
      );
      if (!rows.length) {
        throw new AppError('Parent blood unit not found', 404, 'UNIT_NOT_FOUND');
      }
      const parent = rows[0];
      if (parent.status !== 'AVAILABLE') {
        throw new AppError('Only AVAILABLE whole blood units can be split', 409, 'INVALID_UNIT_STATE');
      }

      const shelfRules: Record<string, { days: number; minC: number; maxC: number }> = {
        PRBC: { days: 42, minC: 1.0, maxC: 6.0 },
        PLATELETS: { days: 5, minC: 20.0, maxC: 24.0 },
        FFP: { days: 365, minC: -30.0, maxC: -18.0 }
      };

      const createdChildren: Array<{ isbt128: string; componentType: string; expiresAt: Date }> = [];
      for (const comp of parsed.data.components) {
        const rule = shelfRules[comp.componentType];
        const expiresAt = new Date(Date.now() + rule.days * 24 * 60 * 60 * 1000);
        await conn.query(
          `INSERT INTO bb_blood_units
            (isbt128_code, parent_unit_id, component_type, donor_profile_id, facility_id,
             appointment_id, phlebotomist_user_id, abo_group, rh_factor, volume_ml,
             storage_temp_min_c, storage_temp_max_c, collected_at, expires_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE')`,
          [
            comp.isbt128ChildCode,
            parent.unit_id,
            comp.componentType,
            parent.donor_profile_id,
            parent.facility_id,
            parent.appointment_id,
            parent.phlebotomist_user_id,
            parent.abo_group,
            parent.rh_factor,
            comp.volumeMl,
            rule.minC,
            rule.maxC,
            parent.collected_at,
            expiresAt
          ]
        );
        createdChildren.push({
          isbt128: comp.isbt128ChildCode,
          componentType: comp.componentType,
          expiresAt
        });
      }

      await conn.commit();
      res.status(201).json({
        success: true,
        parentUnitId,
        childUnits: createdChildren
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
