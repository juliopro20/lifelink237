import { Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast',
  template: `
    @if (toast.message()) {
      <div
        role="status"
        class="fixed bottom-6 right-6 z-50 block max-w-[420px] rounded-[10px] px-[18px] py-3 font-medium text-white shadow-[0_10px_30px_rgba(0,0,0,0.2)]"
        [class.bg-ink]="toast.tone() !== 'error'"
        [class.bg-danger]="toast.tone() === 'error'"
      >
        {{ toast.message() }}
      </div>
    }
  `,
})
export class Toast {
  protected readonly toast = inject(ToastService);
}
