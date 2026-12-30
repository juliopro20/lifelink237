import type { Request } from 'express';
import { insertAuditLog, requestMeta, setAuditSessionContext, withTransaction } from '../../config/audit';
import { pool } from '../../config/env';

const LAB_SERVICE_URL = process.env.LAB_SERVICE_URL || 'http://localhost:8001';

async function callLabService<T>(path: string, body: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${LAB_SERVICE_URL}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    const err: any = new Error('Agent service is unreachable');
    err.status = 503;
    throw err;
  }
  if (!resp.ok) {
    const text = await resp.text();
    let message = text || 'Agent service request failed';
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed?.detail === 'string' && parsed.detail) message = parsed.detail;
    } catch {
      // non-JSON upstream response body
    }
    const err: any = new Error(message);
    err.status = [400, 404, 409].includes(resp.status) ? resp.status : 502;
    throw err;
  }
  return (await resp.json()) as T;
}

export class AgentsService {
  async triageSos(req: Request, body: { requisitionId: number }) {
    const user = req.user as any;
    const meta = requestMeta(req);

    // Read requisition (read-only) to build agent input
    const [rows] = await pool.query<any[]>(`SELECT * FROM bb_requisitions WHERE requisition_id = ? LIMIT 1`, [body.requisitionId]);
    const r = (rows as any[])[0];
    if (!r) {
      const err: any = new Error('Requisition not found');
      err.status = 404;
      throw err;
    }

    const payload = {
      requisitionId: Number(r.requisition_id),
      facilityId: Number(r.requesting_facility_id),
      aboGroup: r.abo_group,
      rhFactor: r.rh_factor,
      componentType: r.component_type,
      requestedQty: Number(r.quantity_requested),
      reservedCount: Number(r.quantity_fulfilled ?? 0),
    };

    const data = await callLabService<any>('/agents/sos-triage', payload);

    // Log the agent action to bb_audit_logs (write happens in Express, not the agent)
    await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user?.sub, user?.role, meta.requestId, meta.ipAddress);
      await insertAuditLog(conn, {
        actionType: 'SOS_TRIAGE_AGENT_INVOKED',
        entityTable: 'bb_requisitions',
        recordPk: r.requisition_id,
        newValue: { triage_id: data.triage_id, payload, status: data?.state?.status },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });

    return data;
  }

  async approveTriage(req: Request, triageId: string, body: { approved: boolean; note?: string }) {
    const user = req.user as any;
    const meta = requestMeta(req);

    const data = await callLabService<any>(`/agents/sos-triage/${encodeURIComponent(triageId)}/approve`, {
      approvedBy: user?.sub ?? 'unknown',
      approved: body.approved,
      note: body.note ?? null,
    });

    await withTransaction(async (conn) => {
      await setAuditSessionContext(conn, user?.sub, user?.role, meta.requestId, meta.ipAddress);
      await insertAuditLog(conn, {
        actionType: body.approved ? 'SOS_TRIAGE_APPROVED' : 'SOS_TRIAGE_REJECTED',
        entityTable: 'bb_audit_logs', // triage is agent-side; log references action
        recordPk: triageId,
        newValue: { triage_id: triageId, approved: body.approved, note: body.note ?? null, by: user?.sub },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });

    return data;
  }
}
