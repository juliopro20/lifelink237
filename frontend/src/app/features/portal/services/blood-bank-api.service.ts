import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../core/api/environment';
import {
  Appointment,
  BloodUnit,
  FacilitySlot,
  IntakeRequest,
  RequisitionRequest,
  RequisitionResponse,
  TtiMarkers,
  TtiVerification,
  TriageResponse,
} from '../../../core/api/api.models';

export interface SlotQuery {
  facilityId?: number;
  city?: string;
  date?: string;
  radiusKm?: number;
}

@Injectable({ providedIn: 'root' })
export class BloodBankApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  async getFacilitySlots(query: SlotQuery = {}): Promise<FacilitySlot[]> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params = params.set(key, String(value));
    }
    const response = await firstValueFrom(
      this.http.get<{ slots: FacilitySlot[] }>(`${this.base}/api/v1/facilities/slots`, { params }),
    );
    return response.slots ?? [];
  }

  async bookAppointment(slotId: number, donorSub?: string): Promise<Appointment> {
    const response = await firstValueFrom(
      this.http.post<{ appointment: Appointment }>(`${this.base}/api/v1/appointments`, {
        slotId,
        ...(donorSub ? { donorSub } : {}),
      }),
    );
    return response.appointment;
  }

  async intakeBloodUnit(body: IntakeRequest): Promise<BloodUnit> {
    const response = await firstValueFrom(
      this.http.post<{ unit: BloodUnit }>(`${this.base}/api/v1/blood-units/intake`, body),
    );
    return response.unit;
  }

  async ttiVerify(unitId: number, markers: TtiMarkers = {}): Promise<TtiVerification> {
    const response = await firstValueFrom(
      this.http.post<{ tti: TtiVerification }>(`${this.base}/api/v1/blood-units/${unitId}/tti-verify`, markers),
    );
    return response.tti;
  }

  async createRequisition(body: RequisitionRequest): Promise<RequisitionResponse> {
    return firstValueFrom(this.http.post<RequisitionResponse>(`${this.base}/api/v1/requisitions`, body));
  }

  async invokeSosTriage(requisitionId: number): Promise<TriageResponse> {
    return firstValueFrom(
      this.http.post<TriageResponse>(`${this.base}/api/v1/agents/sos-triage`, { requisitionId }),
    );
  }

  async approveSosTriage(id: string, approved: boolean, note?: string): Promise<TriageResponse> {
    return firstValueFrom(
      this.http.post<TriageResponse>(`${this.base}/api/v1/agents/sos-triage/${encodeURIComponent(id)}/approve`, {
        approved,
        ...(note ? { note } : {}),
      }),
    );
  }
}
