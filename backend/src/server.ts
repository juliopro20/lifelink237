import http from 'http';
import express from 'express';
import { env } from './config/env';
import authRoutes from './routes/auth.routes';
import adminRoutes from './routes/admin.routes';
import { initWebSocket } from './websocket';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

const server = http.createServer(app);
initWebSocket(server);

server.listen(env.port, () => {
  console.log(`LifeLink 237 backend listening on port ${env.port}`);
});