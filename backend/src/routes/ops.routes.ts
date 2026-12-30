import { Router } from 'express';
import { pool } from '../config/env';
import { getIO } from '../websocket/socketio';

const router = Router();
const startedAt = Date.now();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

router.get('/metrics', async (_req, res) => {
  // Lightweight Prometheus-style text metrics (no prom-client dependency).
  let dbOk = 0;
  try {
    await pool.query('SELECT 1');
    dbOk = 1;
  } catch {
    dbOk = 0;
  }
  const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
  const wsClients = getIO()?.engine?.clientsCount ?? 0;

  const lines = [
    '# HELP lifelink_up Service up',
    '# TYPE lifelink_up gauge',
    'lifelink_up 1',
    '# HELP lifelink_uptime_seconds Process uptime seconds',
    '# TYPE lifelink_uptime_seconds gauge',
    `lifelink_uptime_seconds ${uptimeSec}`,
    '# HELP lifelink_db_up MySQL reachable',
    '# TYPE lifelink_db_up gauge',
    `lifelink_db_up ${dbOk}`,
    '# HELP lifelink_socketio_clients Connected Socket.IO clients',
    '# TYPE lifelink_socketio_clients gauge',
    `lifelink_socketio_clients ${wsClients}`,
  ];
  res.set('Content-Type', 'text/plain; version=0.0.4');
  res.send(lines.join('\n') + '\n');
});

export default router;
