import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';

let io: Server | null = null;

export function initSocketIO(server: HttpServer): Server {
  io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    socket.emit('connected', { channel: 'lifelink-237' });
  });

  return io;
}

export function getIO(): Server | null {
  return io;
}

export function emitSosDispatched(payload: unknown): void {
  if (io) {
    io.emit('sos:dispatched', payload);
  }
}
