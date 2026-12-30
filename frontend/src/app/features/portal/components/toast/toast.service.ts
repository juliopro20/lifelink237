import { Injectable, signal } from '@angular/core';

export type ToastTone = 'info' | 'success' | 'error';

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly message = signal<string | null>(null);
  readonly tone = signal<ToastTone>('info');
  private timer: ReturnType<typeof setTimeout> | null = null;

  show(message: string, tone: ToastTone = 'info'): void {
    this.message.set(message);
    this.tone.set(tone);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.message.set(null), tone === 'error' ? 6000 : 3200);
  }
}
