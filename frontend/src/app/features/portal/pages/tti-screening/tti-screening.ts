import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { extractApiError } from '../../../../core/api/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { TtiMarkerResult, TtiVerification } from '../../../../core/api/api.models';
import { PortalShell } from '../../components/portal-shell/portal-shell';
import { ToastService } from '../../components/toast/toast.service';
import { BloodBankApiService } from '../../services/blood-bank-api.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';

type MarkerKey = 'hivResult' | 'hbvResult' | 'hcvResult' | 'syphilisResult' | 'malariaResult';
interface MarkerDef { key: MarkerKey; label: string; }

const MARKERS: MarkerDef[] = [
  { key: 'hivResult', label: 'HIV 1/2' },
  { key: 'hbvResult', label: 'HBV' },
  { key: 'hcvResult', label: 'HCV' },
  { key: 'syphilisResult', label: 'Syphilis' },
  { key: 'malariaResult', label: 'Malaria' },
];

@Component({
  imports: [PortalShell, ReactiveFormsModule, LucideDynamicIcon],
  selector: 'app-tti-screening',
  templateUrl: './tti-screening.html',
})
export class TtiScreening {
  private readonly api = inject(BloodBankApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = inject(WorkspaceSessionService);
  protected readonly auth = inject(AuthService);

  readonly markers = MARKERS;
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly tti = signal<TtiVerification | null>(null);

  readonly form = new FormGroup({
    unitId: new FormControl(this.initialUnitId(), { nonNullable: true }),
    hivResult: new FormControl<TtiMarkerResult>('NON_REACTIVE', { nonNullable: true }),
    hbvResult: new FormControl<TtiMarkerResult>('NON_REACTIVE', { nonNullable: true }),
    hcvResult: new FormControl<TtiMarkerResult>('NON_REACTIVE', { nonNullable: true }),
    syphilisResult: new FormControl<TtiMarkerResult>('NON_REACTIVE', { nonNullable: true }),
    malariaResult: new FormControl<TtiMarkerResult>('NON_REACTIVE', { nonNullable: true }),
  });

  readonly meta = computed(() => {
    const t = this.tti();
    return t ? `Unit #${t.unit_id} · ${t.status}` : 'Ready for 5-marker screening';
  });
  readonly canCoSign = computed(() => {
    const t = this.tti();
    const user = this.auth.user();
    return !!t && t.requires_second_technician && t.status === 'TTI_PENDING' && !!user && user.sub !== t.screened_by_tech1_id;
  });
  readonly sameUserBlocked = computed(() => {
    const t = this.tti();
    const user = this.auth.user();
    return !!t && t.requires_second_technician && !!user && user.sub === t.screened_by_tech1_id;
  });

  constructor() {
    this.form.controls.unitId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      const id = Number(value);
      if (this.tti() && this.tti()!.unit_id !== id) this.tti.set(null);
    });
  }

  private initialUnitId(): number {
    const qp = Number(this.route.snapshot.queryParamMap.get('unitId'));
    if (Number.isFinite(qp) && qp > 0) return qp;
    return this.session.lastUnit()?.unit_id ?? 0;
  }

  async submitTech1(): Promise<void> {
    const unitId = Number(this.form.controls.unitId.value);
    if (!Number.isInteger(unitId) || unitId <= 0) {
      this.error.set('Enter a valid unitId (positive integer).');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const v = this.form.getRawValue();
      const tti = await this.api.ttiVerify(unitId, {
        hivResult: v.hivResult,
        hbvResult: v.hbvResult,
        hcvResult: v.hcvResult,
        syphilisResult: v.syphilisResult,
        malariaResult: v.malariaResult,
      });
      this.tti.set(tti);
      const message =
        tti.status === 'QUARANTINED_DISCARD'
          ? `Unit #${tti.unit_id} failed TTI · QUARANTINED_DISCARD`
          : tti.status === 'AVAILABLE'
            ? `Unit #${tti.unit_id} verified by Tech 2 · AVAILABLE (released)`
            : `Tech 1 markers recorded for Unit #${tti.unit_id} · TTI_PENDING (awaiting second technician)`;
      this.toast.show(message, tti.status === 'QUARANTINED_DISCARD' ? 'error' : 'success');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }

  switchAccount(): void {
    const t = this.tti();
    const unitId = t ? t.unit_id : Number(this.form.controls.unitId.value);
    const returnUrl = Number.isInteger(unitId) && unitId > 0 ? `/lab/tti-screening?unitId=${unitId}` : '/lab/tti-screening';
    this.auth.logout();
    void this.router.navigate(['/signin'], { queryParams: { returnUrl } });
  }

  async coSign(): Promise<void> {
    const t = this.tti();
    if (!t) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      const result = await this.api.ttiVerify(t.unit_id, {});
      this.tti.set(result);
      this.toast.show(`Unit #${result.unit_id} released · ${result.status}`, 'success');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }
}
