import { Router, Request, Response, NextFunction } from 'express';
import { dbPool } from '../../config/db';
import { requireAuth, requireRoles } from '../../middleware/auth';

const router = Router();

// US-13: Read-only access to append-only bb_audit_logs
router.get(
  '/',
  requireAuth,
  requireRoles('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(Number(req.query.limit || 50), 200);
      const [rows] = await dbPool.query(
        `SELECT audit_id, actor_user_id, actor_role, action_type, entity_table,
                record_pk, old_value, new_value, request_id, ip_address_v6, occurred_at
           FROM bb_audit_logs
          ORDER BY occurred_at DESC
          LIMIT ?`,
        [limit]
      );
      res.json({ success: true, count: (rows as any[]).length, logs: rows });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
