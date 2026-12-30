import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { extractApiError } from '../../../../core/api/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { AboGroup, BloodUnit, ComponentType, RhFactor } from '../../../../core/api/api.models';
import { PortalShell } from '../../components/portal-shell/portal-shell';
import { ToastService } from '../../components/toast/toast.service';
import { BloodBankApiService } from '../../services/blood-bank-api.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';

interface BarcodeBar {
  x: number;
  width: number;
}

function buildBarcode(text: string): BarcodeBar[] {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const bars: BarcodeBar[] = [];
  let x = 0;
  for (let i = 0; i < 70; i++) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const width = 1 + (hash % 3);
    const gap = 1 + ((hash >> 3) % 2);
    bars.push({ x, width });
    x += width + gap;
  }
  return bars;
}

function barcodeViewBox(bars: BarcodeBar[]): string {
  const last = bars[bars.length - 1];
  return `0 0 ${last ? last.x + last.width : 0} 56`;
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

let dinSequence = Date.now() % 1_000_000;
function nextDin(): string {
  dinSequence = (dinSequence + 1) % 1_000_000;
  return `=CM237-26-${String(dinSequence).padStart(6, '0')}`;
}

@Component({
  imports: [PortalShell, ReactiveFormsModule, RouterLink, LucideDynamicIcon],
  selector: 'app-blood-intake',
  templateUrl: './blood-intake.html',
})
export class BloodIntake {
  private readonly api = inject(BloodBankApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(WorkspaceSessionService);
  protected readonly auth = inject(AuthService);

  readonly componentTypes: ComponentType[] = ['WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP'];
  readonly aboGroups: (AboGroup | 'PENDING')[] = ['O', 'A', 'B', 'AB', 'PENDING'];
  readonly rhFactors: (RhFactor | 'PENDING')[] = ['POS', 'NEG', 'PENDING'];

  readonly createdUnit = signal<BloodUnit | null>(this.session.lastUnit());
  readonly canOpenTti = computed(() => {
    const groups = this.auth.user()?.groups ?? [];
    return groups.includes('ADMIN') || groups.includes('LAB_TECH');
  });
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = new FormGroup({
    isbt128Code: new FormControl(nextDin(), { nonNullable: true }),
    donorSub: new FormControl('', { nonNullable: true }),
    facilityId: new FormControl(Number(this.auth.user()?.facilityId) || 1, { nonNullable: true }),
    appointmentId: new FormControl('', { nonNullable: true }),
    componentType: new FormControl<ComponentType>('WHOLE_BLOOD', { nonNullable: true }),
    aboGroup: new FormControl<AboGroup | 'PENDING'>('O', { nonNullable: true }),
    rhFactor: new FormControl<RhFactor | 'PENDING'>('NEG', { nonNullable: true }),
    volumeMl: new FormControl(450, { nonNullable: true }),
    storageTempMinC: new FormControl(2.0, { nonNullable: true }),
    storageTempMaxC: new FormControl(6.0, { nonNullable: true }),
    collectedAt: new FormControl(toLocalInput(new Date()), { nonNullable: true }),
    expiresAt: new FormControl(toLocalInput(new Date(Date.now() + 35 * 86_400_000)), { nonNullable: true }),
  });

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  readonly din = computed(() => this.value().isbt128Code || '=');
  readonly barcodeBars = computed(() => buildBarcode(this.din()));
  readonly barcodeViewBox = computed(() => barcodeViewBox(this.barcodeBars()));
  readonly bloodGroup = computed(() => {
    const abo = this.value().aboGroup ?? 'PENDING';
    const rh = this.value().rhFactor ?? 'PENDING';
    if (abo === 'PENDING' || rh === 'PENDING') return '?';
    return `${abo}${rh === 'POS' ? '+' : '-'}`;
  });
  readonly labelVolume = computed(() => {
    const collected = this.value().collectedAt || '';
    const volume = this.value().volumeMl ?? 450;
    return `${collected.slice(0, 10) || '—'} · ${volume} mL`;
  });
  readonly meta = computed(() => {
    const unit = this.createdUnit();
    return unit ? `Unit #${unit.unit_id} · ${unit.status}` : `Facility #${this.value().facilityId}`;
  });

  autoDin(): void {
    this.form.controls.isbt128Code.setValue(nextDin());
  }

  async bind(): Promise<void> {
    const v = this.form.getRawValue();
    const din = v.isbt128Code.trim();
    if (!v.donorSub.trim()) {
      this.error.set('Donor Cognito sub is required.');
      this.toast.show('Enter the donor sub from their Digital Donor ID (on the donor booking page).', 'error');
      return;
    }
    if (din.length < 6 || din.length > 64) {
      this.error.set('ISBT-128 DIN must be between 6 and 64 characters.');
      return;
    }
    if (!Number.isInteger(v.facilityId) || v.facilityId <= 0) {
      this.error.set('Facility ID must be a positive integer.');
      return;
    }
    if (!Number.isInteger(v.volumeMl) || v.volumeMl <= 0 || v.volumeMl > 1000) {
      this.error.set('Volume must be an integer between 1 and 1000 mL.');
      return;
    }
    if (v.appointmentId.trim() && (!Number.isInteger(Number(v.appointmentId.trim())) || Number(v.appointmentId.trim()) <= 0)) {
      this.error.set('Appointment ID must be a positive integer (or leave blank).');
      return;
    }
    if (v.storageTempMinC > v.storageTempMaxC) {
      this.error.set('storageTempMinC must be <= storageTempMaxC');
      return;
    }
    if (!v.collectedAt || !v.expiresAt || Number.isNaN(Date.parse(v.collectedAt)) || Number.isNaN(Date.parse(v.expiresAt))) {
      this.error.set('Valid collection and expiry dates are required.');
      return;
    }
    if (new Date(v.expiresAt) <= new Date(v.collectedAt)) {
      this.error.set('expiresAt must be after collectedAt');
      return;
    }

    this.pending.set(true);
    this.error.set(null);
    try {
      const unit = await this.api.intakeBloodUnit({
        isbt128Code: din,
        donorSub: v.donorSub.trim(),
        facilityId: Number(v.facilityId),
        ...(v.appointmentId.trim() ? { appointmentId: Number(v.appointmentId.trim()) } : {}),
        componentType: v.componentType,
        aboGroup: v.aboGroup,
        rhFactor: v.rhFactor,
        volumeMl: Number(v.volumeMl),
        storageTempMinC: Number(v.storageTempMinC),
        storageTempMaxC: Number(v.storageTempMaxC),
        collectedAt: new Date(v.collectedAt).toISOString(),
        expiresAt: new Date(v.expiresAt).toISOString(),
      });
      this.createdUnit.set(unit);
      this.session.rememberUnit(unit);
      this.toast.show(`Unit #${unit.unit_id} (${unit.isbt128_code}) bound · status ${unit.status}`, 'success');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }

  rescan(): void {
    this.toast.show('Enter the donor Cognito sub shown on the donor\'s portal booking page.', 'info');
  }
}
