import { pool } from '../../config/env';
import { insertAuditLog, requestMeta, setAuditSessionContext, withTransaction } from '../../config/audit';
import type { Request } from 'express';

export interface SlotQuery {
  facilityId?: number;
  city?: string;
  date?: string; // YYYY-MM-DD
  radiusKm?: number; // reserved; requires geo coords on both facilities and query origin
}

export class AppointmentsService {
  async listSlots(query: SlotQuery) {
    const clauses: string[] = ['s.is_active = TRUE', 'f.is_active = TRUE', 's.slot_start >= NOW()', '(s.capacity - s.booked_count) > 0'];
    const params: any[] = [];

    if (query.facilityId) {
      clauses.push('s.facility_id = ?');
      params.push(query.facilityId);
    }
    if (query.city) {
      clauses.push('f.city = ?');
      params.push(query.city);
    }
    if (query.date) {
      clauses.push('DATE(s.slot_start) = ?');
      params.push(query.date);
    }
    // radiusKm: only filterable when a reference facility is provided (distance from that facility)
    // If radiusKm given without facilityId we ignore distance (documented limitation) - avoids unsafe geo guess.
    if (query.radiusKm && query.facilityId) {
      clauses.push(
        `f.facility_id IN (
          SELECT f2.facility_id
          FROM bb_facilities f2
          JOIN bb_facilities origin ON origin.facility_id = ?
          WHERE origin.latitude IS NOT NULL AND origin.longitude IS NOT NULL
            AND f2.latitude IS NOT NULL AND f2.longitude IS NOT NULL
            AND (6371 * ACOS(LEAST(1, COS(RADIANS(origin.latitude)) * COS(RADIANS(f2.latitude)) * COS(RADIANS(f2.longitude) - RADIANS(origin.longitude)) + SIN(RADIANS(origin.latitude)) * SIN(RADIANS(f2.latitude))))) <= ?
        )`
      );
      params.push(query.facilityId, query.radiusKm);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT s.slot_id, s.facility_id, f.facility_name, f.city, f.region,
              s.slot_start, s.slot_end, s.capacity, s.booked_count,
              (s.capacity - s.booked_count) AS available_spots
         FROM bb_donation_slots s
         JOIN bb_facilities f ON f.facility_id = s.facility_id
         ${where}
         ORDER BY s.slot_start ASC
         LIMIT 200`,
      params
    );
    return rows;
  }

  async bookAppointment(
    req: Request,
    input: { slotId: number; donorSub?: string }
  ) {
    const user = req.user!;
    const donorSub = user.role === 'DONOR' ? user.sub : (input.donorSub || user.sub);
    const meta = requestMeta(req);

    const appointment = await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user.sub, user.role, meta.requestId, meta.ipAddress);

      // Lock donor profile for eligibility/cooldown check
      const [donorRows] = await conn.query<any[]>(
        `SELECT cognito_sub, eligibility_status, next_eligible_at
           FROM donor_profiles
          WHERE cognito_sub = ?
          FOR UPDATE`,
        [donorSub]
      );
      const donor = (donorRows as any[])[0];
      if (!donor) {
        const err: any = new Error('Donor profile not found');
        err.status = 404;
        throw err;
      }
      if (donor.eligibility_status !== 'ELIGIBLE') {
        const err: any = new Error(`Donor not eligible: ${donor.eligibility_status ?? 'UNKNOWN'}`);
        err.status = 409;
        throw err;
      }
      if (donor.next_eligible_at && new Date(donor.next_eligible_at) > new Date()) {
        const err: any = new Error('Donor cooldown not over');
        err.status = 409;
        err.nextEligibleAt = donor.next_eligible_at;
        throw err;
      }

      // Lock slot row to prevent overbooking
      const [slotRows] = await conn.query<any[]>(
        `SELECT slot_id, facility_id, slot_start, slot_end, capacity, booked_count, is_active
           FROM bb_donation_slots
          WHERE slot_id = ?
          FOR UPDATE`,
        [input.slotId]
      );
      const slot = (slotRows as any[])[0];
      if (!slot || !slot.is_active) {
        const err: any = new Error('Slot not found or inactive');
        err.status = 404;
        throw err;
      }
      if (Number(slot.booked_count) >= Number(slot.capacity)) {
        const err: any = new Error('Slot is full');
        err.status = 409;
        throw err;
      }
      if (new Date(slot.slot_start) < new Date()) {
        const err: any = new Error('Slot is in the past');
        err.status = 409;
        throw err;
      }

      // Prevent duplicate active booking for same donor+slot
      const [dupRows] = await conn.query<any[]>(
        `SELECT appointment_id FROM bb_appointments
          WHERE donor_sub = ? AND slot_id = ? AND status IN ('BOOKED','REMINDER_SENT')
          LIMIT 1`,
        [donorSub, input.slotId]
      );
      if ((dupRows as any[]).length > 0) {
        const err: any = new Error('Donor already has an active booking for this slot');
        err.status = 409;
        throw err;
      }

      const [result] = await conn.execute<any>(
        `INSERT INTO bb_appointments
          (donor_sub, facility_id, slot_id, scheduled_slot_start, scheduled_slot_end, status)
         VALUES (?, ?, ?, ?, ?, 'BOOKED')`,
        [donorSub, slot.facility_id, slot.slot_id, slot.slot_start, slot.slot_end]
      );

      await conn.execute(
        `UPDATE bb_donation_slots SET booked_count = booked_count + 1 WHERE slot_id = ?`,
        [slot.slot_id]
      );

      const appointmentId = result.insertId;
      await insertAuditLog(conn, {
        actionType: 'APPOINTMENT_BOOKED',
        entityTable: 'bb_appointments',
        recordPk: appointmentId,
        newValue: {
          appointment_id: appointmentId,
          donor_sub: donorSub,
          facility_id: slot.facility_id,
          slot_id: slot.slot_id,
          scheduled_slot_start: slot.slot_start,
          scheduled_slot_end: slot.slot_end,
          status: 'BOOKED',
        },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      return {
        appointment_id: appointmentId,
        donor_sub: donorSub,
        facility_id: slot.facility_id,
        slot_id: slot.slot_id,
        scheduled_slot_start: slot.slot_start,
        scheduled_slot_end: slot.slot_end,
        status: 'BOOKED',
      };
    });
    return appointment;
  }
}
