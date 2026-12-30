import { Injectable, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { environment } from '../api/environment';
import { SosDispatchedEvent } from '../api/api.models';

@Injectable({ providedIn: 'root' })
export class SosSocketService {
  readonly connected = signal(false);
  readonly lastEvent = signal<SosDispatchedEvent | null>(null);
  private socket: Socket | null = null;

  connect(): void {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    this.socket = io(environment.socketUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    this.socket.on('connect', () => this.connected.set(true));
    this.socket.on('disconnect', () => this.connected.set(false));
    this.socket.on('sos:dispatched', (payload: SosDispatchedEvent) => this.lastEvent.set(payload));
  }

  disconnect(): void {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.connected.set(false);
    this.lastEvent.set(null);
  }
}
