import http from 'http';
import { WebSocketServer } from 'ws';

export function initWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ event: 'connected', channel: 'lifelink-237' }));
  });

  return wss;
}