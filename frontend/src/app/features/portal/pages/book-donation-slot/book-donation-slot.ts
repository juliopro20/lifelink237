import { Component, computed, inject, signal } from '@angular/core';
import { extractApiError } from '../../../../core/api/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { FacilitySlot } from '../../../../core/api/api.models';
import { PortalShell } from '../../components/portal-shell/portal-shell';
import { ToastService } from '../../components/toast/toast.service';
import { BloodBankApiService } from '../../services/blood-bank-api.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';

interface FacilityOption {
  id: number;
  label: string;
}

interface DateOption {
  iso: string;
  day: string;
  label: string;
}

interface SlotOption {
  slotId: number;
  label: string;
  availableSpots: number;
}

function localIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

@Component({
  imports: [PortalShell],
  selector: 'app-book-donation-slot',
  templateUrl: './book-donation-slot.html',
})
export class BookDonationSlot {
  private readonly api = inject(BloodBankApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(WorkspaceSessionService);
  protected readonly auth = inject(AuthService);

  readonly slots = signal<FacilitySlot[]>([]);
  readonly loading = signal(true);
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly selectedFacilityId = signal<number | null>(null);
  readonly selectedDate = signal<string | null>(null);
  readonly selectedSlotId = signal<number | null>(null);

  readonly facilities = computed<FacilityOption[]>(() => {
    const map = new Map<number, FacilityOption>();
    for (const slot of this.slots()) {
      if (!map.has(slot.facility_id)) {
        map.set(slot.facility_id, { id: slot.facility_id, label: `${slot.facility_name} (${slot.city})` });
      }
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  });

  readonly dates = computed<DateOption[]>(() => {
    const facilityId = this.selectedFacilityId();
    const map = new Map<string, DateOption>();
    for (const slot of this.slots()) {
      if (facilityId !== null && slot.facility_id !== facilityId) continue;
      const date = new Date(slot.slot_start);
      const iso = localIsoDate(date);
      if (!map.has(iso)) {
        map.set(iso, {
          iso,
          day: date.toLocaleDateString('en-GB', { weekday: 'short' }),
          label: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
        });
      }
    }
    return [...map.values()].sort((a, b) => a.iso.localeCompare(b.iso)).slice(0, 4);
  });

  readonly times = computed<SlotOption[]>(() => {
    const facilityId = this.selectedFacilityId();
    const iso = this.selectedDate();
    return this.slots()
      .filter((slot) =>
        (facilityId === null || slot.facility_id === facilityId) &&
        (iso === null || localIsoDate(new Date(slot.slot_start)) === iso),
      )
      .sort((a, b) => new Date(a.slot_start).getTime() - new Date(b.slot_start).getTime())
      .slice(0, 6)
      .map((slot) => ({
        slotId: slot.slot_id,
        label: `${new Date(slot.slot_start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${slot.available_spots} spots`,
        availableSpots: slot.available_spots,
      }));
  });

  readonly selectedSlot = computed(() => this.slots().find((s) => s.slot_id === this.selectedSlotId()) ?? null);
  readonly meta = computed(() => (this.loading() ? 'Loading live slots…' : `${this.slots().length} live slots`));
  readonly selectedLine = computed(() => {
    const slot = this.selectedSlot();
    if (!slot) return 'Select an available slot';
    const start = new Date(slot.slot_start).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    return `${slot.facility_name} · ${start}`;
  });

  constructor() {
    void this.loadSlots();
  }

  async loadSlots(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const slots = await this.api.getFacilitySlots();
      this.slots.set(slots);
      if (slots.length) {
        this.selectedFacilityId.set(slots[0].facility_id);
        this.selectedDate.set(localIsoDate(new Date(slots[0].slot_start)));
        this.selectedSlotId.set(slots[0].slot_id);
      }
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.loading.set(false);
    }
  }

  onFacilityChange(value: string): void {
    const id = Number(value);
    this.selectedFacilityId.set(id);
    const first = this.slots()
      .filter((s) => s.facility_id === id)
      .sort((a, b) => new Date(a.slot_start).getTime() - new Date(b.slot_start).getTime())[0];
    this.selectedDate.set(first ? localIsoDate(new Date(first.slot_start)) : null);
    this.selectedSlotId.set(first ? first.slot_id : null);
  }

  selectDate(iso: string): void {
    this.selectedDate.set(iso);
    this.selectedSlotId.set(null);
    const first = this.times()[0];
    if (first) this.selectedSlotId.set(first.slotId);
  }

  selectSlot(slotId: number): void {
    this.selectedSlotId.set(slotId);
  }

  async reserve(): Promise<void> {
    const slotId = this.selectedSlotId();
    if (slotId === null) {
      this.toast.show('Select an available slot first.', 'error');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const appointment = await this.api.bookAppointment(slotId);
      this.session.rememberAppointmentId(appointment.appointment_id);
      this.slots.update((slots) =>
        slots.map((slot) =>
          slot.slot_id === slotId
            ? { ...slot, booked_count: slot.booked_count + 1, available_spots: slot.available_spots - 1 }
            : slot,
        ),
      );
      this.toast.show(`Slot reserved · Appointment #${appointment.appointment_id} (${appointment.status})`, 'success');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }
}
