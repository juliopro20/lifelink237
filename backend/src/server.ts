import http from 'http';
import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import appointmentsRoutes from './routes/appointments.routes';
import bloodUnitsRoutes from './routes/blood-units.routes';
import requisitionsRoutes from './routes/requisitions.routes';
import agentsRoutes from './routes/agents.routes';
import opsRoutes from './routes/ops.routes';
import { initSocketIO } from './websocket/socketio';

const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:4200,http://127.0.0.1:4200')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS origin not allowed'));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
  }),
);
app.use(express.json());

app.use('/', opsRoutes);
app.use('/api/v1', appointmentsRoutes);
app.use('/api/v1', bloodUnitsRoutes);
app.use('/api/v1', requisitionsRoutes);
app.use('/api/v1', agentsRoutes);

const server = http.createServer(app);
initSocketIO(server);  // Socket.IO for sos:dispatched

server.listen(env.port, () => {
  console.log(`LifeLink 237 backend listening on port ${env.port}`);
});
