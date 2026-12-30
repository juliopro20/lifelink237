export type AboGroup = 'O' | 'A' | 'B' | 'AB';
export type RhFactor = 'POS' | 'NEG';
export type ComponentType = 'WHOLE_BLOOD' | 'PRBC' | 'PLATELETS' | 'FFP';
export type UrgencyTier = 'ROUTINE' | 'URGENT' | 'EMERGENCY_SOS';
export type TtiMarkerResult = 'NON_REACTIVE' | 'REACTIVE';
export type UnitStatus =
  | 'COLLECTED'
  | 'TTI_PENDING'
  | 'QUARANTINED_DISCARD'
  | 'AVAILABLE'
  | 'RESERVED'
  | 'DISPATCHED'
  | 'TRANSFUSED'
  | 'ADVERSE_HOLD'
  | 'EXPIRED';
export type RequisitionStatus =
  | 'OPEN'
  | 'PARTIALLY_FULFILLED'
  | 'FULFILLED'
  | 'DISPATCHED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface AuthTokens {
  AccessToken: string;
  IdToken: string;
  RefreshToken?: string;
  ExpiresIn: number;
  TokenType: string;
}

export interface AuthUser {
  sub: string;
  email?: string;
  groups: string[];
  role: string;
  facilityId?: string;
}

export interface FacilitySlot {
  slot_id: number;
  facility_id: number;
  facility_name: string;
  city: string;
  region: string;
  slot_start: string;
  slot_end: string;
  capacity: number;
  booked_count: number;
  available_spots: number;
}

export interface Appointment {
  appointment_id: number;
  donor_sub: string;
  facility_id: number;
  slot_id: number;
  scheduled_slot_start: string;
  scheduled_slot_end: string;
  status: 'BOOKED' | 'REMINDER_SENT' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
}

export interface IntakeRequest {
  isbt128Code: string;
  donorSub: string;
  facilityId: number;
  appointmentId?: number;
  componentType: ComponentType;
  aboGroup: AboGroup | 'PENDING';
  rhFactor: RhFactor | 'PENDING';
  volumeMl: number;
  storageTempMinC: number;
  storageTempMaxC: number;
  collectedAt: string;
  expiresAt: string;
}

export interface BloodUnit {
  unit_id: number;
  isbt128_code: string;
  status: UnitStatus;
  donor_sub: string;
  facility_id: number;
  appointment_id: number | null;
  component_type: ComponentType;
  abo_group: AboGroup | 'PENDING';
  rh_factor: RhFactor | 'PENDING';
  volume_ml: number;
  collected_at: string;
  expires_at: string;
  next_eligible_in_days: number;
}

export interface TtiMarkers {
  hivResult?: TtiMarkerResult;
  hbvResult?: TtiMarkerResult;
  hcvResult?: TtiMarkerResult;
  syphilisResult?: TtiMarkerResult;
  malariaResult?: TtiMarkerResult;
}

export interface TtiVerification {
  unit_id: number;
  isbt128_code: string;
  overall_outcome: 'PASSED_NON_REACTIVE' | 'FAILED_REACTIVE';
  status: UnitStatus;
  screened_by_tech1_id: string;
  verified_by_tech2_id: string | null;
  requires_second_technician: boolean;
}

export interface RequisitionRequest {
  requestingFacilityId: number;
  patientCode: string;
  wardName: string;
  clinicalIndication: string;
  urgencyTier: UrgencyTier;
  aboGroup: AboGroup;
  rhFactor: RhFactor;
  componentType: ComponentType;
  quantityRequested: number;
  idempotencyKey: string;
}

export interface Requisition {
  requisition_id: number;
  requesting_facility_id: number;
  supplying_facility_id: number | null;
  requested_by_user_id: string;
  patient_code: string;
  ward_name: string;
  clinical_indication: string;
  urgency_tier: UrgencyTier;
  abo_group: AboGroup;
  rh_factor: RhFactor;
  component_type: ComponentType;
  quantity_requested: number;
  quantity_fulfilled: number;
  status: RequisitionStatus;
  idempotency_key: string;
  requested_at: string;
  updated_at: string;
}

export interface RequisitionResponse {
  requisition: Requisition;
  reserved_unit_ids: number[];
  idempotentReplay: boolean;
}

export interface SosDispatchedEvent {
  requisition_id: number;
  requesting_facility_id: number;
  urgency_tier: UrgencyTier;
  abo_group: AboGroup;
  rh_factor: RhFactor;
  component_type: ComponentType;
  quantity_requested: number;
  quantity_fulfilled: number;
  status: RequisitionStatus;
  reserved_unit_ids: number[];
  requested_at: string;
}

export interface NeighborBank {
  facility_id: number;
  facility_name: string;
  city: string;
  region: string;
  available_units: number;
  earliest_expiry: string | null;
  distance_km: number;
}

export interface EscalationPlan {
  requisition_id?: number;
  facility_id?: number;
  shortfall?: number;
  recommended_banks?: NeighborBank[];
  draft_notice?: string;
  requires_human_approval?: boolean;
  approved?: boolean;
  approved_by?: string;
  fallback?: boolean;
  error?: string;
}

export interface TriageAction {
  node: string;
  result?: Record<string, unknown>;
  count?: number;
  shortfall?: number;
  approved?: boolean;
  by?: string;
  note?: string | null;
}

export interface TriageState {
  triage_id: string;
  request_type: string;
  facility_id: number;
  requisition_id: number;
  abo_group: AboGroup;
  rh_factor: RhFactor;
  component_type: ComponentType;
  requested_qty: number;
  reserved_count: number;
  neighbor_banks: NeighborBank[];
  escalation_plan: EscalationPlan;
  status: string;
  actions: TriageAction[];
  fallback?: boolean;
  error?: string;
}

export interface TriageResponse {
  triage_id: string;
  state: TriageState;
}
