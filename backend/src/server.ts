import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { dbPool } from './config/db';
import { errorHandler } from './middleware/errorHandler';
import donorsRouter from './modules/donors/donors.routes';
import unitsRouter from './modules/blood-units/units.routes';
import requisitionsRouter from './modules/requisitions/requisitions.routes';
import auditRouter from './modules/audit/audit.routes';
import { registerSocketHandlers } from './websocket/telemetrySocket';

dotenv.config();

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:4200',
    methods: ['GET', 'POST']
  }
});

registerSocketHandlers(io);

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:4200' }));
app.use(express.json({ limit: '2mb' }));

app.use((req: Request, _res: Response, next: NextFunction) => {
  req.requestId = (req.headers['x-request-id'] as string) || uuidv4();
  next();
});

app.get('/health', async (_req: Request, res: Response) => {
  try {
    await dbPool.query('SELECT 1');
    res.json({ status: 'ok', service: 'lifelink237-api', db: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', service: 'lifelink237-api', db: 'unreachable' });
  }
});

app.use('/api/v1/donors', donorsRouter);
app.use('/api/v1/blood-units', unitsRouter);
app.use('/api/v1/requisitions', requisitionsRouter);
app.use('/api/v1/audit-logs', auditRouter);

app.use(errorHandler);

const port = Number(process.env.PORT || 4000);
httpServer.listen(port, () => {
  console.log(`LifeLink 237 Express API listening on port ${port}`);
});

export { io };
