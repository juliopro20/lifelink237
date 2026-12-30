# Backend Test Checklist (LifeLink 237)

## Backend layout (inside `backend/`)
- `src/modules/{appointments,blood-units,requisitions,agents}/` — domain logic
- `src/routes/{appointments,blood-units,requisitions,agents,ops}.routes.ts` — HTTP routes
- `src/middleware/{auth,roles}.middleware.ts` — JWT verification + role mapping
- `src/config/audit.ts` — audit logging and transactional helpers
- `src/websocket/socketio.ts` — `sos:dispatched` realtime events
- `database/migrations/003_units_tti_sos.sql` — schema + TTI safety trigger
- `lab-service/` — Python FastAPI + LangGraph SOS triage agent (SELECT-only DB)
- `docker-compose.yml` — local stack (`mysql`, `express-api`, `lab-service`)

## Prereqs
- MySQL 8.0 running; DB `lifelink_237` exists.
- `docker compose up --build` (from `backend/`, with `COGNITO_USER_POOL_ID` and `COGNITO_CLIENT_ID` set in `backend/.env`) automatically runs all `database/migrations/*.sql` in filename order on a **fresh** `mysql_data` volume. Existing volumes are not re-initialized (`docker compose down -v` resets local DB data).
- Manual migration order if applying by hand: `000_create_lab_ro.sql`, `001_init_lifelink237.sql`, `003_units_tti_sos.sql`, `004_seed_dev_facilities_slots.sql` (dev seed).
- Auth endpoints (`/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/me`) are owned by the auth feature branch; when testing `sprint002` standalone, call the `/api/v1/*` endpoints below with a Cognito IdToken directly.
- `cd backend && npm install && npm run dev` (or `docker compose up --build` from `backend/`).
- Env set: Cognito vars (for real JWT) or use a valid dev JWT; `LAB_SERVICE_URL` for agent step.

## Health / Ops
- [ ] `GET http://localhost:4000/health` -> `{ "status":"ok" }`
- [ ] `GET http://localhost:4000/metrics` -> Prometheus text includes `lifelink_up 1`, `lifelink_db_up`.

## Migration (003)
- [ ] Tables exist: `bb_audit_logs, bb_facilities, bb_donation_slots, bb_appointments, bb_blood_units, bb_tti_screenings, bb_requisitions`.
- [ ] Trigger exists: `trg_bb_blood_units_before_update` on `bb_blood_units`.
- [ ] `donor_profiles` has `eligibility_status,next_eligible_at,biological_sex`.

## Appointments & Slots
- [ ] Seed facility + slot + eligible donor.
- [ ] `GET /api/v1/facilities/slots?city=Douala&date=YYYY-MM-DD` (Bearer any auth) returns available slots.
- [ ] `POST /api/v1/appointments` `{slotId}` as DONOR books slot -> 201.
- [ ] Booking fails (409) when donor not ELIGIBLE or `next_eligible_at > NOW()`.
- [ ] Booking fails (409) when slot full / past / duplicate active booking.
- [ ] `bb_audit_logs` contains `APPOINTMENT_BOOKED`.

## Blood Unit Intake
- [ ] `POST /api/v1/blood-units/intake` as PHLEBOTOMIST/ADMIN -> 201, status `COLLECTED`.
- [ ] Duplicate `isbt128Code` -> 409.
- [ ] Donor `last_donation_at` and `next_eligible_at` updated; `eligibility_status` = `TEMPORARILY_DEFERRED`.
- [ ] Audit rows: `BLOOD_UNIT_INTAKE`, `DONOR_COOLDOWN_UPDATED`.

## TTI Verification (dual-tech + trigger)
- [ ] Tech 1 `POST /api/v1/blood-units/:unitId/tti-verify` with 5 NON_REACTIVE markers -> `TTI_PENDING`, `requires_second_technician=true`.
- [ ] Tech 2 (different user) POST same endpoint -> `AVAILABLE`.
- [ ] Same tech 2 as tech 1 -> 409.
- [ ] Any REACTIVE marker on tech 1 -> `QUARANTINED_DISCARD`.
- [ ] DB safety: manual `UPDATE bb_blood_units SET status='AVAILABLE'` without passed TTI/2 techs fails with `SAFETY_VIOLATION`.

## Emergency SOS Requisitions
- [ ] `POST /api/v1/requisitions` with `urgencyTier=EMERGENCY_SOS` + `idempotencyKey` reserves FEFO units (`SELECT ... FOR UPDATE SKIP LOCKED`) -> status FULFILLED/PARTIALLY_FULFILLED/OPEN.
- [ ] Repeat same request/idempotencyKey -> 200 same requisition, no double reservation.
- [ ] Socket.IO client receives `sos:dispatched` event.
- [ ] HOSPITAL_STAFF cannot create for another facility (when token has facilityId).
- [ ] Audit rows: `REQUISITION_CREATED`, `SOS_FEFO_RESERVATION`.

## Agent (LangGraph)
- [ ] `backend/lab-service` running (`uvicorn app.main:app --port 8001`), DB user SELECT-only (`lifelink_ro`).
- [ ] `POST /api/v1/agents/sos-triage` `{requisitionId}` -> triage state with neighbor banks + escalation plan, status `AWAITING_APPROVAL`.
- [ ] `POST /api/v1/agents/sos-triage/:id/approve` `{approved:true}` -> status `APPROVED`; audit logged.
- [ ] Agent performs no DB writes (verify by DB grants).

## Docker Compose
- [ ] `docker compose up --build` (from `backend/`) starts mysql (auto-applying migrations on a fresh volume), express-api, and lab-service (frontend runs natively via `ng serve` on `:4200`).

## Security / Safety
- [ ] Parameterized SQL only; zod validation rejects bad payloads (400).
- [ ] Every write is transactional + audited (`setAuditSessionContext`).
- [ ] RBAC enforced (DONOR/PHLEBOTOMIST/LAB_TECH/HOSPITAL_STAFF/ADMIN).
- [ ] No donor/recipient PII exposed across roles beyond required fields.
