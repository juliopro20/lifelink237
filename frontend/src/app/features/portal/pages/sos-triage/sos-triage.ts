import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { JsonPipe } from '@angular/common';
import { LucideDynamicIcon } from '@lucide/angular';
import { extractApiError } from '../../../../core/api/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { TriageResponse, TriageState } from '../../../../core/api/api.models';
import { PortalShell } from '../../components/portal-shell/portal-shell';
import { ToastService } from '../../components/toast/toast.service';
import { BloodBankApiService } from '../../services/blood-bank-api.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';

@Component({
  imports: [PortalShell, RouterLink, LucideDynamicIcon, JsonPipe],
  selector: 'app-sos-triage',
  templateUrl: './sos-triage.html',
})
export class SosTriage {
  private readonly api = inject(BloodBankApiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(WorkspaceSessionService);
  protected readonly auth = inject(AuthService);

  readonly requisitionId = signal<number>(this.initialRequisitionId());
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly triage = signal<TriageResponse | null>(this.session.lastTriage());
  readonly noticeLang = signal<'en' | 'fr'>('en');

  readonly isLabContext = computed(() => {
    const groups = this.auth.user()?.groups ?? [];
    return !groups.includes('ADMIN') && !groups.includes('HOSPITAL_STAFF') && !groups.includes('HOSPITAL') && groups.includes('LAB_TECH');
  });
  readonly shellPortal = computed<'lab' | 'hospital'>(() => (this.isLabContext() ? 'lab' : 'hospital'));
  readonly canApproveRole = computed(() => {
    const groups = this.auth.user()?.groups ?? [];
    return groups.includes('ADMIN') || groups.includes('HOSPITAL_STAFF');
  });

  readonly state = computed<TriageState | null>(() => this.triage()?.state ?? null);
  readonly meta = computed(() => {
    const s = this.state();
    return s ? `Requisition #${s.requisition_id} · ${s.status}` : `Requisition #${this.requisitionId() || '—'}`;
  });
  readonly canApprove = computed(() => this.canApproveRole() && this.state()?.status === 'AWAITING_APPROVAL' && !this.pending());
  readonly shortfall = computed(() => Math.max(0, (this.state()?.requested_qty ?? 0) - (this.state()?.reserved_count ?? 0)));
  readonly progressPct = computed(() => {
    const s = this.state();
    if (!s || s.requested_qty <= 0) return 0;
    return Math.min(100, Math.round((Math.min(s.reserved_count, s.requested_qty) / s.requested_qty) * 100));
  });
  readonly noticeText = computed(() => {
    const s = this.state();
    if (!s) return this.noticeLang() === 'fr' ? 'Aucun brouillon d\'escalade disponible.' : 'No escalation draft yet.';
    const shortfall = Math.max(0, s.requested_qty - s.reserved_count);
    if (shortfall === 0 && !s.escalation_plan?.draft_notice) {
      return this.noticeLang() === 'fr'
        ? 'La réservation locale couvre la totalité de la demande. Aucune escalade vers une banque voisine n\'est nécessaire.'
        : 'Local reservation covers the full request. No neighbor bank escalation is needed.';
    }
    const draft = s.escalation_plan?.draft_notice;
    if (this.noticeLang() !== 'fr') return draft ?? 'No escalation draft yet.';
    if (draft && s.escalation_plan?.fallback) {
      return `${draft}\n\nValidation humaine obligatoire avant toute diffusion externe.`;
    }
    const top = (s.neighbor_banks ?? []).slice(0, 3);
    const targets =
      top.map((b) => `${b.facility_name} (${b.city}, ${b.available_units} unités, ${(b.distance_km ?? 0).toFixed(1)} km)`).join(', ') ||
      'aucune banque proche avec du stock';
    const rh = s.rh_factor === 'NEG' ? '-' : '+';
    return (
      `SOS URGENT : ${s.abo_group}${rh} ${s.component_type} requis. ` +
      `Réservation locale ${s.reserved_count}/${s.requested_qty} (manque ${shortfall}). ` +
      `Banques candidates les plus proches : ${targets}. ` +
      `Établissement demandeur facility_id=${s.facility_id}, réquisition n°${s.requisition_id}. ` +
      `Approbation humaine obligatoire avant toute diffusion externe.`
    );
  });

  private initialRequisitionId(): number {
    const qp = Number(this.route.snapshot.queryParamMap.get('requisitionId'));
    if (Number.isFinite(qp) && qp > 0) return qp;
    return this.session.lastRequisition()?.requisition.requisition_id ?? 0;
  }

  async runTriage(): Promise<void> {
    const requisitionId = Number(this.requisitionId());
    if (!Number.isFinite(requisitionId) || requisitionId <= 0) {
      this.error.set('Enter a valid requisitionId.');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const response = await this.api.invokeSosTriage(requisitionId);
      this.triage.set(response);
      this.session.rememberTriage(response);
      this.toast.show(`Triage ${response.triage_id} · ${response.state.status}`, 'success');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }

  async approve(approved: boolean): Promise<void> {
    const current = this.triage();
    if (!current) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      const note = approved ? 'Approved via LifeLink 237' : 'Rejected via LifeLink 237';
      const response = await this.api.approveSosTriage(current.triage_id, approved, note);
      this.triage.set(response);
      this.session.rememberTriage(response);
      this.toast.show(`Triage ${response.triage_id} · ${response.state.status}`, approved ? 'success' : 'info');
    } catch (err) {
      this.error.set(extractApiError(err));
      this.toast.show(extractApiError(err), 'error');
    } finally {
      this.pending.set(false);
    }
  }

  setNoticeLang(lang: 'en' | 'fr'): void {
    this.noticeLang.set(lang);
  }

  setRequisitionId(value: string): void {
    this.requisitionId.set(Number(value));
  }
}
