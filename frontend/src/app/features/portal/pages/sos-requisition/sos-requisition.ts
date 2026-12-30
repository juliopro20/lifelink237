import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { extractApiError, newId } from '../../../../core/api/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { AboGroup, ComponentType, RequisitionResponse, RhFactor, UrgencyTier } from '../../../../core/api/api.models';
import { SosSocketService } from '../../../../core/api/sos-socket.service';
import { PortalShell } from '../../components/portal-shell/portal-shell';
import { ToastService } from '../../components/toast/toast.service';
import { BloodBankApiService } from '../../services/blood-bank-api.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';

@Component({
  imports: [PortalShell, ReactiveFormsModule, RouterLink, LucideDynamicIcon],
  selector: 'app-sos-requisition',
  templateUrl: './sos-requisition.html',
})
export class SosRequisition {
  private readonly api = inject(BloodBankApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(WorkspaceSessionService);
  protected readonly auth = inject(AuthService);
  protected readonly sos = inject(SosSocketService);

  readonly tiers: { code: UrgencyTier; label: string }[] = [
    { code: 'ROUTINE', label: 'Routine (4–6h)' },
    { code: 'URGENT', label: 'Urgent (< 60m)' },
    { code: 'EMERGENCY_SOS', label: 'Emergency O- SOS' },
  ];
  readonly aboGroups: AboGroup[] = ['O', 'A', 'B', 'AB'];
  readonly rhFactors: { value: RhFactor; label: string }[] = [
    { value: 'NEG', label: 'NEG (-)' },
    { value: 'POS', label: 'POS (+)' },
  ];
  readonly components: ComponentType[] = ['PRBC', 'WHOLE_BLOOD', 'PLATELETS', 'FFP'];

  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<RequisitionResponse | null>(this.session.lastRequisition());
  readonly idempotencyKey = signal(newId());

  readonly form = new FormGroup({
    requestingFacilityId: new FormControl(Number(this.auth.user()?.facilityId) || 1, { nonNullable: true }),
    patientCode: new FormControl('LQH-2026-914', { nonNullable: true }),
    wardName: new FormControl('Maternity Theatre 02', { nonNullable: true }),
    clinicalIndication: new FormControl('Postpartum hemorrhage', { nonNullable: true }),
    urgencyTier: new FormControl<UrgencyTier>('EMERGENCY_SOS', { nonNullable: true }),
    aboGroup: new FormControl<AboGroup>('O', { nonNullable: true }),
    rhFactor: new FormControl<RhFactor>('NEG', { nonNullable: true }),
    componentType: new FormControl<ComponentType>('PRBC', { nonNullable: true }),
    quantityRequested: new FormControl(2, { nonNullable: true }),
  });

  readonly meta = computed(() => {
    const r = this.result();
    return r ? `Requisition #${r.requisition.requisition_id} · ${r.requisition.status}` : 'Atomic Lock Engine Active';
  });
  readonly isPartial = computed(() => {
    const r = this.result();
    return !!r && r.requisition.quantity_fulfilled > 0 && r.requisition.quantity_fulfilled < r.requisition.quantity_requested;
  });
  readonly lockTitle = computed(() => {
    const r = this.result();
    if (!r) return 'Awaiting dispatch';
    if (r.requisition.quantity_fulfilled === 0) return 'No units locked';
    if (this.isPartial()) return `Partially Locked: ${r.requisition.quantity_fulfilled} of ${r.requisition.quantity_requested} units`;
    return `Units Locked: ${r.requisition.quantity_fulfilled} of ${r.requisition.quantity_requested}`;
  });

  tierClass(code: UrgencyTier): string {
    const base = 'h-11 rounded-lg border text-[13px] font-medium transition';
    const tone =
      code === 'EMERGENCY_SOS'
        ? 'border-danger bg-danger text-white'
        : code === 'URGENT'
          ? 'border-[#fde68a] bg-warning-soft text-warning-ink'
          : 'border-line bg-[#f3f4f6]';
    const active = this.form.controls.urgencyTier.value === code ? 'opacity-100 ring-[3px] ring-maroon/20' : 'opacity-55 hover:opacity-80';
    return `${base} ${tone} ${active}`;
  }

  selectTier(tier: UrgencyTier): void {
    this.form.controls.urgencyTier.setValue(tier);
  }

  async confirm(): Promise<void> {
    const v = this.form.getRawValue();
    if (!v.patientCode.trim() || !v.wardName.trim() || !v.clinicalIndication.trim()) {
      this.error.set('Patient code, ward, and clinical indication are required.');
      return;
    }
    if (!Number.isInteger(v.requestingFacilityId) || v.requestingFacilityId <= 0) {
      this.error.set('Requesting facility ID must be a positive integer.');
      return;
    }
    if (!Number.isInteger(v.quantityRequested) || v.quantityRequested < 1 || v.quantityRequested > 100) {
      this.error.set('Quantity must be an integer between 1 and 100.');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const response = await this.api.createRequisition({
        requestingFacilityId: Number(v.requestingFacilityId),
        patientCode: v.patientCode.trim(),
        wardName: v.wardName.trim(),
        clinicalIndication: v.clinicalIndication.trim(),
        urgencyTier: v.urgencyTier,
        aboGroup: v.aboGroup,
        rhFactor: v.rhFactor,
        componentType: v.componentType,
        quantityRequested: v.quantityRequested,
        idempotencyKey: this.idempotencyKey(),
      });
      this.result.set(response);
      this.session.rememberRequisition(response);
      this.toast.show(
        response.idempotentReplay
          ? `Requisition #${response.requisition.requisition_id} replayed (idempotent)`
          : `Requisition #${response.requisition.requisition_id} created · ${response.requisition.status}`,
        'success',
      );
      if (!response.idempotentReplay) this.idempotencyKey.set(newId());
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }
}
