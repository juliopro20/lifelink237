import { Injectable, signal } from '@angular/core';
import { BloodUnit, RequisitionResponse, TriageResponse } from '../../../core/api/api.models';

const APPOINTMENT_KEY = 'lifelink237.lastAppointmentId';
const UNIT_KEY = 'lifelink237.lastUnit';
const REQ_KEY = 'lifelink237.lastRequisition';
const TRIAGE_KEY = 'lifelink237.lastTriage';

@Injectable({ providedIn: 'root' })
export class WorkspaceSessionService {
  readonly lastAppointmentId = signal<number | null>(this.read<number>(APPOINTMENT_KEY));
  readonly lastUnit = signal<BloodUnit | null>(this.read<BloodUnit>(UNIT_KEY));
  readonly lastRequisition = signal<RequisitionResponse | null>(this.read<RequisitionResponse>(REQ_KEY));
  readonly lastTriage = signal<TriageResponse | null>(this.read<TriageResponse>(TRIAGE_KEY));

  rememberAppointmentId(id: number): void {
    this.lastAppointmentId.set(id);
    this.write(APPOINTMENT_KEY, id);
  }

  rememberUnit(unit: BloodUnit): void {
    this.lastUnit.set(unit);
    this.write(UNIT_KEY, unit);
  }

  rememberRequisition(response: RequisitionResponse): void {
    this.lastRequisition.set(response);
    this.write(REQ_KEY, response);
  }

  rememberTriage(response: TriageResponse): void {
    this.lastTriage.set(response);
    this.write(TRIAGE_KEY, response);
  }

  clear(): void {
    sessionStorage.removeItem(APPOINTMENT_KEY);
    sessionStorage.removeItem(UNIT_KEY);
    sessionStorage.removeItem(REQ_KEY);
    sessionStorage.removeItem(TRIAGE_KEY);
    this.lastAppointmentId.set(null);
    this.lastUnit.set(null);
    this.lastRequisition.set(null);
    this.lastTriage.set(null);
  }

  private read<T>(key: string): T | null {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private write<T>(key: string, value: T): void {
    sessionStorage.setItem(key, JSON.stringify(value));
  }
}
