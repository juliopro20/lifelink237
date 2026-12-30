import type { PoolConnection } from 'mysql2/promise';
import type { Request } from 'express';
import { pool } from './env';

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function setAuditSessionContext(
  conn: PoolConnection,
  userId: string | undefined,
  role: string | undefined,
  requestId?: string,
  ipAddress?: string
): Promise<void> {
  // Store actor context for this connection so audit helpers record accurate attribution.
  await conn.query('SET @audit_actor_id = ?, @audit_actor_role = ?, @audit_request_id = ?, @audit_ip = ?', [
    userId ?? null,
    role ?? 'SYSTEM',
    requestId ?? null,
    ipAddress ?? null,
  ]);
}

export async function insertAuditLog(
  conn: PoolConnection,
  params: {
    actorUserId?: string | null;
    actorRole?: string | null;
    actionType: string;
    entityTable: string;
    recordPk: string | number;
    oldValue?: unknown;
    newValue?: unknown;
    requestId?: string | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  // Prefer explicit params; fall back to session vars set by setAuditSessionContext.
  const [vars] = await conn.query<any[]>(
    'SELECT @audit_actor_id AS actor_id, @audit_actor_role AS actor_role, @audit_request_id AS request_id, @audit_ip AS ip'
  );
  const v = (vars && (vars as any[])[0]) || {};
  await conn.execute(
    `INSERT INTO bb_audit_logs
      (actor_user_id, actor_role, action_type, entity_table, record_pk, old_value, new_value, request_id, ip_address_v6)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.actorUserId ?? v.actor_id ?? null,
      params.actorRole ?? v.actor_role ?? 'SYSTEM',
      params.actionType,
      params.entityTable,
      String(params.recordPk),
      params.oldValue === undefined ? null : JSON.stringify(params.oldValue),
      params.newValue === undefined ? null : JSON.stringify(params.newValue),
      params.requestId ?? v.request_id ?? null,
      params.ipAddress ?? v.ip ?? null,
    ]
  );
}

export function requestMeta(req: Request): { requestId?: string; ipAddress?: string } {
  const requestId = (req.headers['x-request-id'] as string) || undefined;
  const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip;
  return { requestId, ipAddress };
}
