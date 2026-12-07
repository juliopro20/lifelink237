import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { dbPool, setAuditSessionContext } from '../../config/db';
import { AppError } from '../../config/errors';
import { requireAuth, requireRoles } from '../../middleware/auth';

const router = Router();

// US-01 Process 2: Upgrade PENDING_DONOR account with medical & KYC ID metadata
const upgradeDonorSchema = z.object({
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  biologicalSex: z.enum(['MALE', 'FEMALE']),
  aboGroup: z.enum(['O', 'A', 'B', 'AB', 'UNKNOWN']).default('UNKNOWN'),
  rhFactor: z.enum(['POS', 'NEG', 'UNKNOWN']).default('UNKNOWN'),
  medicalHistoryNotes: z.string().max(2000).optional(),
  nationalIdFrontS3Key: z.string().min(5).max(255),
  nationalIdBackS3Key: z.string().min(5).max(255),
  consentPolicyVersion: z.string().default('LAW_2010_013_V1'),
  consentLanguage: z.enum(['EN', 'FR']).default('EN'),
  consentSha256: z.string().length(64)
});

function calculateAgeYears(dobIso: string): number {
  const dob = new Date(dobIso + 'T00:00:00Z');
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const m = today.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

router.post(
  '/upgrade-kyc',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await dbPool.getConnection();
    try {
      const parsed = upgradeDonorSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid donor KYC payload', 400, 'VALIDATION_ERROR');
      }
      const data = parsed.data;
      const age = calculateAgeYears(data.dateOfBirth);
      if (age < 18) {
        throw new AppError('Donors must be at least 18 years old under safety guidelines.', 422, 'UNDERAGE_DONOR');
      }

      const userId = req.user!.sub;
      await conn.beginTransaction();
      await setAuditSessionContext(conn, userId, req.user!.role);

      await conn.query(
        `INSERT INTO bb_consent_logs
          (user_id, policy_version, language_code, consent_scope, consent_text_sha256, ip_address_v6, user_agent)
         VALUES (?, ?, ?, 'DONOR_MEDICAL_KYC', ?, ?, ?)`,
        [
          userId,
          data.consentPolicyVersion,
          data.consentLanguage,
          data.consentSha256,
          req.ip || '0.0.0.0',
          req.headers['user-agent'] || 'unknown'
        ]
      );

      await conn.query(
        `INSERT INTO bb_donor_profiles
          (user_id, date_of_birth, biological_sex, abo_group, rh_factor, medical_history_notes,
           national_id_s3_front_key, national_id_s3_back_key, kyc_status, eligibility_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', 'TEMPORARILY_DEFERRED')
         ON DUPLICATE KEY UPDATE
           date_of_birth = VALUES(date_of_birth),
           biological_sex = VALUES(biological_sex),
           abo_group = VALUES(abo_group),
           rh_factor = VALUES(rh_factor),
           medical_history_notes = VALUES(medical_history_notes),
           national_id_s3_front_key = VALUES(national_id_s3_front_key),
           national_id_s3_back_key = VALUES(national_id_s3_back_key),
           kyc_status = 'PENDING_REVIEW'`,
        [
          userId,
          data.dateOfBirth,
          data.biologicalSex,
          data.aboGroup,
          data.rhFactor,
          data.medicalHistoryNotes || null,
          data.nationalIdFrontS3Key,
          data.nationalIdBackS3Key
        ]
      );

      await conn.commit();
      res.status(201).json({
        success: true,
        message: 'Donor KYC medical & ID submission recorded; pending verification.',
        kycStatus: 'PENDING_REVIEW'
      });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

// Admin / Agent KYC approval endpoint (US-01 Process 2 completion)
router.patch(
  '/:donorProfileId/kyc-decision',
  requireAuth,
  requireRoles('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await dbPool.getConnection();
    try {
      const donorProfileId = Number(req.params.donorProfileId);
      const decisionSchema = z.object({
        decision: z.enum(['VERIFIED', 'REJECTED']),
        rejectionReason: z.string().max(255).optional()
      });
      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid KYC decision payload', 400, 'VALIDATION_ERROR');
      }

      await conn.beginTransaction();
      await setAuditSessionContext(conn, req.user!.sub, req.user!.role);

      const newElig = parsed.data.decision === 'VERIFIED' ? 'ELIGIBLE' : 'TEMPORARILY_DEFERRED';
      const [result]: any = await conn.query(
        `UPDATE bb_donor_profiles
            SET kyc_status = ?,
                kyc_rejection_reason = ?,
                kyc_verified_by = ?,
                kyc_verified_at = NOW(),
                eligibility_status = ?
          WHERE donor_profile_id = ?`,
        [
          parsed.data.decision,
          parsed.data.decision === 'REJECTED' ? (parsed.data.rejectionReason || 'KYC rejected') : null,
          req.user!.sub,
          newElig,
          donorProfileId
        ]
      );

      if (result.affectedRows === 0) {
        throw new AppError('Donor profile not found', 404, 'NOT_FOUND');
      }

      if (parsed.data.decision === 'VERIFIED') {
        await conn.query(
          `UPDATE bb_users u
             JOIN bb_donor_profiles dp ON dp.user_id = u.user_id
              SET u.account_status = 'ACTIVE'
            WHERE dp.donor_profile_id = ?`,
          [donorProfileId]
        );
      }

      await conn.commit();
      res.json({ success: true, donorProfileId, kycStatus: parsed.data.decision });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

export default router;
