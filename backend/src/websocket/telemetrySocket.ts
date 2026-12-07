import { Server } from 'socket.io';

export function registerSocketHandlers(io: Server): void {
  io.on('connection', (socket) => {
    socket.on('courier:telemetry', (payload: {
      requisitionId: number;
      courierId: string;
      lat: number;
      lng: number;
      coldBoxTempC: number;
    }) => {
      const tempAlert = payload.coldBoxTempC < 1.0 || payload.coldBoxTempC > 6.0;
      io.emit('coldchain:telemetry', {
        ...payload,
        tempAlert,
        recordedAt: new Date().toISOString()
      });
    });
  });
}
