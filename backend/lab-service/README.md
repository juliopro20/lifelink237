# LifeLink 237 Lab/Agent Service
# FastAPI + LangGraph SOS triage agent. READ-ONLY DB tools. Human approval gate.

## Run (local)
```bash
cd backend/lab-service
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt
set DB_HOST=localhost
set DB_PORT=3306
set DB_NAME=lifelink_237
set DB_USER=lifelink_ro   # SELECT-only user
set DB_PASSWORD=***
uvicorn app.main:app --host 0.0.0.0 --port 8001
```

## Endpoints
- `GET /health`
- `POST /agents/sos-triage`  (body: requisitionId, facilityId, aboGroup, rhFactor, componentType, requestedQty, reservedCount)
- `GET /agents/sos-triage/{triageId}`
- `POST /agents/sos-triage/{triageId}/approve` (body: {approvedBy, approved, note}) — human-in-the-loop gate

## Safety
- DB user must be SELECT-only. Tools perform no writes.
- Agent never reserves/dispatches units; Express owns deterministic FEFO/locking.
- External escalation/notice broadcast must only happen after explicit human approval.
