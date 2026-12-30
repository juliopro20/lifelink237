import type { Request } from 'express';
import { insertAuditLog, requestMeta, setAuditSessionContext, withTransaction } from '../../config/audit';

export interface RequisitionInput {
  requestingFacilityId: number;
  patientCode: string;
  wardName: string;
  clinicalIndication: string;
  urgencyTier: 'ROUTINE' | 'URGENT' | 'EMERGENCY_SOS';
  aboGroup: 'O' | 'A' | 'B' | 'AB';
  rhFactor: 'POS' | 'NEG';
  componentType: 'WHOLE_BLOOD' | 'PRBC' | 'PLATELETS' | 'FFP';
  quantityRequested: number;
  idempotencyKey?: string;
}

export class RequisitionsService {
  async createRequisition(req: Request, input: RequisitionInput) {
    const user = req.user as any;
    const meta = requestMeta(req);

    const result = await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user?.sub, user?.role, meta.requestId, meta.ipAddress);

      if (input.idempotencyKey) {
        const [existing] = await conn.query<any[]>(
          `SELECT * FROM bb_requisitions WHERE requesting_facility_id = ? AND idempotency_key = ? LIMIT 1`,
          [input.requestingFacilityId, input.idempotencyKey]
        );
        if ((existing as any[]).length > 0) {
          const r = (existing as any[])[0];
          return { requisition: r, reserved_unit_ids: [], idempotentReplay: true };
        }
      }

      const [facRows] = await conn.query<any[]>(
        `SELECT facility_id FROM bb_facilities WHERE facility_id = ? LIMIT 1`,
        [input.requestingFacilityId]
      );
      if ((facRows as any[]).length === 0) {
        const err: any = new Error('Requesting facility not found');
        err.status = 404;
        throw err;
      }

      const [ins] = await conn.execute<any>(
        `INSERT INTO bb_requisitions
          (requesting_facility_id, supplying_facility_id, requested_by_user_id, patient_code, ward_name,
           clinical_indication, urgency_tier, abo_group, rh_factor, component_type,
           quantity_requested, quantity_fulfilled, status, idempotency_key)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'OPEN', ?)`,
        [
          input.requestingFacilityId,
          user.sub,
          input.patientCode,
          input.wardName,
          input.clinicalIndication,
          input.urgencyTier,
          input.aboGroup,
          input.rhFactor,
          input.componentType,
          input.quantityRequested,
          input.idempotencyKey ?? null,
        ]
      );
      const requisitionId = ins.insertId;

      await insertAuditLog(conn, {
        actionType: 'REQUISITION_CREATED',
        entityTable: 'bb_requisitions',
        recordPk: requisitionId,
        newValue: { requisition_id: requisitionId, ...input, status: 'OPEN' },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });

      let reservedUnitIds: number[] = [];
      let quantityFulfilled = 0;
      let status: string = 'OPEN';

      if (input.urgencyTier === 'EMERGENCY_SOS') {
        const [candidates] = await conn.query<any[]>(
          `SELECT unit_id
             FROM bb_blood_units
            WHERE facility_id = ?
              AND status = 'AVAILABLE'
              AND abo_group = ?
              AND rh_factor = ?
              AND component_type = ?
              AND expires_at > NOW()
            ORDER BY expires_at ASC, unit_id ASC
            LIMIT ?
            FOR UPDATE SKIP LOCKED`,
          [input.requestingFacilityId, input.aboGroup, input.rhFactor, input.componentType, input.quantityRequested]
        );

        const ids = (candidates as any[]).map((r) => Number(r.unit_id));
        if (ids.length > 0) {
          const placeholders = ids.map(() => '?').join(',');
          await conn.execute<any>(
            `UPDATE bb_blood_units
                SET status = 'RESERVED',
                    reserved_for_requisition_id = ?,
                    reserved_at = NOW()
              WHERE unit_id IN (${placeholders})
                AND status = 'AVAILABLE'`,
            [requisitionId, ...ids]
          );
          const [reservedRows] = await conn.query<any[]>(
            `SELECT unit_id FROM bb_blood_units WHERE reserved_for_requisition_id = ? AND status = 'RESERVED'`,
            [requisitionId]
          );
          reservedUnitIds = (reservedRows as any[]).map((r) => Number(r.unit_id));
          quantityFulfilled = reservedUnitIds.length;
        }

        if (quantityFulfilled === 0) status = 'OPEN';
        else if (quantityFulfilled < input.quantityRequested) status = 'PARTIALLY_FULFILLED';
        else status = 'FULFILLED';

        await conn.execute(
          `UPDATE bb_requisitions
              SET quantity_fulfilled = ?, status = ?, supplying_facility_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE requisition_id = ?`,
          [quantityFulfilled, status, quantityFulfilled > 0 ? input.requestingFacilityId : null, requisitionId]
        );

        await insertAuditLog(conn, {
          actionType: 'SOS_FEFO_RESERVATION',
          entityTable: 'bb_requisitions',
          recordPk: requisitionId,
          newValue: { requisition_id: requisitionId, quantity_requested: input.quantityRequested, quantity_fulfilled: quantityFulfilled, reserved_unit_ids: reservedUnitIds, status },
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
        });
      }

      const [rows] = await conn.query<any[]>(`SELECT * FROM bb_requisitions WHERE requisition_id = ?`, [requisitionId]);
      const requisition = (rows as any[])[0];

      return { requisition, reserved_unit_ids: reservedUnitIds, idempotentReplay: false };
    });
    return result;
  }
}
