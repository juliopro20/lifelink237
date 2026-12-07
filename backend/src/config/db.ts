import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

export const dbPool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'lifelink_app',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'lifelink237_db',
  waitForConnections: true,
  connectionLimit: 20,
  queueLimit: 0,
  namedPlaceholders: true,
  timezone: '+01:00'
});

/**
 * Sets session variables read by `trg_bb_blood_units_after_update` so immutable
 * audit logs record the authenticated user and role triggering the mutation.
 */
export async function setAuditSessionContext(
  conn: mysql.PoolConnection,
  userId: number | null,
  role: string
): Promise<void> {
  await conn.query('SET @ll237_actor_user_id = ?, @ll237_actor_role = ?', [userId, role]);
}
