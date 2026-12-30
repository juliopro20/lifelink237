import type { Request } from 'express';
import { insertAuditLog, requestMeta, setAuditSessionContext, withTransaction } from '../../config/audit';

export interface IntakeInput {
  isbt128Code: string;
  donorSub: string;
  facilityId: number;
  appointmentId?: number;
  componentType: 'WHOLE_BLOOD' | 'PRBC' | 'PLATELETS' | 'FFP';
  aboGroup: 'O' | 'A' | 'B' | 'AB' | 'PENDING';
  rhFactor: 'POS' | 'NEG' | 'PENDING';
  volumeMl: number;
  storageTempMinC: number;
  storageTempMaxC: number;
  collectedAt: string;
  expiresAt: string;
}

type MarkerResult = 'NON_REACTIVE' | 'REACTIVE';

export interface TtiVerifyInput {
  hivResult?: MarkerResult;
  hbvResult?: MarkerResult;
  hcvResult?: MarkerResult;
  syphilisResult?: MarkerResult;
  malariaResult?: MarkerResult;
}

function cooldownDaysFor(componentType: string, sex: string | null | undefined): number {
  if (componentType === 'PLATELETS') return 14;
  if (sex === 'FEMALE') return 120;
  return 90;
}

export class BloodUnitsService {
  async intakeUnit(req: Request, input: IntakeInput) {
    const user = req.user as any;
    const meta = requestMeta(req);

    const unit = await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user?.sub, user?.role, meta.requestId, meta.ipAddress);

      const [donorRows] = await conn.query<any[]>(
        `SELECT cognito_sub, biological_sex, eligibility_status
           FROM donor_profiles
          WHERE cognito_sub = ?
          FOR UPDATE`,
        [input.donorSub]
      );
      const donor = (donorRows as any[])[0];
      if (!donor) {
        const err: any = new Error('Donor profile not found');
        err.status = 404;
        throw err;
      }

      const [facRows] = await conn.query<any[]>(
        `SELECT facility_id FROM bb_facilities WHERE facility_id = ? LIMIT 1`,
        [input.facilityId]
      );
      if ((facRows as any[]).length === 0) {
        const err: any = new Error('Facility not found');
        err.status = 404;
        throw err;
      }

      if (input.appointmentId) {
        const [apptRows] = await conn.query<any[]>(
          `SELECT appointment_id, donor_sub, facility_id, status
             FROM bb_appointments
            WHERE appointment_id = ?
            FOR UPDATE`,
          [input.appointmentId]
        );
        const appt = (apptRows as any[])[0];
        if (!appt) {
          const err: any = new Error('Appointment not found');
          err.status = 404;
          throw err;
        }
        if (appt.donor_sub !== input.donorSub || Number(appt.facility_id) !== Number(input.facilityId)) {
          const err: any = new Error('Appointment does not match donor/facility');
          err.status = 409;
          throw err;
        }
        await conn.execute(`UPDATE bb_appointments SET status = 'COMPLETED' WHERE appointment_id = ?`, [input.appointmentId]);
      }

      const [dup] = await conn.query<any[]>(
        `SELECT unit_id FROM bb_blood_units WHERE isbt128_code = ? LIMIT 1`,
        [input.isbt128Code]
      );
      if ((dup as any[]).length > 0) {
        const err: any = new Error('isbt128_code already exists');
        err.status = 409;
        throw err;
      }

      const [result] = await conn.execute<any>(
        `INSERT INTO bb_blood_units
          (isbt128_code, component_type, donor_sub, facility_id, appointment_id, phlebotomist_user_id,
           abo_group, rh_factor, volume_ml, storage_temp_min_c, storage_temp_max_c,
           collected_at, expires_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COLLECTED')`,
        [
          input.isbt128Code,
          input.componentType,
          input.donorSub,
          input.facilityId,
          input.appointmentId ?? null,
          user.sub,
          input.aboGroup,
          input.rhFactor,
          input.volumeMl,
          input.storageTempMinC,
          input.storageTempMaxC,
          new Date(input.collectedAt),
          new Date(input.expiresAt),
        ]
      );
      const unitId = result.insertId;

      const days = cooldownDaysFor(input.componentType, donor.biological_sex);
      await conn.execute(
        `UPDATE donor_profiles
            SET last_donation_at = ?,
                next_eligible_at = DATE_ADD(?, INTERVAL ? DAY),
                eligibility_status = 'TEMPORARILY_DEFERRED'
          WHERE cognito_sub = ?`,
        [new Date(input.collectedAt), new Date(input.collectedAt), days, input.donorSub]
      );

      await insertAuditLog(conn, {
        actionType: 'BLOOD_UNIT_INTAKE',
        entityTable: 'bb_blood_units',
        recordPk: unitId,
        newValue: {
          unit_id: unitId,
          isbt128_code: input.isbt128Code,
          donor_sub: input.donorSub,
          facility_id: input.facilityId,
          appointment_id: input.appointmentId ?? null,
          phlebotomist_user_id: user.sub,
          component_type: input.componentType,
          status: 'COLLECTED',
          collected_at: input.collectedAt,
          expires_at: input.expiresAt,
        },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      await insertAuditLog(conn, {
        actionType: 'DONOR_COOLDOWN_UPDATED',
        entityTable: 'donor_profiles',
        recordPk: input.donorSub,
        newValue: { last_donation_at: input.collectedAt, cooldown_days: days },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return {
        unit_id: unitId,
        isbt128_code: input.isbt128Code,
        status: 'COLLECTED',
        donor_sub: input.donorSub,
        facility_id: input.facilityId,
        appointment_id: input.appointmentId ?? null,
        component_type: input.componentType,
        abo_group: input.aboGroup,
        rh_factor: input.rhFactor,
        volume_ml: input.volumeMl,
        collected_at: input.collectedAt,
        expires_at: input.expiresAt,
        next_eligible_in_days: days,
      };
    });
    return unit;
  }

  async verifyTti(req: Request, unitId: number, input: TtiVerifyInput) {
    const user = req.user as any;
    const meta = requestMeta(req);

    const tti = await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user?.sub, user?.role, meta.requestId, meta.ipAddress);

      const [unitRows] = await conn.query<any[]>(
        `SELECT unit_id, status, isbt128_code, facility_id
           FROM bb_blood_units
          WHERE unit_id = ?
          FOR UPDATE`,
        [unitId]
      );
      const unit = (unitRows as any[])[0];
      if (!unit) {
        const err: any = new Error('Blood unit not found');
        err.status = 404;
        throw err;
      }

      const [screenRows] = await conn.query<any[]>(
        `SELECT * FROM bb_tti_screenings WHERE unit_id = ? FOR UPDATE`,
        [unitId]
      );
      const screening = (screenRows as any[])[0];

      // Step A: Tech 1 submits marker results (creates screening)
      if (!screening) {
        const required: (keyof TtiVerifyInput)[] = ['hivResult', 'hbvResult', 'hcvResult', 'syphilisResult', 'malariaResult'];
        for (const k of required) {
          if (!input[k]) {
            const err: any = new Error(`Missing marker result: ${k}`);
            err.status = 400;
            throw err;
          }
        }
        const results = {
          hiv: input.hivResult!,
          hbv: input.hbvResult!,
          hcv: input.hcvResult!,
          syphilis: input.syphilisResult!,
          malaria: input.malariaResult!,
        };
        const anyReactive = Object.values(results).some((v) => v === 'REACTIVE');
        const overall = anyReactive ? 'FAILED_REACTIVE' : 'PASSED_NON_REACTIVE';

        await conn.execute(
          `INSERT INTO bb_tti_screenings
            (unit_id, hiv_result, hbv_result, hcv_result, syphilis_result, malaria_result,
             overall_outcome, screened_by_tech1_id, screened_at_tech1)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [unitId, results.hiv, results.hbv, results.hcv, results.syphilis, results.malaria, overall, user.sub]
        );

        if (anyReactive) {
          await conn.execute(`UPDATE bb_blood_units SET status = 'QUARANTINED_DISCARD' WHERE unit_id = ?`, [unitId]);
        } else {
          // passed markers but awaits second tech verification before AVAILABLE
          await conn.execute(`UPDATE bb_blood_units SET status = 'TTI_PENDING' WHERE unit_id = ?`, [unitId]);
        }

        await insertAuditLog(conn, {
          actionType: 'TTI_SCREENED_TECH1',
          entityTable: 'bb_tti_screenings',
          recordPk: unitId,
          newValue: { unit_id: unitId, ...results, overall_outcome: overall, screened_by_tech1_id: user.sub },
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
        });
        await insertAuditLog(conn, {
          actionType: anyReactive ? 'BLOOD_UNIT_QUARANTINED' : 'BLOOD_UNIT_TTI_PENDING',
          entityTable: 'bb_blood_units',
          recordPk: unitId,
          oldValue: { status: unit.status },
          newValue: { status: anyReactive ? 'QUARANTINED_DISCARD' : 'TTI_PENDING' },
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
        });

        return {
          unit_id: unitId,
          isbt128_code: unit.isbt128_code,
          overall_outcome: overall,
          status: anyReactive ? 'QUARANTINED_DISCARD' : 'TTI_PENDING',
          screened_by_tech1_id: user.sub,
          verified_by_tech2_id: null,
          requires_second_technician: !anyReactive,
        };
      }

      // Screening exists: verification / second step
      if (screening.overall_outcome === 'FAILED_REACTIVE') {
        const err: any = new Error('Unit already failed TTI and is quarantined');
        err.status = 409;
        throw err;
      }
      if (screening.verified_by_tech2_id) {
        const err: any = new Error('TTI already verified by second technician');
        err.status = 409;
        throw err;
      }
      if (screening.screened_by_tech1_id === user.sub) {
        const err: any = new Error('Second technician must be different from the first technician');
        err.status = 409;
        throw err;
      }
      if (screening.overall_outcome !== 'PASSED_NON_REACTIVE') {
        const err: any = new Error('TTI results are not in a verifiable PASSED_NON_REACTIVE state');
        err.status = 409;
        throw err;
      }

      await conn.execute(
        `UPDATE bb_tti_screenings SET verified_by_tech2_id = ?, verified_at_tech2 = NOW() WHERE unit_id = ?`,
        [user.sub, unitId]
      );

      // Deterministic gate: DB trigger enforces PASSED_NON_REACTIVE + two distinct techs.
      await conn.execute(`UPDATE bb_blood_units SET status = 'AVAILABLE' WHERE unit_id = ?`, [unitId]);

      await insertAuditLog(conn, {
        actionType: 'TTI_VERIFIED_TECH2',
        entityTable: 'bb_tti_screenings',
        recordPk: unitId,
        newValue: { unit_id: unitId, verified_by_tech2_id: user.sub, overall_outcome: screening.overall_outcome },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      await insertAuditLog(conn, {
        actionType: 'BLOOD_UNIT_AVAILABLE',
        entityTable: 'bb_blood_units',
        recordPk: unitId,
        oldValue: { status: unit.status },
        newValue: { status: 'AVAILABLE' },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return {
        unit_id: unitId,
        isbt128_code: unit.isbt128_code,
        overall_outcome: screening.overall_outcome,
        status: 'AVAILABLE',
        screened_by_tech1_id: screening.screened_by_tech1_id,
        verified_by_tech2_id: user.sub,
        requires_second_technician: false,
      };
    });
    return tti;
  }
}
